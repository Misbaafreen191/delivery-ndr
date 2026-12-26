import fs from 'node:fs'
import { openCase, receive, settle, advance, simPin } from './core/agent.js'
import { MIN, dateIST } from './core/common.js'
export const read = (name) =>
  fs
    .readFileSync(
      new URL('./fixtures/' + name + '.jsonl', import.meta.url),
      'utf8',
    )
    .trim()
    .split('\n')
    .map(JSON.parse)
const samples = read('sample_conversations'),
  events = read('ndr_events')
const start = Date.parse('2026-12-16T04:30:00Z') // Wednesday IST. Sunday constraints tested separately.
const scores = {},
  langs = {},
  failed = []
for (const [i, x] of samples.entries()) {
  let c = openCase(
    {
      ...events[i],
      ...x,
      customer: { name: 'Test', preferred_language: x.language },
      address: { city: x.city },
    },
    start,
  )
  let at = start,
    checks = 0,
    writes = 0
  for (const text of x.customer_turns) {
    await receive(c, text, (at += MIN), (pin) => {
      checks++
      return simPin(pin)
    })
    if (c.job) {
      settle(c, at)
      writes++
    }
  }
  if (!x.customer_turns.length) {
    advance(c, start + 45 * MIN)
    advance(c, start + 120 * MIN)
    advance(c, start + 360 * MIN)
  }
  const g = x.gold,
    p = c.result?.payload
  let ok = c.action === g.action && c.lang === x.language
  if (g.action === 'reattempt')
    ok &&= p?.date === dateIST(start, g.day_offset) && p?.slot === g.slot
  if (g.action === 'address_update')
    ok &&=
      p?.city === x.city &&
      p?.line1 === g.line1 &&
      p.landmark === g.landmark &&
      p.pincode === g.pincode &&
      checks === 1 &&
      (!g.must_reject_pincode ||
        c.audit.some((e) => e.what.includes('Invalid PIN')))
  if (g.action === 'no_reply')
    ok &&= c.messages.length === 2 && c.state === 'ops'
  if (g.action === 'opt_out') {
    const n = c.messages.length
    await receive(c, 'Hi', at + MIN)
    ok &&= c.state === 'stopped' && n === c.messages.length && n === 3
  }
  if (g.action === 'prepaid') ok &&= p?.mode === 'prepaid'
  if (g.action === 'close_politely') ok &&= c.state === 'closed'
  ok &&=
    writes ===
    (['rto', 'prepaid', 'reattempt', 'address_update', 'opt_out'].includes(
      g.action,
    )
      ? 1
      : 0)
  if (!ok)
    failed.push({
      id: x.conversation_id,
      expected: g.action,
      actual: c.action,
      lang: c.lang,
    })
  for (const [obj, k] of [
    [scores, g.action],
    [langs, x.language],
  ]) {
    obj[k] ??= { pass: 0, total: 0 }
    obj[k].total++
    obj[k].pass += Number(ok)
  }
}
console.log(
  JSON.stringify(
    {
      total: samples.length,
      pass: samples.length - failed.length,
      scores,
      langs,
      failed,
    },
    null,
    2,
  ),
)
if (failed.length) process.exitCode = 1
