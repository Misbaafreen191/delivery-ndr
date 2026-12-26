import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { localDb } from '../sqlite.mjs'
import { storage } from '../core/db.js'
import { receive, openCase, advance, control } from '../core/agent.js'
import { makeTMS, processJob, poll, makeLive } from '../core/tms.js'
import { handle } from '../core/api.js'
import { dateIST, validDay, MIN } from '../core/common.js'
const now = Date.parse('2026-12-25T09:00Z')
const seed = {
  awb: 'DLV1',
  ndr_id: 'A',
  reason_code: 'ADDRESS_ISSUE',
  brand: 'Sample',
  city: 'Hyderabad',
  customer: { name: 'Asha', phone: '0000000001', preferred_language: 'en' },
}
const fresh = () => openCase(seed, now)
const api = async (env, path, data) =>
  handle(
    new Request('http://localhost/api/' + path, {
      headers: { 'Content-Type': 'application/json' },
      method: data ? 'POST' : 'GET',
      body: data ? JSON.stringify(data) : undefined,
    }),
    env,
  )
test('IST midnight, three-day limit and Sunday exclusion', async () => {
  assert.equal(dateIST(Date.parse('2026-12-25T18:30Z')), '2026-12-26')
  assert.equal(validDay('2026-12-28', now), true)
  const c = fresh()
  for (const msg of [
    'Sunday morning',
    '2026-12-29 evening',
    '2026-12-24 morning',
  ]) {
    await receive(c, msg, now)
    assert.ok(!c.draft.confirm)
  }
  await receive(c, 'Tomorrow evening', now)
  assert.equal(c.draft.payload.date, '2026-12-26')
  await receive(c, 'yes', now + 3 * 86400000)
  assert.ok(!c.job)
})
test('new address forbidden until serviceability and positive confirmation', async () => {
  const c = fresh()
  await receive(
    c,
    'Flat 4, Lake Road, near Water tank, 500001',
    now,
    () => false,
  )
  assert.ok(!c.draft.confirm)
  assert.equal(c.audit.at(-1).what, 'Unserviceable PIN rejected')
  await receive(c, '500032', now, () => true)
  assert.equal(c.draft.payload.landmark, 'Water tank')
  await receive(c, 'No', now)
  assert.ok(!c.job)
})
test('one reminder, one handoff, no automatic replies during takeover', async () => {
  const c = fresh()
  for (const t of [44, 45, 50, 120, 140, 300]) advance(c, now + t * MIN)
  assert.equal(c.state, 'ops')
  assert.equal(c.messages.length, 2)
  control(c, 'take', '', now)
  await receive(c, 'pay online', now)
  assert.equal(c.messages.at(-1).role, 'customer')
  assert.throws(() => control(c, 'reply', '20% discount', now))
  control(c, 'reply', 'I can help.', now)
  assert.equal(c.messages.at(-1).role, 'ops')
  control(c, 'release', '', now)
  assert.equal(c.state, 'open')
})
test('STOP overrides operator and suppresses future shipments even when TMS fails', async () => {
  const DB = localDb(),
    db = storage(DB),
    c = await makeLive(seed, db, now)
  control(c, 'take', '', now)
  await db.add([c])
  const result = await api(
    {
      DB,
      TMS_KEY: 'test',
      transport: async () => new Response('{}', { status: 500 }),
    },
    'message?token=' + c.token,
    { text: 'STOP', version: 0 },
  )
  assert.equal(result.status, 200)
  const blocked = await db.read(c.id)
  assert.equal(blocked.state, 'stopped')
  assert.equal(blocked.job.action, 'opt_out')
  assert.throws(() => control(blocked, 'reply', 'hello', now))
  const next = await makeLive({ ...seed, awb: 'DLV2', ndr_id: 'B' }, db, now)
  assert.equal(next.messages.length, 0)
  assert.equal(next.state, 'stopped')
  DB.close()
})
test('write survives 500 and 429, reuses key, counts only acknowledged writes', async () => {
  const DB = localDb(),
    db = storage(DB),
    c = await makeLive(seed, db, now)
  const calls = []
  const tms = makeTMS(db, 'test', async (path, o) => {
    calls.push([path, o.headers['Idempotency-Key'], o.body])
    const status = [500, 429, 200][calls.length - 1]
    return new Response('{}', { status, headers: { 'Retry-After': '8' } })
  })
  const today = Date.now()
  const date = [0, 1, 2]
    .map((i) => dateIST(today, i))
    .find((d) => validDay(d, today))
  await receive(c, date + ' afternoon', today)
  await receive(c, 'Yes', today)
  await db.add([c])
  await processJob(db, tms, c)
  assert.equal(c.state, 'pending')
  assert.equal(c.result, undefined)
  await db.put('gate', 0)
  await processJob(db, tms, c, c.job.next)
  assert.ok(c.job.next >= Date.now() + 7900)
  await db.put('gate', 0)
  await processJob(db, tms, c, c.job.next)
  assert.equal(c.state, 'rescued')
  assert.deepEqual(calls[0], calls[1])
  assert.deepEqual(calls[1], calls[2])
  assert.ok(calls[0][0].endsWith('/shipments/DLV1/reattempt'))
  await processJob(db, tms, c)
  assert.equal(calls.length, 3)
  DB.close()
})
test('overlapping writes cannot get the same lease', async () => {
  const DB = localDb(),
    db = storage(DB),
    c = await makeLive(seed, db, now)
  await receive(c, 'pay online', now)
  await receive(c, 'Yes', now)
  await db.add([c])
  let sent = 0
  const tms = {
    send: async () => {
      sent++
    },
  }
  await Promise.allSettled([
    processJob(db, tms, structuredClone(c)),
    processJob(db, tms, structuredClone(c)),
  ])
  assert.equal(sent, 1)
  DB.close()
})
test('single rate gate prevents simultaneous requests', async () => {
  const DB = localDb(),
    db = storage(DB)
  let n = 0
  const tms = makeTMS(db, 'test', async () => {
    n++
    return Response.json({})
  })
  await Promise.allSettled(Array.from({ length: 8 }, () => tms.request('ndr')))
  assert.equal(n, 1)
  DB.close()
})
test('desk token and customer isolation, replay, end-to-end confirmation', async () => {
  const env = { DB: localDb(), OPS_TOKEN: 'private' }
  assert.equal((await api(env, 'list')).status, 401)
  delete env.OPS_TOKEN
  const list = await (await api(env, 'list')).json()
  assert.equal(list.items.length, 300)
  const c = await (
    await api(env, 'new', { name: 'Asha', lang: 'hi', reason: 'COD_NOT_READY' })
  ).json()
  assert.equal((await api(env, 'list?token=' + c.token)).status, 403)
  assert.equal((await api(env, 'chat?token=no')).status, 404)
  const path = 'message?token=' + c.token
  const p = await (
    await api(env, path, { version: c.version, text: 'ऑनलाइन भुगतान' })
  ).json()
  assert.equal(p.confirm, true)
  assert.equal(p.audit, undefined)
  const q = await (
    await api(env, path, { version: p.version, text: 'हाँ' })
  ).json()
  assert.equal(q.state, 'rescued')
  const desk = await (await api(env, 'detail?id=' + c.id)).json()
  assert.equal(desk.result.action, 'prepaid')
  assert.notEqual(
    (await api(env, path, { version: p.version, text: 'हाँ' })).status,
    200,
  )
  env.DB.close()
})
test('poll all 2,000 fixtures in 40 pages, ignore duplicate feed, drop raw phone and address', async () => {
  const DB = localDb(),
    db = storage(DB)
  const events = readFileSync('fixtures/ndr_events.jsonl', 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse)
  let calls = 0
  const mock = {
    request: async (url) => {
      const page = Number(
        new URL('http://test/' + url).searchParams.get('page'),
      )
      calls++
      const items = events
        .slice((page - 1) * 50, page * 50)
        .map((e, i) => ({
          ...e,
          customer: {
            ...e.customer,
            phone: String(page * 50 + i).padStart(10, '0'),
          },
          address: { ...e.address, line1: 'TEST_PRIVATE_ADDRESS' },
        }))
      return { items, next_page: page < 40 ? page + 1 : null }
    },
  }
  for (let i = 0; i < 41; i++) await poll(db, mock, true)
  assert.equal(calls, 41)
  assert.equal((await db.first('SELECT count(*) n FROM cases')).n, 2000)
  assert.equal(
    (
      await db.first(
        "SELECT count(*) n FROM cases WHERE body LIKE '%TEST_PRIVATE_ADDRESS%' OR body LIKE '%0000000050%'",
      )
    ).n,
    0,
  )
  assert.equal(await db.get('page'), '2')
  DB.close()
})
