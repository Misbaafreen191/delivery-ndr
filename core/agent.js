import { dateIST, validDay, slots, LANG, MIN } from './common.js'
import { say } from './copy.js'
import {
  intent,
  stopRequested,
  detect,
  parseSlot,
  parseAddress,
  policy,
} from './nlu.js'
export const timerDelay = 45 * MIN
export const simPin = (pin) =>
  /^(110|226|302|400|411|500|560|600|641|800)\d{3}$/.test(pin)
export const endStates = ['stopped', 'returned', 'closed', 'rescued']
export function event(c, at, what) {
  c.audit.push({ at, what })
  c.updated = at
}
export function message(c, at, role, text) {
  if (c.state === 'stopped') return
  c.messages.push({ at, role, text })
  c.updated = at
}
export function openCase(
  e,
  now,
  source = 'demo',
  contact = '',
  token = crypto.randomUUID(),
  suppressed = false,
) {
  const c = {
    id: e.ndr_id,
    awb: e.awb,
    source,
    contact,
    token,
    name: e.customer?.name || 'Customer',
    lang: Object.hasOwn(LANG, e.customer?.preferred_language)
      ? e.customer.preferred_language
      : 'en',
    reason: e.reason_code,
    city: e.address?.city || e.city,
    amount: e.cod_amount,
    brand: e.brand,
    attemptNo: e.attempt_no,
    attempted: Date.parse(e.attempted_at) || now,
    opened: now,
    updated: now,
    version: 0,
    messages: [],
    audit: [],
    state: 'open',
    draft: {},
    action: null,
    due: now + timerDelay,
  }
  event(c, now, 'NDR received')
  if (suppressed) {
    c.state = 'stopped'
    c.due = 0
    c.action = 'opt_out'
    event(c, now, 'Contact suppressed')
    return c
  }
  const k =
    {
      ADDRESS_ISSUE: 'address',
      COD_NOT_READY: 'offer',
      CUSTOMER_REFUSED: 'refused',
    }[c.reason] || 'slot'
  message(
    c,
    now,
    'agent',
    [say('start', c.lang, c), say(k, c.lang), say('stop', c.lang)].join(' '),
  )
  event(c, now, 'First message sent to web chat')
  return c
}
export function advance(c, now) {
  if (c.state !== 'open' || !c.due || c.due > now) return
  if (!c.reminded) {
    c.reminded = true
    c.due = now + 75 * MIN
    message(c, now, 'agent', say('reminder', c.lang, c))
    event(c, now, 'Single reminder sent')
  } else {
    c.action = 'no_reply'
    c.state = 'ops'
    c.due = 0
    event(c, now, 'No reply · escalated to desk')
  }
}
export function escalate(c, now, note) {
  c.state = 'ops'
  c.due = 0
  event(c, now, note)
  message(c, now, 'agent', say('ops', c.lang))
}
export function control(c, op, s, now) {
  if (c.state === 'stopped' || c.job)
    throw Error('This conversation is locked.')
  if (op === 'take' && c.state === 'manual')
    throw Error('This chat is already taken over.')
  if (op === 'take') {
    c.resumeState = c.state
    c.state = 'manual'
    c.due = 0
    event(c, now, 'Desk took over')
  } else if (c.state !== 'manual') throw Error('Take over this chat first.')
  else if (op === 'reply') {
    if (
      policy(s) ||
      /https?:|www\.|\botp\b|(?:upi|card) pin|\bfree\b|%\s*off|money back/i.test(
        s,
      )
    )
      throw Error('Payment details, links and financial offers are blocked.')
    message(c, now, 'ops', s)
    event(c, now, 'Desk replied')
  } else if (op === 'release') {
    c.state = c.result ? c.resumeState : 'open'
    c.due = c.state === 'open' ? now + timerDelay : 0
    event(c, now, 'Desk released conversation')
  } else if (op === 'close') {
    c.state = c.result ? c.resumeState : 'closed'
    c.due = 0
    event(c, now, 'Desk closed conversation')
  } else throw Error('Invalid operation.')
}
function book(c, now, action, payload) {
  c.state = action === 'opt_out' ? 'stopped' : 'pending'
  c.due = 0
  c.job = {
    action,
    payload,
    key: 'ndr-' + c.id + '-' + action,
    tries: 0,
    next: now,
  }
  c.draft = {}
  c.action = action
  event(c, now, 'Queued ' + action + ' · idempotency key assigned')
}
export function settle(c, now) {
  const { action, payload } = c.job
  c.result = { action, payload, at: now }
  c.job = null
  c.state =
    action === 'opt_out' ? 'stopped' : action === 'rto' ? 'returned' : 'rescued'
  if (c.state !== 'stopped')
    message(
      c,
      now,
      'agent',
      say('ok_' + action, c.lang, {
        ...payload,
        slot: payload.slot && say(payload.slot, c.lang),
      }),
    )
  event(
    c,
    now,
    (c.source === 'live' ? 'TMS confirmed ' : 'Simulated TMS confirmed ') +
      action,
  )
}
export async function receive(c, s, now, checkPin = simPin) {
  if (c.state === 'stopped') return
  const stop = stopRequested(s)
  if (
    !stop &&
    (c.job ||
      (c.result && c.state !== 'manual') ||
      (endStates.includes(c.state) &&
        !(/agent|एजेंट|முகவரிடம்/i.test(s) && c.state === 'closed')))
  )
    throw Error('This chat is closed or syncing.')
  message(c, now, 'customer', s)
  c.lang = detect(s, c.lang)
  const sayTo = (k, x = {}) => say(k, c.lang, { ...c, ...x })
  const send = (k, more = '') => message(c, now, 'agent', sayTo(k) + more)
  if (stop) {
    send('opt_out')
    book(c, now, 'opt_out', {})
    return
  }
  if (c.state === 'manual' || c.state === 'ops') {
    event(c, now, 'Customer replied to desk')
    return
  }
  const d = c.draft
  c.due = now + (c.reminded ? 75 * MIN : timerDelay)
  c.action = null
  if (
    d.confirm &&
    /^(?:yes(?:[, ]+correct)?|confirm(?:ed)?|ok(?:ay)?|yeah|sure|correct|y|haan(?: sahi hai)?|ha|हाँ(?:,? सही है)?|हां|ஆம்(?:,? சரி)?)[.!\s।]*$/iu.test(
      s,
    )
  ) {
    if (d.confirm === 'reattempt' && !validDay(d.payload.date, now)) {
      c.draft = {}
      return send('invalid', ' ' + sayTo('slot'))
    }
    if (d.confirm === 'address_update' && !d.validated) return send('pin')
    return book(c, now, d.confirm, d.payload)
  }
  if (d.confirm && /^(?:no|nope|nahi|नहीं|இல்லை)[.!\s]*$/i.test(s)) {
    c.draft = {}
    return send('redirect')
  }
  const k = intent(s, d.collect === 'address' && !d.confirm)
  if (d.confirm && k === 'unknown') {
    c.draft = {}
    return send('redirect')
  }
  function ask(action, payload, summary, validated = false) {
    c.draft = { confirm: action, payload, validated }
    message(c, now, 'agent', summary + ' ' + sayTo('confirm'))
    event(c, now, 'Awaiting confirmation · ' + action)
  }
  if (k === 'close_politely') {
    send(k)
    c.state = 'closed'
    c.action = k
    c.due = 0
    event(c, now, 'Politely ended · no write')
    return
  }
  if (k === 'human') return escalate(c, now, 'Customer requested an agent')
  if (k === 'no_promise') {
    c.draft = {}
    c.action = k
    return send(k, ' ' + sayTo('refused'))
  }
  if (k === 'return')
    return ask('rto', { reason: 'Customer confirmed return' }, sayTo('rto'))
  if (k === 'pay') return ask('prepaid', { mode: 'prepaid' }, sayTo('prepaid'))
  if (k === 'schedule') {
    const a = parseSlot(s, now, dateIST)
    const date = a.date || d.date,
      slot = a.slot || d.slot
    c.draft = { collect: 'slot', date, slot }
    if (date && !validDay(date, now)) {
      delete c.draft.date
      return send('invalid', ' ' + sayTo('slot'))
    }
    if (!date || !slots.includes(slot)) return send('slot')
    return ask(
      'reattempt',
      { date, slot, note: 'Confirmed by customer via web chat' },
      sayTo('reattempt', { date, slot: sayTo(slot) }),
    )
  }
  if (k === 'address') {
    const a = parseAddress(
      s,
      d.address || (d.confirm === 'address_update' ? d.payload : {}),
      c.city,
    )
    c.draft = { collect: 'address', address: a }
    if (a.pincode && !/^[1-9]\d{5}$/.test(a.pincode)) {
      event(c, now, 'Invalid PIN rejected')
      delete a.pincode
      return send('pin')
    }
    if (!a.line1 || !/\d/.test(a.line1) || !a.city) return send('address')
    if (!a.landmark || a.landmark.length < 2) return send('landmark')
    if (!a.pincode) return send('pin')
    let ok
    try {
      ok = await checkPin(a.pincode)
    } catch {
      return escalate(c, now, 'PIN lookup unavailable · no write')
    }
    if (!ok) {
      event(c, now, 'Unserviceable PIN rejected')
      delete a.pincode
      return send('unserved')
    }
    event(c, now, 'PIN serviceability verified')
    return ask(
      'address_update',
      a,
      sayTo('address_update') +
        ' ' +
        [a.line1, a.landmark, a.city, a.pincode].join(', ') +
        '.',
      true,
    )
  }
  c.action = 'redirect'
  c.unknown = (c.unknown || 0) + 1
  if (c.unknown >= 3) return escalate(c, now, 'Repeated unclear replies')
  send('redirect')
}
