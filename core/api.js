import { storage } from './db.js'
import { makeTMS, processJob, poll, tick } from './tms.js'
import { replay } from './replay.js'
import { openCase, receive, control, advance, event, simPin } from './agent.js'
import { stopRequested } from './nlu.js'
import { LANG, REASONS, MIN } from './common.js'
const ok = (v, status = 200) =>
  Response.json(v, { status, headers: { 'Cache-Control': 'no-store' } })
function summary(c) {
  const {
    id,
    source,
    name,
    awb,
    brand,
    city,
    amount,
    attempted,
    opened,
    updated,
    lang,
    reason,
    state,
    action,
  } = c
  return {
    id,
    source,
    name,
    awb,
    brand,
    city,
    amount,
    attempted,
    opened,
    updated,
    lang,
    reason,
    state,
    action,
    count: c.messages.filter((m) => m.role !== 'customer').length,
    resolved: c.result?.at,
    success: c.result?.action,
    waiting: !!c.job,
    failed: c.job?.next === 0,
    deskCost: c.audit.some((a) =>
      /Desk took|escalated|requested an agent/.test(a.what),
    ),
    audit: c.audit.slice(-3),
  }
}
const customer = (c) => ({
  name: c.name,
  brand: c.brand,
  awb: c.awb,
  lang: c.lang,
  state: c.state,
  messages: c.messages,
  confirm: !!c.draft.confirm,
  collect: c.draft.collect,
  source: c.source,
  version: c.version,
})
const desk = (c) => ({ ...c, contact: undefined })
export async function handle(request, env) {
  try {
    const url = new URL(request.url),
      cmd = url.pathname.split('/').pop(),
      qs = url.searchParams
    const post = request.method === 'POST'
    if (
      post &&
      (!request.headers.get('Content-Type')?.includes('application/json') ||
        request.headers.get('Sec-Fetch-Site') === 'cross-site')
    )
      return ok({ error: 'Unsupported request' }, 403)
    const token = qs.get('token')
    if (
      env.OPS_TOKEN &&
      !token &&
      request.headers.get('authorization') !== 'Bearer ' + env.OPS_TOKEN
    )
      return ok({ error: 'Sign in to the operations desk.' }, 401)
    if (token && !['chat', 'message'].includes(cmd))
      return ok({ error: 'Customer access only' }, 403)
    if (!post && !['list', 'detail', 'chat'].includes(cmd))
      return ok({ error: 'POST required' }, 405)
    const body = post ? await request.json() : {}
    const db = storage(env.DB),
      key = env.TMS_KEY,
      tms = makeTMS(db, key, env.transport)
    const now = Date.now()
    const anchor = async () =>
      Number((await db.get('anchor')) || (await db.init('anchor', now)))
    if (cmd === 'tick') {
      await tick(db, tms, !!key)
      return ok({ done: true })
    }
    if (cmd === 'sync') {
      if (!key) throw Error('Set TMS_KEY on the server first.')
      await poll(db, tms, true)
      return ok({ error: (await db.get('pollError')) || undefined })
    }
    if (cmd === 'list') {
      const source = qs.get('source') === 'live' ? 'live' : 'demo'
      const map =
        source === 'demo' ? new Map(await replay(await anchor())) : new Map()
      const rows = await db.all(
        'SELECT body, stops.at AS suppressed FROM cases LEFT JOIN stops USING(contact) WHERE source=?',
        source,
      )
      for (const row of rows) {
        const c = JSON.parse(row.body)
        if (row.suppressed && c.state !== 'stopped') {
          c.state = 'stopped'
          c.job = null
          c.action = 'opt_out'
        }
        map.set(c.id, c)
      }
      const config = Object.fromEntries(
        (
          await db.all(
            "SELECT * FROM config WHERE k IN ('lastPull','pollError','page','rate','labor','anchor')",
          )
        ).map((r) => [r.k, r.v]),
      )
      return ok({
        items: [...map.values()]
          .map(summary)
          .sort((a, b) => b.updated - a.updated),
        config,
        connected: !!key,
        mode: env.SERVICE || 'hosted',
      })
    }
    if (cmd === 'settings') {
      for (const k of ['rate', 'labor'])
        if (!Number.isFinite(body[k]) || body[k] < 0 || body[k] > 10000)
          throw Error('Use a cost between ₹0 and ₹10,000.')
      await db.put('rate', body.rate)
      await db.put('labor', body.labor)
      return ok({ saved: true })
    }
    if (cmd === 'new') {
      const { name, lang, reason } = body
      if (
        !Object.hasOwn(LANG, lang) ||
        !Object.hasOwn(REASONS, reason) ||
        !name?.trim() ||
        name.length > 45
      )
        throw Error('Enter a name and select a language and reason.')
      const suffix = crypto.randomUUID().slice(0, 8).toUpperCase()
      const c = openCase(
        {
          ndr_id: 'TEST' + suffix,
          awb: 'DLV' + suffix,
          customer: { name: name.trim(), preferred_language: lang },
          brand: 'Wakefit',
          cod_amount: 749,
          city: 'Hyderabad',
          attempt_no: 1,
          reason_code: reason,
          attempted_at: new Date(now - 4 * MIN).toISOString(),
        },
        now,
      )
      await db.add([c])
      return ok(desk(c))
    }
    const id = qs.get('id')
    let c = await db.read(id || '', token)
    if (!c && !token && id?.startsWith('NDRSAMPLE')) {
      const original = (await replay(await anchor())).get(id)
      if (original) {
        const copy = structuredClone(original)
        copy.token = crypto.randomUUID()
        await db.add([copy])
        c = await db.read(id)
      }
    }
    if (!c) return ok({ error: 'Chat not found.' }, 404)
    if (cmd === 'chat' && token) return ok(customer(c))
    if (cmd === 'detail' && !token) return ok(desk(c))
    if (!post) return ok({ error: 'Invalid action' }, 400)
    const text = typeof body.text === 'string' ? body.text.trim() : ''
    if (cmd === 'message' && token) {
      if (!text || text.length > 1000)
        throw Error('Enter a message up to 1,000 characters.')
      if (c.state === 'stopped') return ok(customer(c))
      if (stopRequested(text)) {
        // Suppress across all shipments before any network call or new outbound message.
        await db.suppress(c.contact, now)
      } else if (c.version !== body.version)
        throw Error('Conversation changed. Refresh and try again.')
      await receive(c, text, now, c.source === 'live' ? tms.pin : simPin)
    } else if (cmd === 'control' && !token) {
      if (body.version !== c.version)
        throw Error('Conversation changed. Refresh and try again.')
      if (body.op === 'advance' && c.source === 'demo' && c.state === 'open') {
        c.due = now
        advance(c, now)
      } else if (body.op === 'retry' && c.job && !c.job.next) {
        c.job.tries = 0
        c.job.next = now
        if (c.state !== 'stopped') c.state = 'pending'
        event(c, now, 'Desk requested a retry')
      } else {
        if (body.op === 'reply' && (!text || text.length > 1000))
          throw Error('Enter a reply up to 1,000 characters.')
        control(c, body.op, text, now)
      }
    } else return ok({ error: 'Unknown command' }, 404)
    await db.save(c)
    if (c.job) c = await processJob(db, tms, c)
    return ok(token ? customer(c) : desk(c))
  } catch (e) {
    const safe =
      /^(Conversation|Take over|This chat|This conversation|Payment details|Enter |Use a cost|Set TMS|Invalid operation|No sandbox)/
    return ok(
      {
        error: safe.test(e.message)
          ? e.message
          : 'Unable to complete the request. Please refresh and try again.',
      },
      409,
    )
  }
}
