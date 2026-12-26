import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
export function localDb(file = ':memory:') {
  const sqlite = new DatabaseSync(file)
  sqlite.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;')
  sqlite.exec(readFileSync(new URL('schema.sql', import.meta.url), 'utf8'))
  return {
    prepare(sql) {
      const stm = sqlite.prepare(sql)
      let args = []
      return {
        bind(...a) {
          args = a
          return this
        },
        first: () => stm.get(...args),
        all: () => ({ results: stm.all(...args) }),
        run: () => ({ meta: stm.run(...args) }),
      }
    },
    batch(statements) {
      sqlite.exec('BEGIN')
      try {
        const r = statements.map((s) => s.run())
        sqlite.exec('COMMIT')
        return r
      } catch (e) {
        sqlite.exec('ROLLBACK')
        throw e
      }
    },
    close() {
      sqlite.close()
    },
  }
}
