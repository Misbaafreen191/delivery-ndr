export const LANG = {
  en: 'English',
  hi: 'Hindi',
  hinglish: 'Hinglish',
  ta: 'Tamil',
}
export const REASONS = {
  CUSTOMER_NOT_REACHABLE: 'Unreachable',
  ADDRESS_ISSUE: 'Address issue',
  FUTURE_DELIVERY_REQUESTED: 'Future delivery',
  CUSTOMER_REFUSED: 'Refused',
  COD_NOT_READY: 'COD not ready',
}
export const ACTIONS = {
  reattempt: 'Reattempt booked',
  address_update: 'Address corrected',
  prepaid: 'Prepaid requested',
  rto: 'Return requested',
  opt_out: 'Opted out',
  close_politely: 'Closed politely',
  no_reply: 'No reply',
  redirect: 'Redirected',
  no_promise: 'Policy guidance',
}
export const STATES = {
  open: 'In progress',
  ops: 'Needs review',
  manual: 'Taken over',
  rescued: 'Rescued',
  returned: 'RTO',
  stopped: 'Opted out',
  closed: 'Closed',
  pending: 'Sync pending',
  error: 'Sync failed',
}
export const DAY = 86400000,
  MIN = 60000,
  IST = 330 * MIN
export const dateIST = (at, offset = 0) =>
  new Date(at + IST + offset * DAY).toISOString().slice(0, 10)
export const validDay = (date, now) =>
  [0, 1, 2, 3].some((i) => dateIST(now, i) === date) &&
  new Date(date + 'T00:00:00Z').getUTCDay() !== 0
export const slots = ['morning', 'afternoon', 'evening']
export const pretty = (s) =>
  s
    ? new Date(s + 'T00:00:00Z').toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        weekday: 'short',
        timeZone: 'UTC',
      })
    : ''
export const sandbox = 'https://d2fx6o52qv8n2b.cloudfront.net'
