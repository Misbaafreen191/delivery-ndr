// A common prepared-statement API for D1 and local SQLite.
export function storage(DB) {
  const stmt = (sql, args) =>
    args.length ? DB.prepare(sql).bind(...args) : DB.prepare(sql)
  const run = (sql, ...args) => stmt(sql, args).run()
  const all = async (sql, ...args) => (await stmt(sql, args).all()).results
  const first = (sql, ...args) => stmt(sql, args).first()
  const get = async (k) => (await first('SELECT v FROM config WHERE k=?', k))?.v
  const put = (k, v) =>
    run('INSERT OR REPLACE INTO config(k,v) VALUES(?,?)', k, String(v))
  const init = async (k, v) => {
    await run('INSERT OR IGNORE INTO config(k,v) VALUES(?,?)', k, String(v))
    return get(k)
  }
  const stopped = async (contact) =>
    !!contact &&
    !!(await first('SELECT at FROM stops WHERE contact=?', contact))
  const read = async (id, token) => {
    const r = token
      ? await first('SELECT body FROM cases WHERE token=?', token)
      : await first('SELECT body FROM cases WHERE id=?', id)
    if (!r) return null
    const c = JSON.parse(r.body)
    if (c.state !== 'stopped' && (await stopped(c.contact))) {
      c.state = 'stopped'
      c.action = 'opt_out'
      c.job = null
      c.due = 0
    }
    return c
  }
  function insert(c) {
    return stmt(
      'INSERT OR IGNORE INTO cases(id,awb,contact,token,rev,due,wake,source,body) VALUES(?,?,?,?,?,?,?,?,?)',
      [
        c.id,
        c.awb,
        c.contact,
        c.token,
        c.version,
        c.due,
        c.job?.next || 0,
        c.source,
        JSON.stringify(c),
      ],
    )
  }
  async function add(cases) {
    if (cases.length) await DB.batch(cases.map(insert))
  }
  async function save(c) {
    const rev = c.version
    c.version++
    const out = await run(
      'UPDATE cases SET rev=?,due=?,wake=?,body=? WHERE id=? AND rev=? AND (?=1 OR NOT EXISTS (SELECT 1 FROM stops WHERE contact=cases.contact))',
      c.version,
      c.due,
      c.job?.next || 0,
      JSON.stringify(c),
      c.id,
      rev,
      +(c.state === 'stopped'),
    )
    if (!out.meta.changes)
      throw Error('Conversation changed. Refresh and try again.')
  }
  async function suppress(contact, now) {
    if (!contact) return
    await run(
      'INSERT OR IGNORE INTO stops(contact,at) VALUES(?,?)',
      contact,
      now,
    )
    await run('UPDATE cases SET due=0,wake=0 WHERE contact=?', contact)
  }
  return { first, run, all, put, init, get, read, add, save, stopped, suppress }
}
