import makeWASocket, {
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  DisconnectReason,
  delay
} from 'baileys'
import { useSingleFileAuthState } from './single-file-auth.js'
import { useSQLiteAuthState } from './sqlite-auth.js'

/** Logger that writes nothing and keeps no buffers. */
export const silentLogger = {
  level: 'silent',
  child: () => silentLogger,
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error() {},
  fatal() {}
}

/**
 * Cache for group metadata with a size limit and a TTL.
 * `fetchMetadata(jid)` must return the metadata.
 */
export function createGroupMetadataCache(fetchMetadata, { max = 50, ttl = 300_000 } = {}) {
  const cache = new Map()
  return {
    async get(jid) {
      const hit = cache.get(jid)
      if (hit && Date.now() - hit.at < ttl) return hit.meta
      cache.delete(jid)
      const meta = await fetchMetadata(jid)
      if (meta) {
        cache.set(jid, { meta, at: Date.now() })
        if (cache.size > max) cache.delete(cache.keys().next().value)
      }
      return meta
    },
    clear(jid) {
      if (jid) cache.delete(jid)
      else cache.clear()
    },
    get size() {
      return cache.size
    }
  }
}

/**
 * Create a ready socket with low-memory defaults, saved session and
 * automatic reconnect.
 *
 * @example
 * const bot = await createBot() // session.db in the current folder
 * bot.on('messages.upsert', ({ messages }) => console.log(messages.length))
 * await bot.sendMessage('15551234567@s.whatsapp.net', { text: 'hi' })
 */
export async function createBot(options = {}) {
  const {
    auth = 'session.db',
    singleFile = false,
    logger = silentLogger,
    reconnect = true,
    reconnectDelay = 3000,
    printQRInTerminal = true,
    onQR,
    pairingNumber,
    groupCacheSize = 50,
    groupCacheTtl = 300_000,
    history = false,
    version,
    ...socketOptions
  } = options

  const store = typeof auth === 'string'
    ? await (singleFile ? useSingleFileAuthState(auth) : useSQLiteAuthState(auth))
    : auth

  let waVersion = version
  if (!waVersion) {
    try {
      waVersion = (await fetchLatestBaileysVersion()).version
    } catch {
      waVersion = undefined // fall back to the version inside Baileys
    }
  }

  const handlers = []
  const groupCache = createGroupMetadataCache(
    jid => sock.groupMetadata(jid),
    { max: groupCacheSize, ttl: groupCacheTtl }
  )
  const keys = makeCacheableSignalKeyStore(store.state.keys, logger)

  let sock
  let closed = false
  let starting = false

  const start = async () => {
    if (closed || starting) return
    starting = true
    sock = makeWASocket({
      version: waVersion,
      logger,
      printQRInTerminal,
      auth: { creds: store.state.creds, keys },
      syncFullHistory: history,
      shouldSyncHistoryMessage: () => history,
      markOnlineOnConnect: false,
      cachedGroupMetadata: jid => groupCache.get(jid),
      getMessage: async () => undefined,
      ...socketOptions
    })

    sock.ev.on('creds.update', store.saveCreds)
    for (const [event, handler] of handlers) sock.ev.on(event, handler)
    sock.ev.on('connection.update', update => handleUpdate(update))

    starting = false

    if (pairingNumber && !store.state.creds.registered) {
      await delay(2000)
      const code = await sock.requestPairingCode(pairingNumber)
      if (onQR) onQR(code)
      else console.log('pairing code:', code)
    }
  }

  async function handleUpdate({ connection, lastDisconnect, qr }) {
    if (qr && onQR) onQR(qr)
    if (connection !== 'close') return
    const code = lastDisconnect?.error?.output?.statusCode
    if (!reconnect || closed || code === DisconnectReason.loggedOut) return
    await delay(reconnectDelay)
    if (!closed) await start()
  }

  await start()

  return {
    get sock() {
      return sock
    },
    auth: store,
    on(event, handler) {
      handlers.push([event, handler])
      sock.ev.on(event, handler)
      return this
    },
    sendMessage(...args) {
      return sock.sendMessage(...args)
    },
    groupMetadata: jid => groupCache.get(jid),
    refreshGroupMetadata(jid) {
      groupCache.clear(jid)
      return groupCache.get(jid)
    },
    async close() {
      closed = true
      try {
        await sock.end(undefined)
      } finally {
        store.close?.()
      }
    }
  }
}
