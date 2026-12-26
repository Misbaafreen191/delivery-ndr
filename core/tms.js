import { sandbox, validDay, MIN } from './common.js'
import { openCase, advance, settle, event, escalate } from './agent.js'
const paths = {
  reattempt: 'reattempt',
  address_update: 'address',
  prepaid: 'payment-mode',
  rto: 'rto',
  opt_out: 'opt-out',
}
export class SyncError extends Error {
  constructor(msg, retry = false, wait = 0, busy = false) {
    super(msg)
    Object.assign(this, { retry, wait, busy })
  }
}
export function makeTMS(db, key, transport = fetch) {
  async function request(path, body = null, idempotency = '') {
    if (!key) throw new SyncError('No sandbox key configured')
    // One atomic gate per DB/key. Every request (including retries) passes it.
    const now = Date.now()
    const gate = await db.first(
      "INSERT INTO config(k,v) VALUES('gate',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE CAST(config.v AS INTEGER)<=? RETURNING v",
      String(now + 2150),
      now,
    )
    if (!gate)
      throw new SyncError(
        'Waiting for request budget',
        true,
        Math.max(100, Number(await db.get('gate')) - now),
        true,
      )
    const headers = {
      Authorization: 'Bearer ' + key,
      Accept: 'application/json',
    }
    if (body) {
      headers['Content-Type'] = 'application/json'
      headers['Idempotency-Key'] = idempotency
    }
    let response, data
    try {
      response = await transport(sandbox + '/v1/' + path, {
        headers,
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15000),
        redirect: 'error',
      })
    } catch {
      throw new SyncError('TMS connection failed', true)
    }
    if (response.status === 429) {
      const r = response.headers.get('Retry-After')
      const ms = Math.max(
        2200,
        Number(r) * 1000 || Date.parse(r) - Date.now() || 60000,
      )
      await db.put('gate', Date.now() + ms)
      throw new SyncError('TMS rate limited', true, ms)
    }
    if (!response.ok)
      throw new SyncError(
        'TMS HTTP ' + response.status,
        response.status >= 500 || response.status === 408,
      )
    try {
      data = response.status === 204 ? {} : await response.json()
    } catch {
      throw new SyncError('Unrecognised TMS response', true)
    }
    if (!data || data.error || data.success === false)
      throw new SyncError('TMS did not acknowledge request')
    return data
  }
  async function pin(pin) {
    for (let i = 0; i < 3; i++)
      try {
        const raw = await request('pincodes/' + pin)
        const ok =
          raw.serviceable ?? raw.is_serviceable ?? raw.data?.serviceable
        if (typeof ok !== 'boolean')
          throw new SyncError('Unknown PIN serviceability')
        return ok
      } catch (e) {
        if (e.message === 'TMS HTTP 404') return false
        if (!e.retry || e.wait > 5000 || i === 2) throw e
        await new Promise((r) => setTimeout(r, Math.max(2250, e.wait)))
      }
  }
  async function send(c) {
    const j = c.job
    if (j.action === 'reattempt' && !validDay(j.payload.date, Date.now()))
      throw new SyncError('Delivery date expired')
    return request(
      'shipments/' + encodeURIComponent(c.awb) + '/' + paths[j.action],
      j.payload,
      j.key,
    )
  }
  return { request, pin, send }
}
export async function processJob(db, tms, c, now = Date.now()) {
  if (!c.job || !c.job.next || c.job.next > now) return c
  const j = c.job
  j.next = now + 30000 // lease a durable outbox entry before external I/O
  await db.save(c)
  try {
    if (j.action !== 'opt_out' && (await db.stopped(c.contact)))
      return await db.read(c.id)
    if (c.source === 'live') await tms.send(c)
    settle(c, Date.now())
  } catch (e) {
    if (!e.busy) j.tries++
    const again = e.retry && j.tries < 6
    j.next = again
      ? Date.now() +
        Math.max(
          e.wait || 0,
          e.busy ? 150 : 2200 * 2 ** j.tries + Math.floor(Math.random() * 600),
        )
      : 0
    if (!again && c.state !== 'stopped') c.state = 'error'
    event(
      c,
      Date.now(),
      e.message + (again ? ' · retry queued' : ' · desk review'),
    )
  }
  await db.save(c)
  return c
}
export async function makeLive(e, db, now) {
  if (!e?.ndr_id || !e?.awb || !e.customer?.phone || !e?.reason_code)
    throw new SyncError('Invalid NDR schema')
  const phone = String(e.customer.phone).replace(/\D/g, '').slice(-10)
  if (phone.length !== 10) throw new SyncError('Invalid customer identifier')
  const salt =
    (await db.get('salt')) || (await db.init('salt', crypto.randomUUID()))
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(salt + phone),
  )
  const contact = Array.from(new Uint8Array(hash), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('')
  return openCase(e, now, 'live', contact, undefined, await db.stopped(contact))
}
export async function poll(db, tms, force = false) {
  const now = Date.now()
  if (!force && Number(await db.get('pollAfter')) > now) return
  const lease = await db.first(
    "INSERT INTO config(k,v) VALUES('pollLease',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE CAST(config.v AS INTEGER)<=? RETURNING v",
    String(now + 45000),
    now,
  )
  if (!lease) return
  const page = Number(await db.get('page')) || 1
  try {
    const r = await tms.request('ndr?status=open&per_page=50&page=' + page)
    const rows =
      r.events ??
      r.ndrs ??
      r.items ??
      r.data?.events ??
      r.data?.items ??
      r.data ??
      r.results
    if (!Array.isArray(rows) || rows.length > 50)
      throw new SyncError('Unknown NDR page format')
    await db.add(
      await Promise.all(rows.map((e) => makeLive(e, db, Date.now()))),
    )
    const next = r.next_page ?? r.pagination?.next_page ?? r.data?.next_page
    await db.put('lastPull', Date.now())
    await db.put('page', next || 1)
    await db.put('pollAfter', Date.now() + (next ? 2200 : 240000))
    await db.put('pollError', '')
    await db.put('failures', 0)
  } catch (e) {
    const n = Number((await db.get('failures')) || 0) + 1
    await db.put(
      'pollAfter',
      Date.now() +
        Math.max(e.wait || 0, e.busy ? 200 : Math.min(240000, 2300 * 2 ** n)),
    )
    if (!e.busy) {
      await db.put('failures', n)
      await db.put(
        'pollError',
        e instanceof SyncError ? e.message : 'Could not sync NDRs',
      )
    }
  } finally {
    await db.put('pollLease', 0)
  }
}
export async function tick(db, tms, enabled) {
  const now = Date.now()
  const due = await db.all(
    'SELECT id FROM cases WHERE due>0 AND due<=? ORDER BY due LIMIT 40',
    now,
  )
  for (const row of due) {
    const c = await db.read(row.id)
    if (c?.state === 'open' && c.due > 0 && c.due <= now) {
      advance(c, now)
      await db.save(c).catch(() => {})
    }
  }
  const next = await db.first(
    'SELECT id FROM cases WHERE wake>0 AND wake<=? ORDER BY wake LIMIT 1',
    now,
  )
  if (next) {
    const c = await db.read(next.id)
    if (c?.job) await processJob(db, tms, c)
  } else if (enabled) await poll(db, tms)
}
