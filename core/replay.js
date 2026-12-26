import catalog from './catalog.json' with { type: 'json' }
import { openCase, receive, advance, settle } from './agent.js'
import { MIN, DAY, IST } from './common.js'
let cache
export async function replay(anchor) {
  if (cache?.at === anchor) return cache.cases
  const start = Math.floor((anchor + IST) / DAY) * DAY - IST
  const cases = new Map()
  for (const { day, n, max, turns, e } of catalog) {
    const elapsed =
      day === 6 ? Math.max(0, anchor - start - 2 * MIN) : 12 * 60 * MIN
    const at =
      start +
      (day - 6) * DAY +
      (day === 6 ? 0 : 7 * 60 * MIN) +
      Math.floor((elapsed * (n + 1)) / max)
    const c = openCase(
      { ...e, attempted_at: new Date(at - (2 + (n % 17)) * MIN).toISOString() },
      at,
      'demo',
      '',
      e.ndr_id,
    )
    let t = at
    for (const text of turns) {
      t = Math.min(anchor, t + (1 + (n % 9)) * MIN)
      await receive(c, text, t)
      if (c.job) settle(c, t)
    }
    if (!turns.length) {
      advance(c, at + 45 * MIN)
      advance(c, at + 120 * MIN)
      for (const e of [...c.audit, ...c.messages]) e.at = Math.min(anchor, e.at)
      c.updated = Math.min(c.updated, anchor)
    }
    // Freeze historical records at the final supplied turn. User activity resumes timers.
    c.due = 0
    c.historical = true
    cases.set(c.id, c)
  }
  cache = { at: anchor, cases }
  return cases
}
