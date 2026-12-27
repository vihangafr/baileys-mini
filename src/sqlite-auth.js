import { DatabaseSync } from 'node:sqlite'
import { BufferJSON, initAuthCreds, proto } from 'baileys'

export async function useSQLiteAuthState(file) {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000')
  db.exec('CREATE TABLE IF NOT EXISTS auth (k TEXT PRIMARY KEY, v TEXT NOT NULL)')
  const sel = db.prepare('SELECT v FROM auth WHERE k = ?')
  const put = db.prepare('INSERT INTO auth (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v')
  const del = db.prepare('DELETE FROM auth WHERE k = ?')
  const read = k => {
    const row = sel.get(k)
    return row ? JSON.parse(row.v, BufferJSON.reviver) : null
  }
  const write = (k, v) => put.run(k, JSON.stringify(v, BufferJSON.replacer))
  const creds = read('creds') ?? initAuthCreds()

  const keys = {
    async get(type, ids) {
      const out = {}
      for (const id of ids) {
        let value = read(`${type}:${id}`)
        if (value && type === 'app-state-sync-key') {
          value = proto.Message.AppStateSyncKeyData.fromObject(value)
        }
        if (value) out[id] = value
      }
      return out
    },
    async set(changes) {
      db.exec('BEGIN')
      try {
        for (const type in changes) {
          for (const id in changes[type]) {
            const value = changes[type][id]
            if (value) write(`${type}:${id}`, value)
            else del.run(`${type}:${id}`)
          }
        }
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    }
  }

  return { state: { creds, keys }, saveCreds: async () => { write('creds', creds) }, close: () => db.close() }
}
