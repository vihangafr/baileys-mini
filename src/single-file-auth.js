import { readFile, writeFile, rename } from 'node:fs/promises'
import { BufferJSON, initAuthCreds, proto } from 'baileys'

export async function useSingleFileAuthState(file) {
  let data
  try {
    data = JSON.parse(await readFile(file, 'utf8'), BufferJSON.reviver)
  } catch (e) {
    if (e.code !== 'ENOENT') throw e // never overwrite a damaged session
    data = { creds: initAuthCreds(), keys: {} }
  }

  let queue = Promise.resolve()
  const save = () => (queue = queue.catch(() => {}).then(async () => {
    await writeFile(file + '.tmp', JSON.stringify(data, BufferJSON.replacer), { mode: 0o600 })
    await rename(file + '.tmp', file)
  }))

  const keys = {
    async get(type, ids) {
      const out = {}
      for (const id of ids) {
        let value = data.keys[type]?.[id]
        if (value && type === 'app-state-sync-key') {
          value = proto.Message.AppStateSyncKeyData.fromObject(value)
        }
        if (value) out[id] = value
      }
      return out
    },
    async set(changes) {
      for (const type in changes) {
        data.keys[type] ??= {}
        for (const id in changes[type]) {
          const value = changes[type][id]
          if (value) data.keys[type][id] = value
          else delete data.keys[type][id]
        }
      }
      await save()
    }
  }

  return { state: { creds: data.creds, keys }, saveCreds: save }
}
