'use client'
import React, { useState as useS, useEffect as useE, useRef } from 'react'
import {
  Package,
  PackageCheck,
  Headset,
  Wallet,
  LayoutDashboard,
  MessagesSquare,
  Headphones,
  Activity,
  ChartNoAxesCombined,
  Settings2,
  Plug,
  Smartphone,
  ChevronsUpDown,
  Bell,
  PanelLeft,
  ChevronDown,
  ChevronRight,
  CalendarDays,
  Download,
  Plus,
  Search,
  X,
  Check,
  Clock3,
  ChevronsLeft,
  ChevronsRight,
  Send,
  MessageCircle,
  Copy,
  RefreshCw,
  CheckCheck,
  CircleHelp,
  Bot,
  Ellipsis,
  ShieldCheck,
  UserRound,
  ArrowLeftRight,
  LifeBuoy,
  Globe2,
  Database,
  Wifi,
  Info,
  Play,
  TriangleAlert,
  CheckCircle2,
} from 'lucide-react'
import {
  LANG,
  STATES,
  REASONS,
  ACTIONS,
  MIN,
  dateIST,
  slots,
  validDay,
  pretty,
} from '../core/common.js'
import { say } from '../core/copy.js'
const pages = {
  overview: ['Overview', LayoutDashboard],
  conversations: ['Conversations', MessagesSquare],
  handoffs: ['Handoffs', Headphones],
  activity: ['Activity log', Activity],
  performance: ['Analytics', ChartNoAxesCombined],
  chat: ['Customer chat', Smartphone],
  integration: ['TMS integration', Plug],
  settings: ['Settings', Settings2],
}
const colors = ['#6058eb', '#22b899', '#f8ac43', '#ed7085', '#54a5f9']
const stamp = (t, day = false) =>
  new Date(t).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    ...(day ? { day: 'numeric', month: 'short' } : {}),
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
const timeAgo = (t) => {
  let d = (Date.now() - t) / MIN
  return d < 1
    ? 'Just now'
    : d < 60
      ? Math.floor(d) + 'm ago'
      : d < 1440
        ? Math.floor(d / 60) + 'h ago'
        : Math.floor(d / 1440) + 'd ago'
}
const num = (x) => x.toLocaleString('en-IN')
const money = (x) => '₹' + Number(x).toFixed(2)
const pct = (n, d) => (d ? +((n / d) * 100).toFixed(1) + '%' : '—')
const review = (c) => ['ops', 'error', 'manual'].includes(c.state) || c.failed
async function api(cmd, data) {
  let auth = sessionStorage.getItem('desk-auth')
  const r = await fetch('/api/' + cmd, {
    cache: 'no-store',
    method: data ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(auth && !cmd.includes('token=')
        ? { Authorization: 'Bearer ' + auth }
        : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  })
  if (r.status === 401) throw Error('auth')
  const j = await r.json()
  if (!r.ok || j.error) throw Error(j.error || 'Could not reach the desk.')
  return j
}
function initials(s) {
  return s
    ?.split(/\s+/)
    .map((z) => z[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}
function Avatar({ name }) {
  return (
    <span className={'avatar av' + ((name.charCodeAt(0) + name.length) % 6)}>
      {initials(name)}
    </span>
  )
}
function Status({ c }) {
  return (
    <span className={'badge ' + c.state}>
      <i />
      {STATES[c.state]}
    </span>
  )
}
function Select({ value, onChange, options, icon: Icon, label }) {
  return (
    <label className="select">
      {Icon && <Icon size={16} />}
      <select
        aria-label={label || 'Choose option'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      <ChevronDown size={15} />
    </label>
  )
}
function empty(t) {
  return (
    <div className="empty">
      <MessageCircle size={26} />
      <span>{t}</span>
    </div>
  )
}
function download(items) {
  const rows = [
    [
      'NDR',
      'AWB',
      'Brand',
      'Reason',
      'Language',
      'Status',
      'Outcome',
      'First message IST',
      'Last activity IST',
    ],
    ...items.map((c) => [
      c.id,
      c.awb,
      c.brand,
      c.reason,
      LANG[c.lang],
      STATES[c.state],
      ACTIONS[c.action] || '',
      stamp(c.opened, true),
      stamp(c.updated, true),
    ]),
  ]
  const csv = rows
    .map((r) =>
      r
        .map(
          (x) =>
            '"' +
            String(x)
              .replace(/^[=+\-@]/, "'$&")
              .replaceAll('"', '""') +
            '"',
        )
        .join(','),
    )
    .join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }))
  a.download = 'Dellivery-NDR-' + dateIST(Date.now()) + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 500)
}
function totals(rows, config) {
  const n = rows.length,
    saved = rows.filter((c) =>
      ['reattempt', 'prepaid', 'address_update'].includes(c.success),
    ),
    rev = rows.filter(review).length
  const rate = +(config.rate ?? 0.5),
    labor = +(config.labor ?? 5)
  const count = rows.reduce((s, c) => s + c.count, 0)
  const cost =
    count * rate + rows.filter((c) => review(c) || c.deskCost).length * labor
  const times = saved
    .map((c) => (c.resolved - c.attempted) / MIN)
    .sort((a, b) => a - b)
  const mid = Math.floor(times.length / 2)
  return {
    n,
    rescued: saved.length,
    rev,
    count,
    cost,
    rate,
    labor,
    per: saved.length ? cost / saved.length : null,
    within: rows.filter(
      (c) => c.opened - c.attempted <= 30 * MIN && c.count > 0,
    ).length,
    median: times.length
      ? Math.round((times[mid] + times[Math.floor((times.length - 1) / 2)]) / 2)
      : null,
  }
}
function days(rows, range, config) {
  const now = Date.now()
  let n =
    range === 'all'
      ? Math.min(
          90,
          Math.max(
            7,
            1 +
              Math.floor(
                (now - Math.min(now, ...rows.map((c) => c.opened))) / 86400000,
              ),
          ),
        )
      : Number(range)
  const buckets = Array.from({ length: n === 1 ? 8 : n }, (_, i) => {
    const key = dateIST(now, i + 1 - n)
    const list = rows.filter((c) =>
      n === 1
        ? Math.floor(((c.opened + 330 * MIN) % 86400000) / (180 * MIN)) === i
        : dateIST(c.opened) === key,
    )
    const label =
      n === 1
        ? String(i * 3).padStart(2, '0') + ':00'
        : new Date(key).toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'short',
            timeZone: 'UTC',
          })
    return { ...totals(list, config), label }
  })
  return buckets
}
function curve(pts) {
  return pts
    .map(([x, y], i) => {
      if (!i) return 'M' + x + ',' + y
      const [a, b] = pts[i - 1],
        l = pts[i - 2] || pts[i - 1],
        r = pts[i + 1] || pts[i],
        w = (x - a) / 3
      const slope = (left, m, right) =>
        (m - left) * (right - m) <= 0
          ? 0
          : Math.sign(right - left) *
            Math.min(Math.abs(m - left), Math.abs(right - m))
      return (
        'C' +
        [
          a + w,
          b + slope(l[1], b, y) / 2,
          x - w,
          y - slope(b, y, r[1]) / 2,
          x,
          y,
        ].join(',')
      )
    })
    .join(' ')
}
function Spark({ bins, k, color }) {
  let values = bins.map((b) => b[k] || 0)
  const low = Math.min(...values),
    diff = Math.max(...values) - low || 1
  const pts = values.map((v, i) => [
    (i / (values.length - 1)) * 89 + 1,
    31 - ((v - low) / diff) * 25,
  ])
  const d = curve(pts)
  return (
    <svg className="spark" viewBox="0 0 91 39" aria-hidden="true">
      <defs>
        <linearGradient id={k} x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".21" />
          <stop offset="1" stopColor={color} stopOpacity=".01" />
        </linearGradient>
      </defs>
      <path d={d + ' L90 39 L1 39Z'} fill={'url(#' + k + ')'} />
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}
function Kpis({ m, bins, jump }) {
  const cards = [
    [
      'Total NDRs',
      num(m.n),
      pct(m.within, m.n) + ' contacted in 30m',
      Package,
      'n',
      '#6058eb',
      'conversations',
    ],
    [
      'Rescued',
      num(m.rescued),
      pct(m.rescued, m.n) + ' rescue rate',
      PackageCheck,
      'rescued',
      '#12ac80',
      'rescued',
    ],
    [
      'Needs review',
      num(m.rev),
      pct(m.rev, m.n) + ' of all NDRs',
      Headset,
      'rev',
      '#f49625',
      'handoffs',
    ],
    [
      'Cost per rescue',
      m.per == null ? '—' : money(m.per),
      m.per == null
        ? 'Estimate unavailable'
        : (m.per <= 10 ? 'Below' : 'Above') + ' ₹10 target',
      Wallet,
      'per',
      '#975ce5',
      'performance',
    ],
  ]
  return (
    <section className="kpis">
      {cards.map(([label, n, sub, Icon, k, color, go]) => (
        <button className="card kpi" key={k} onClick={() => jump(go)}>
          <span className="klabel">
            <span style={{ color, background: color + '18' }}>
              <Icon size={19} />
            </span>
            {label}
          </span>
          <strong>{n}</strong>
          <span className="sub">{sub}</span>
          <Spark {...{ k, color, bins }} />
        </button>
      ))}
    </section>
  )
}
function Trends({ bins }) {
  const [hover, set] = useS(null),
    max = Math.max(...bins.map((b) => b.n), 4),
    step = Math.max(
      1,
      Math.ceil(max / 4 / (max > 20 ? 5 : 1)) * (max > 20 ? 5 : 1),
    ),
    top = step * 4
  const w = 520,
    h = 175,
    cur = hover == null ? null : bins[hover]
  return (
    <div className="card chart">
      <div className="row">
        <h3>Recovery trends</h3>
        <div className="legend">
          <span>
            <i style={{ background: colors[0] }} />
            Total NDRs
          </span>
          <span>
            <i style={{ background: colors[1] }} />
            Rescued
          </span>
        </div>
      </div>
      <div
        className="plot"
        onMouseLeave={() => set(null)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          set(
            Math.round(
              Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) *
                (bins.length - 1),
            ),
          )
        }}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <div className="gridline" key={i} style={{ top: 25 * i + '%' }}>
            <span>{top - i * step}</span>
          </div>
        ))}
        <svg viewBox={'0 0 ' + w + ' ' + h} preserveAspectRatio="none">
          {['n', 'rescued'].map((k, j) => {
            const pts = bins.map((b, i) => [
                (i * w) / (bins.length - 1),
                h - (b[k] / top) * h,
              ]),
              d = curve(pts)
            return (
              <g key={k}>
                <defs>
                  <linearGradient id={'area' + j} x2="0" y2="1">
                    <stop stopColor={colors[j]} stopOpacity=".2" />
                    <stop offset="1" stopColor={colors[j]} stopOpacity=".015" />
                  </linearGradient>
                </defs>
                <path
                  d={d + ' L520 175 L0 175Z'}
                  fill={'url(#area' + j + ')'}
                />
                <path
                  d={d}
                  stroke={colors[j]}
                  strokeWidth="2.7"
                  vectorEffect="non-scaling-stroke"
                  strokeLinecap="round"
                  fill="none"
                />
                {pts.map(
                  ([x, y], i) =>
                    (bins.length < 10 || hover === i) && (
                      <circle
                        key={i}
                        cx={x}
                        cy={y}
                        r={hover === i ? 5 : 3.6}
                        stroke="white"
                        strokeWidth="1.7"
                        fill={colors[j]}
                      />
                    ),
                )}
              </g>
            )
          })}
        </svg>
        {bins.map(
          ({ label }, i) =>
            (i === bins.length - 1 || i % Math.ceil(bins.length / 8) === 0) && (
              <span
                className="axis"
                key={i}
                style={{ left: (i / (bins.length - 1)) * 100 + '%' }}
              >
                {label}
              </span>
            ),
        )}
        {cur && (
          <div
            className="tooltip"
            style={{
              left:
                Math.min(82, Math.max(16, (hover / (bins.length - 1)) * 100)) +
                '%',
            }}
          >
            <b>{cur.label}</b>
            <div>
              {cur.n} NDRs · {cur.rescued} rescued
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
function Donut({ rows, filter }) {
  let start = 0
  const values = Object.entries(REASONS)
    .map(([k, label], i) => ({
      k,
      label,
      color: colors[i],
      n: rows.filter((c) => c.reason === k).length,
    }))
    .sort((a, b) => b.n - a.n)
  return (
    <div className="card donut">
      <h3>NDR reasons</h3>
      <div className="split">
        <div className="ring">
          <svg viewBox="0 0 120 120">
            <circle
              cx="60"
              cy="60"
              r="50"
              fill="none"
              stroke="#f1f3f8"
              strokeWidth="16"
            />
            {values.map(({ k, color, n }) => {
              let len = (n / (rows.length || 1)) * 100,
                offset = start
              start += len
              return (
                <circle
                  key={k}
                  cx="60"
                  cy="60"
                  r="50"
                  fill="none"
                  pathLength="100"
                  stroke={color}
                  strokeWidth="16"
                  strokeDasharray={Math.max(0, len - 0.55) + ' 100'}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 60 60)"
                />
              )
            })}
          </svg>
          <div>
            <strong>{num(rows.length)}</strong>
            <small>Total NDRs</small>
          </div>
        </div>
        <div className="reasons">
          {values.map(({ k, label, color, n }) => (
            <button
              key={k}
              title={n + ' conversations'}
              onClick={() => filter(k)}
            >
              <i style={{ background: color }} />
              <span>{label}</span>
              <b>{pct(n, rows.length)}</b>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
function Table({ rows, open, recent, jump }) {
  return (
    <section className="card tablecard">
      {recent && (
        <div className="row">
          <h3>Recent conversations</h3>
          <button className="txt" onClick={() => jump('conversations')}>
            View all
          </button>
        </div>
      )}
      {rows.length ? (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  'Customer',
                  'AWB',
                  'Brand',
                  'NDR reason',
                  'Language',
                  'Status',
                  'Last activity',
                  '',
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => open(c.id)}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') open(c.id)
                  }}
                >
                  <td>
                    <div className="name">
                      <Avatar name={c.name} />
                      <b>{c.name}</b>
                    </div>
                  </td>
                  <td className="muted code">{c.awb}</td>
                  <td>{c.brand}</td>
                  <td>{REASONS[c.reason] || c.reason}</td>
                  <td>{LANG[c.lang]}</td>
                  <td>
                    <Status c={c} />
                  </td>
                  <td className="muted" title={stamp(c.updated, true)}>
                    {timeAgo(c.updated)}
                  </td>
                  <td>
                    <ChevronRight size={16} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        empty('No conversations match this view.')
      )}
    </section>
  )
}
function Messages({ c, customer }) {
  const end = useRef()
  useE(() => {
    if (end.current) end.current.scrollTop = end.current.scrollHeight
  }, [c.messages.length])
  return (
    <div className={'msgs ' + (customer ? 'whatsapp' : '')} ref={end}>
      {c.messages.map((m, i) => (
        <div
          className={
            (m.role === 'customer') === customer ? 'bubble mine' : 'bubble'
          }
          key={i}
        >
          {!customer && (
            <b>
              {m.role === 'customer'
                ? c.name
                : m.role === 'ops'
                  ? 'Ops desk'
                  : 'Delivery agent'}
            </b>
          )}
          {m.text}
          <small>
            {stamp(m.at)}
            {customer && m.role === 'customer' && <CheckCheck size={15} />}
          </small>
        </div>
      ))}
    </div>
  )
}
function Composer({ send, busy, placeholder }) {
  const [msg, set] = useS('')
  return (
    <form
      className="composer"
      onSubmit={async (e) => {
        e.preventDefault()
        if (msg.trim() && (await send(msg))) set('')
      }}
    >
      <input
        placeholder={placeholder}
        aria-label={placeholder}
        maxLength="1000"
        value={msg}
        onChange={(e) => set(e.target.value)}
      />
      <button
        disabled={busy || !msg.trim()}
        className="primary"
        aria-label="Send message"
      >
        <Send size={18} />
      </button>
    </form>
  )
}
function Customer({ token, leave }) {
  const [c, setC] = useS(),
    [busy, setBusy] = useS(false),
    [error, err] = useS(''),
    [choice, choose] = useS(''),
    [slotDate, sd] = useS('')
  async function refresh() {
    try {
      const next = await api('chat?token=' + encodeURIComponent(token))
      setC((prev) => (prev && prev.version > next.version ? prev : next))
    } catch (e) {
      err(e.message)
    }
  }
  useE(() => {
    refresh()
    const t = setInterval(refresh, 4000)
    return () => clearInterval(t)
  }, [token])
  async function send(text) {
    setBusy(true)
    err('')
    try {
      const next = await api('message?token=' + encodeURIComponent(token), {
        text,
        version: c.version,
      })
      setC(next)
      choose('')
      sd('')
      return true
    } catch (e) {
      err(e.message)
      refresh()
    } finally {
      setBusy(false)
    }
  }
  const t = (k) => say(k, c.lang)
  const closed =
    c &&
    ['rescued', 'stopped', 'returned', 'pending', 'error', 'closed'].includes(
      c.state,
    )
  return (
    <main className="customerPage">
      <div className="phone">
        <header>
          <span className="parcel">
            <Package size={23} />
          </span>
          <div>
            <strong>
              Dellivery <ShieldCheck size={17} />
            </strong>
            <small>{c ? c.brand + ' · ' + c.awb : 'Delivery support'}</small>
          </div>
          {leave && (
            <button onClick={leave} className="icon" aria-label="Close chat">
              <X size={21} />
            </button>
          )}
        </header>
        {c ? (
          <>
            <div className="notice">
              {c.source === 'demo'
                ? 'Practice chat · Simulated TMS'
                : 'Sandbox shipment'}{' '}
              · {LANG[c.lang]}
            </div>
            <Messages c={c} customer={true} />
            {c.state === 'open' && (
              <div className="quick">
                {choice === 'slots' || c.collect === 'slot' ? (
                  <>
                    {!slotDate
                      ? [0, 1, 2, 3]
                          .map((i) => dateIST(Date.now(), i))
                          .filter((d) => validDay(d, Date.now()))
                          .map((d) => (
                            <button key={d} onClick={() => sd(d)}>
                              {pretty(d)}
                            </button>
                          ))
                      : slots.map((slot) => (
                          <button
                            key={slot}
                            disabled={busy}
                            onClick={() => send(slotDate + ' ' + t(slot))}
                          >
                            {t(slot)}
                          </button>
                        ))}
                    <button disabled={busy} onClick={() => send(t('human'))}>
                      {t('human')}
                    </button>
                  </>
                ) : c.confirm ? (
                  ['yes', 'no'].map((k) => (
                    <button disabled={busy} key={k} onClick={() => send(t(k))}>
                      {t(k)}
                    </button>
                  ))
                ) : (
                  ['retry', 'change', 'pay', 'back', 'human'].map((k) => (
                    <button
                      disabled={busy}
                      key={k}
                      onClick={() =>
                        k === 'retry' ? choose('slots') : send(t(k))
                      }
                    >
                      {t(k)}
                    </button>
                  ))
                )}
              </div>
            )}
            {c.state === 'closed' && (
              <button className="btn" onClick={() => send(t('human'))}>
                {t('human')}
              </button>
            )}
            {closed ? (
              <div className="notice">
                {STATES[c.state]}
                {c.state !== 'stopped' && (
                  <button
                    className="txt"
                    disabled={busy}
                    onClick={() => send('STOP')}
                  >
                    STOP
                  </button>
                )}
              </div>
            ) : (
              <Composer
                {...{ busy, send }}
                placeholder={
                  {
                    en: 'Type a message',
                    hi: 'संदेश लिखें',
                    ta: 'செய்தியை எழுதவும்',
                    hinglish: 'Message likhein',
                  }[c.lang]
                }
              />
            )}
          </>
        ) : (
          <div className="empty">{error || 'Opening chat…'}</div>
        )}
        {error && c && <div className="alert">{error}</div>}
      </div>
    </main>
  )
}
function Details({ id, close, refresh, notify }) {
  const [c, set] = useS(),
    [busy, lock] = useS(false),
    [tab, select] = useS('chat')
  async function load() {
    try {
      const r = await api('detail?id=' + encodeURIComponent(id))
      set((old) => (old && old.version > r.version ? old : r))
    } catch (e) {
      notify(e.message)
    }
  }
  useE(() => {
    load()
    const t = setInterval(load, 3500)
    return () => clearInterval(t)
  }, [id])
  async function doIt(op, text) {
    lock(true)
    try {
      set(
        await api('control?id=' + encodeURIComponent(id), {
          op,
          text,
          version: c.version,
        }),
      )
      refresh()
      return true
    } catch (e) {
      notify(e.message)
      load()
    } finally {
      lock(false)
    }
  }
  const url = c ? location.origin + '/#customer/' + c.token : ''
  return (
    <div className="shade" onClick={close}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()}>
        {c ? (
          <>
            <div className="row">
              <div className="name">
                <Avatar name={c.name} />
                <div>
                  <h3>{c.name}</h3>
                  <small>
                    {c.awb} · {LANG[c.lang]}
                  </small>
                </div>
              </div>
              <button className="icon" onClick={close} aria-label="Close">
                <X size={20} />
              </button>
            </div>
            <div className="facts">
              <div className="row">
                <b>
                  {c.brand} · ₹{num(c.amount)} COD
                </b>
                <Status c={c} />
              </div>
              <p>
                {REASONS[c.reason]} · {c.city} · Attempt {c.attemptNo}
              </p>
              <small>
                {c.source === 'demo' ? 'Simulated TMS' : 'TMS sandbox'} ·{' '}
                {ACTIONS[c.action] || 'No outcome yet'}
              </small>
            </div>
            <div className="tabs">
              {['chat', 'timeline', 'write-back'].map((t) => (
                <button
                  className={t === tab ? 'on' : ''}
                  key={t}
                  onClick={() => select(t)}
                >
                  {t}
                </button>
              ))}
            </div>
            {tab === 'chat' ? (
              <Messages c={c} customer={false} />
            ) : tab === 'timeline' ? (
              <div className="msgs">
                {c.audit.map((e, i) => (
                  <div className="log" key={i}>
                    <Clock3 size={16} />
                    <div>
                      {e.what}
                      <small>{stamp(e.at, true)}</small>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="msgs">
                <p>
                  {c.source === 'demo'
                    ? 'Simulated response · No external writes'
                    : 'Sandbox write status'}
                </p>
                <pre>
                  {JSON.stringify(
                    c.job || c.result || { status: 'No write requested' },
                    null,
                    2,
                  )}
                </pre>
              </div>
            )}
            {c.state === 'manual' && (
              <Composer
                busy={busy}
                send={(s) => doIt('reply', s)}
                placeholder="Reply as the ops desk"
              />
            )}
            <div className="drawerActions">
              <div className="flex">
                <a className="btn" href={url} target="_blank" rel="noreferrer">
                  <Smartphone size={16} />
                  Customer chat
                </a>
                <button
                  className="btn"
                  aria-label="Copy private chat link"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(url)
                      notify('Private chat link copied')
                    } catch {
                      notify('Open Customer chat and copy its URL')
                    }
                  }}
                >
                  <Copy size={16} />
                </button>
                {c.state === 'manual' ? (
                  <>
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => doIt('release')}
                    >
                      Release
                    </button>
                    <button
                      className="btn"
                      disabled={busy}
                      onClick={() => doIt('close')}
                    >
                      Close case
                    </button>
                  </>
                ) : c.job && !c.job.next ? (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => doIt('retry')}
                  >
                    Retry sync
                  </button>
                ) : (
                  c.state !== 'stopped' &&
                  !c.job && (
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => doIt('take')}
                    >
                      <Headset size={16} />
                      Take over
                    </button>
                  )
                )}
              </div>
              {c.source === 'demo' && c.state === 'open' && (
                <button className="txt" onClick={() => doIt('advance')}>
                  <Clock3 size={15} />
                  Simulate {c.reminded ? 'handoff' : 'reminder'}
                </button>
              )}
            </div>
          </>
        ) : (
          empty('Loading conversation…')
        )}
      </aside>
    </div>
  )
}
function NewChat({ start }) {
  const [name, set] = useS('Aarav Rao'),
    [lang, sl] = useS('en'),
    [reason, sr] = useS('CUSTOMER_NOT_REACHABLE')
  return (
    <form
      className="card form"
      onSubmit={(e) => {
        e.preventDefault()
        start({ name, lang, reason })
      }}
    >
      <div className="round">
        <MessageCircle size={25} />
      </div>
      <h3>Start a practice conversation</h3>
      <p>
        Create a sample NDR, then reply as the customer. Follow the same
        conversation from the desk.
      </p>
      <label>
        Customer name
        <input
          value={name}
          onChange={(e) => set(e.target.value)}
          maxLength={45}
          required
        />
      </label>
      <div>
        Preferred language
        <Select
          options={LANG}
          value={lang}
          onChange={sl}
          label="Preferred language"
        />
      </div>
      <div>
        Delivery issue
        <Select
          options={REASONS}
          value={reason}
          onChange={sr}
          label="Delivery issue"
        />
      </div>
      <button className="primary">
        <MessageCircle size={17} />
        Open customer chat
      </button>
    </form>
  )
}
function Settings({ config, save }) {
  const [rate, sr] = useS(config.rate ?? 0.5),
    [labor, sl] = useS(config.labor ?? 5)
  return (
    <form
      className="card form"
      onSubmit={(e) => {
        e.preventDefault()
        save({ rate: +rate, labor: +labor })
      }}
    >
      <h3>Cost assumptions</h3>
      <p>
        Estimated cost per rescue divides outbound chat costs and desk review
        costs by confirmed rescue actions.
      </p>
      <label>
        Outbound message cost (₹)
        <input
          type="number"
          step=".01"
          min="0"
          max="10000"
          required
          value={rate}
          onChange={(e) => sr(e.target.value)}
        />
      </label>
      <label>
        Desk review cost per case (₹)
        <input
          type="number"
          step=".01"
          min="0"
          max="10000"
          required
          value={labor}
          onChange={(e) => sl(e.target.value)}
        />
      </label>
      <p>
        Illustrative estimates only. The on-device classifier has no model API
        fee. Hosting and fixed costs are excluded.
      </p>
      <button className="primary">Save assumptions</button>
    </form>
  )
}
function Analytics({ m, rows, jump }) {
  const stats = [
    ['Contacted within 30 min', pct(m.within, m.n)],
    ['Median time to rescue', m.median == null ? '—' : m.median + ' min'],
    [
      'Requested returns',
      pct(rows.filter((r) => r.success === 'rto').length, m.n),
    ],
    ['Cost per rescue', m.per === null ? '—' : money(m.per)],
  ]
  return (
    <>
      <div className="kpis">
        {stats.map(([label, n]) => (
          <div className="card kpi" key={label}>
            <span className="klabel">{label}</span>
            <strong>{n}</strong>
          </div>
        ))}
      </div>
      <div className="duo">
        <div className="card form">
          <h3>Rescue breakdown</h3>
          {['reattempt', 'address_update', 'prepaid', 'rto', 'opt_out'].map(
            (a) => (
              <div className="metric" key={a}>
                <span>{ACTIONS[a]}</span>
                <b>{rows.filter((c) => c.success === a).length}</b>
              </div>
            ),
          )}
          <p>
            A rescue counts a confirmed reattempt, address change or prepaid
            request. Final delivery, payment collection and actual RTO need
            downstream courier data.
          </p>
        </div>
        <div className="card form">
          <h3>Estimated operating cost</h3>
          <div className="metric">
            Outbound messages
            <b>
              {m.count} × {money(m.rate)}
            </b>
          </div>
          <div className="metric">
            Desk review allowance<b>{money(m.cost - m.count * m.rate)}</b>
          </div>
          <div className="metric">
            Total estimate<b>{money(m.cost)}</b>
          </div>
          <p>
            The desk’s target is ₹10 or less per rescue. Review rates are
            assumptions. Replayed events use simulated timings.
          </p>
          <button className="btn" onClick={() => jump('settings')}>
            Edit cost assumptions
          </button>
        </div>
      </div>
    </>
  )
}
function Integration({ data, source, setSource, sync, loading }) {
  return (
    <div className="duo">
      <section className="card form">
        <div className="row">
          <h3>Dellivery TMS</h3>
          <span className={'badge ' + (data.connected ? 'rescued' : 'ops')}>
            <i />
            {data.connected ? 'Key configured' : 'No key'}
          </span>
        </div>
        <p>
          {data.connected
            ? 'Poll open NDRs in pages of 50. Each write uses a stable key to prevent double booking.'
            : 'Replay is available offline. Set TMS_KEY in the server environment to poll the Dellivery sandbox. The GitHub package includes setup instructions.'}
        </p>
        <div className="metric">
          Current dataset<b>{source === 'demo' ? 'Replay' : 'TMS sandbox'}</b>
        </div>
        <div className="metric">
          Last successful poll
          <b>
            {data.config.lastPull
              ? stamp(+data.config.lastPull, true)
              : 'Never'}
          </b>
        </div>
        <div className="metric">
          Next page<b>{data.config.page || 1}</b>
        </div>
        <div className="metric">
          Rate limit<b>30 calls / min</b>
        </div>
        {data.config.pollError && (
          <div className="alert">{data.config.pollError}</div>
        )}
        <div className="flex">
          <button
            className="btn"
            onClick={() => setSource(source === 'live' ? 'demo' : 'live')}
          >
            <ArrowLeftRight size={16} />
            Switch to {source === 'live' ? 'replay' : 'sandbox'}
          </button>
          {data.connected && (
            <button className="primary" disabled={loading} onClick={sync}>
              <RefreshCw size={16} />
              Poll now
            </button>
          )}
        </div>
      </section>
      <section className="card form">
        <h3>How this desk works</h3>
        <p>
          Replay pairs 300 supplied examples with sample shipments. Dates and
          response times are simulated. Historical chats pause at their last
          turn. Practice chats use real timers.
        </p>
        <p>
          Customers reply in a private web chat. To open it, select a
          conversation and choose Customer chat. The agent interprets English,
          Hindi, Hinglish and Tamil locally.
        </p>
        <p>
          One reminder goes out after 45 minutes of silence. After another 75
          minutes, the case moves to Handoffs. STOP blocks further contact.
        </p>
        <p>
          {data.mode === 'local'
            ? 'The Node worker runs as long as the server is up.'
            : 'This preview processes timers while the desk is open. Run the Node service continuously for unattended polling.'}
        </p>
      </section>
    </div>
  )
}
function Desk() {
  const [source, setSource] = useS(
      localStorage.getItem('ndr-source') || 'demo',
    ),
    [data, setData] = useS(null),
    [error, setError] = useS(''),
    [toast, toastSet] = useS(''),
    [range, setRange] = useS('7'),
    [selected, select] = useS(''),
    [page, p] = useS('overview'),
    [side, toggle] = useS(false),
    [menu, sm] = useS(''),
    [query, sq] = useS(''),
    [status, ss] = useS(''),
    [reason, sr] = useS(''),
    [index, si] = useS(0),
    [practicing, practice] = useS(null),
    [loading, setLoading] = useS(false)
  const timer = useRef(),
    sourceRef = useRef(source)
  sourceRef.current = source
  const notify = (t) => {
    toastSet(t)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => toastSet(''), 3600)
  }
  function changeSource(s) {
    localStorage.setItem('ndr-source', s)
    setSource(s)
    sm('')
    si(0)
    setRange(s === 'demo' ? '7' : 'all')
    if (s !== source) setData(null)
  }
  async function load() {
    try {
      const d = await api('list?source=' + source)
      if (sourceRef.current !== source) return
      setData(d)
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }
  useE(() => {
    load()
    const t = setInterval(() => {
      if (!document.hidden) load()
    }, 15000)
    return () => clearInterval(t)
  }, [source])
  useE(() => {
    if (!data || data.mode === 'local') return
    const t = setInterval(
      () => api('tick', {}).catch(() => {}),
      data.connected ? 2800 : 15000,
    )
    return () => clearInterval(t)
  }, [data?.mode, data?.connected])
  useE(() => {
    const close = (e) => {
      if (e.key === 'Escape') {
        select('')
        sm('')
        toggle(false)
      }
    }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [])
  function jump(next, reason = '') {
    p(next === 'rescued' ? 'conversations' : next)
    ss(next === 'rescued' ? 'rescued' : '')
    sq('')
    sr(reason)
    si(0)
    select('')
    sm('')
    if (innerWidth <= 960) toggle(false)
    window.scrollTo(0, 0)
  }
  async function run(cmd, body) {
    setLoading(true)
    try {
      const r = await api(cmd, body)
      await load()
      return r
    } catch (e) {
      notify(e.message)
    } finally {
      setLoading(false)
    }
  }
  if (practicing)
    return (
      <Customer
        token={practicing.token}
        leave={() => {
          practice(null)
          changeSource('demo')
          jump('conversations')
          setRange('all')
          select(practicing.id)
          if (source === 'demo') load()
        }}
      />
    )
  if (error === 'auth')
    return (
      <main className="customerPage">
        <form
          className="card form"
          onSubmit={(e) => {
            e.preventDefault()
            sessionStorage.setItem('desk-auth', e.target.auth.value)
            load()
            e.target.auth.value = ''
            notify('Checking access…')
          }}
        >
          <h3>Dellivery operations</h3>
          <label>
            Desk access token
            <input
              name="auth"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          <button className="primary">Sign in</button>
          {toast}
        </form>
      </main>
    )
  if (!data)
    return (
      <main className="customerPage">
        <div className="loading">
          <img src="/favicon.svg" width="42" alt="" />
          {error ? (
            <>
              <p>{error}</p>
              <button className="btn" onClick={load}>
                Retry
              </button>
            </>
          ) : (
            'Loading rescue desk…'
          )}
        </div>
      </main>
    )
  const all = data.items
  const rows = all.filter(
    (c) =>
      range === 'all' ||
      dateIST(c.opened) >= dateIST(Date.now(), 1 - Number(range)),
  )
  const m = totals(rows, data.config),
    bins = days(rows, range, data.config)
  const handoffs = all.filter(review)
  const list = rows.filter(
    (c) =>
      (page !== 'handoffs' || review(c)) &&
      (!status || status === c.state) &&
      (!reason || reason === c.reason) &&
      [c.name, c.id, c.awb, c.brand, c.city, LANG[c.lang]]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  const logs = list
    .flatMap((c) => c.audit.map((e) => ({ ...e, c })))
    .sort((a, b) => b.at - a.at)
  const filtered = page === 'activity' ? logs : list
  const maxIdx = Math.max(0, Math.ceil(filtered.length / 12) - 1),
    offset = Math.min(maxIdx, index) * 12
  const nav = (k) => {
    const [title, I] = pages[k]
    return (
      <button
        key={k}
        className={'nav ' + (page === k ? 'active' : '')}
        title={title}
        onClick={() => jump(k)}
      >
        <I size={19} />
        <span>{title}</span>
        {k === 'handoffs' && handoffs.length > 0 && <b>{handoffs.length}</b>}
      </button>
    )
  }
  const showRange = [
    'overview',
    'conversations',
    'handoffs',
    'activity',
    'performance',
  ].includes(page)
  const menuToggle = (k) => sm(menu === k ? '' : k)
  return (
    <div
      className={'shell ' + (side ? 'toggled' : '')}
      onClick={(e) => {
        if (!e.target.closest('.popup')) sm('')
      }}
    >
      <aside className="sidebar">
        <button className="brand" onClick={() => jump('overview')}>
          <img src="/favicon.svg" alt="" width="34" />
          <span>Dellivery</span>
        </button>
        <div className="group">Workspace</div>
        {[
          'overview',
          'conversations',
          'handoffs',
          'activity',
          'performance',
        ].map(nav)}
        <div className="group secondary">Tools</div>
        {['chat', 'integration', 'settings'].map(nav)}
        <div className="bottom">
          <div className="popup">
            <button
              className="source"
              title="Select data source"
              onClick={() => menuToggle('source')}
            >
              <Database size={18} />
              <div>
                <b>{source === 'demo' ? 'Replay mode' : 'TMS sandbox'}</b>
                <small>
                  {source === 'demo'
                    ? 'Sample data'
                    : data.connected
                      ? 'Key configured'
                      : 'Disconnected'}
                </small>
              </div>
              <ChevronsUpDown size={16} />
            </button>
            {menu === 'source' && (
              <div className="pop sourcePop">
                <button onClick={() => changeSource('demo')}>
                  Replay mode
                </button>
                <button onClick={() => changeSource('live')}>
                  TMS sandbox
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>
      {side && <div className="cover" onClick={() => toggle(false)} />}
      <div className="workspace">
        <header className="topbar">
          <div className="crumb">
            <button
              aria-label="Toggle navigation"
              className="icon"
              onClick={() => toggle(!side)}
            >
              <PanelLeft size={19} />
            </button>
            <span>Rescue desk</span>
            <ChevronRight size={15} />
            <b>{pages[page][0]}</b>
          </div>
          <div className="tools">
            <button
              className={
                'agent ' +
                (error || (source === 'live' && !data.connected) ? 'off' : '')
              }
              onClick={() => jump('integration')}
            >
              <i />
              {error
                ? 'Offline'
                : source === 'live' && !data.connected
                  ? 'TMS offline'
                  : 'Agent online'}
            </button>
            <div className="popup">
              <button
                className="bell icon"
                aria-label="Notifications"
                onClick={() => menuToggle('bell')}
              >
                <Bell size={20} />
                {handoffs.length > 0 && <i />}
              </button>
              {menu === 'bell' && (
                <div className="pop bellbox">
                  <b>Notifications</b>
                  <p>{handoffs.length} cases need desk review.</p>
                  {handoffs.slice(0, 3).map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        select(c.id)
                        sm('')
                      }}
                    >
                      {c.name} · {ACTIONS[c.action] || STATES[c.state]}
                    </button>
                  ))}
                  <button className="txt" onClick={() => jump('handoffs')}>
                    View handoffs
                  </button>
                </div>
              )}
            </div>
            <div className="popup">
              <button className="user" onClick={() => menuToggle('user')}>
                <span className="avatar av1">RM</span>
                <div>
                  <b>Ritu Malhotra</b>
                  <small>Ops lead</small>
                </div>
                <ChevronDown size={15} />
              </button>
              {menu === 'user' && (
                <div className="pop">
                  <button onClick={() => jump('settings')}>
                    Cost settings
                  </button>
                  <button onClick={() => jump('integration')}>
                    Data source
                  </button>
                  {sessionStorage.getItem('desk-auth') && (
                    <button
                      onClick={() => {
                        sessionStorage.removeItem('desk-auth')
                        location.reload()
                      }}
                    >
                      Sign out
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="content">
          <div className="pageHead row">
            <h1>{page === 'overview' ? 'NDR overview' : pages[page][0]}</h1>
            {showRange && (
              <div className="flex">
                <Select
                  label="Date range"
                  icon={CalendarDays}
                  options={{
                    1: 'Today',
                    7: 'Last 7 days',
                    30: 'Last 30 days',
                    all: 'All time',
                  }}
                  value={range}
                  onChange={(r) => {
                    setRange(r)
                    si(0)
                  }}
                />
                {page === 'conversations' && (
                  <button className="primary" onClick={() => jump('chat')}>
                    <Plus size={16} />
                    New chat
                  </button>
                )}
                <button
                  className={page === 'overview' ? 'primary' : 'btn'}
                  onClick={() => download(list)}
                >
                  <Download size={16} />
                  Export
                </button>
              </div>
            )}
          </div>
          {source === 'live' && showRange && !data.connected && (
            <div className="alert">
              No sandbox key configured.{' '}
              <button className="txt" onClick={() => jump('integration')}>
                Connection details
              </button>{' '}
              ·{' '}
              <button className="txt" onClick={() => changeSource('demo')}>
                Return to replay
              </button>
            </div>
          )}
          {error && <div className="alert">{error}</div>}
          {page === 'overview' && (
            <>
              <Kpis {...{ m, bins, jump }} />
              <div className="charts">
                <Trends bins={bins} />
                <Donut rows={rows} filter={(r) => jump('conversations', r)} />
              </div>
              <Table recent rows={rows.slice(0, 6)} open={select} jump={jump} />
            </>
          )}
          {['conversations', 'handoffs', 'activity'].includes(page) && (
            <>
              <div className="filters">
                <label className="search">
                  <Search size={18} />
                  <input
                    value={query}
                    onChange={(e) => {
                      sq(e.target.value)
                      si(0)
                    }}
                    placeholder="Search customer, AWB or brand"
                    aria-label="Search"
                  />
                </label>
                <Select
                  value={reason}
                  label="Filter by reason"
                  onChange={(r) => {
                    sr(r)
                    si(0)
                  }}
                  options={{ '': 'All reasons', ...REASONS }}
                />
                <Select
                  label="Filter by status"
                  value={status}
                  onChange={(r) => {
                    ss(r)
                    si(0)
                  }}
                  options={{ '': 'All statuses', ...STATES }}
                />
              </div>
              {page === 'activity' ? (
                <div className="card loglist">
                  {!logs.length
                    ? empty('No activity for this period')
                    : logs.slice(offset, offset + 12).map((e, i) => (
                        <button
                          key={i}
                          className="log"
                          onClick={() => select(e.c.id)}
                        >
                          <Activity size={17} />
                          <div>
                            <b>{e.what}</b>
                            <small>
                              {e.c.name} · {e.c.awb}
                            </small>
                          </div>
                          <small>{stamp(e.at, true)}</small>
                        </button>
                      ))}
                </div>
              ) : (
                <Table rows={list.slice(offset, offset + 12)} open={select} />
              )}
              <div className="pages">
                <span>
                  {filtered.length ? offset + 1 : 0}–
                  {Math.min(filtered.length, offset + 12)} of {filtered.length}{' '}
                  {page === 'activity' ? 'events' : 'conversations'}
                </span>
                <button
                  className="btn"
                  disabled={!offset}
                  onClick={() => si(index - 1)}
                >
                  Previous
                </button>
                <button
                  className="btn"
                  disabled={index >= maxIdx}
                  onClick={() => si(index + 1)}
                >
                  Next
                </button>
              </div>
            </>
          )}
          {page === 'performance' && <Analytics {...{ m, rows, jump }} />}
          {page === 'chat' && (
            <NewChat
              start={async (body) => {
                if (loading) return
                const c = await run('new', body)
                if (c) practice(c)
              }}
            />
          )}
          {page === 'integration' && (
            <Integration
              {...{ data, source, setSource: changeSource, loading }}
              sync={async () => {
                if (await run('sync', {})) notify('Poll requested')
              }}
            />
          )}
          {page === 'settings' && (
            <Settings
              config={data.config}
              save={async (b) => {
                if (await run('settings', b)) notify('Cost assumptions saved')
              }}
            />
          )}
        </main>
      </div>
      {selected && (
        <Details
          key={selected}
          id={selected}
          close={() => select('')}
          refresh={load}
          notify={notify}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
export default function App() {
  const [hash, set] = useS(null)
  useE(() => {
    const f = () => set(location.hash)
    f()
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  if (hash === null) return null
  return hash.startsWith('#customer/') ? (
    <Customer token={hash.slice(10)} />
  ) : (
    <Desk />
  )
}
