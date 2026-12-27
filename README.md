# @vihangayt_npm/baileys-mini

[![npm version](https://img.shields.io/npm/v/@vihangayt_npm/baileys-mini.svg)](https://www.npmjs.com/package/@vihangayt_npm/baileys-mini)
[![node](https://img.shields.io/node/v/@vihangayt_npm/baileys-mini.svg)](https://nodejs.org)
[![license](https://img.shields.io/npm/l/@vihangayt_npm/baileys-mini.svg)](./LICENSE)
[![docs](https://img.shields.io/badge/docs-baileys.vihangayt.com-128c7e.svg)](https://baileys.vihangayt.com)

The whole [Baileys](https://github.com/WhiskeySockets/Baileys) WhatsApp Web
library in one minified file, plus a one-call bot setup, SQLite and single-file
auth helpers, and low-memory defaults.
Install size is 7.07 MB against 29.86 MB, with no install dependencies and a
faster import.

**Docs: [baileys.vihangayt.com](https://baileys.vihangayt.com)** · Author:
[vihangayt.com](https://vihangayt.com) · Repository:
[vihangafr/baileys-mini](https://github.com/vihangafr/baileys-mini)

## Notice

- **Unofficial.** Not affiliated with WhatsApp, Meta or WhiskeySockets. This is
  a build of Baileys, not a new library.
- WhatsApp can ban your account for using an unofficial client. Use a number
  you can lose.
- Do not send spam. Follow the WhatsApp Terms of Service and your local laws.
- Keep session files private. They give full access to the account.

## Table of contents

1. [Installation and requirements](#installation-and-requirements)
2. [Quick start](#quick-start)
   - [Easy setup in one call](#easy-setup-in-one-call)
   - [Plain setup](#plain-setup)
3. [Full usage](#full-usage)
   - [Login, QR, pairing code, reconnect, logout](#login-qr-pairing-code-reconnect-logout)
   - [Receive messages and read replies](#receive-messages-and-read-replies)
   - [Send messages](#send-messages)
   - [Buttons, lists and carousel](#buttons-lists-and-carousel)
   - [Media, groups, presence, receipts, profile](#media-groups-presence-receipts-profile)
   - [Events, errors and low-memory settings](#events-errors-and-low-memory-settings)
4. [Auth state: SQLite, single file, multi file](#auth-state-sqlite-single-file-multi-file)
5. [How it was made mini](#how-it-was-made-mini)
6. [Original `baileys` vs `baileys-mini`](#original-baileys-vs-baileys-mini)
7. [Migrating from `baileys`](#migrating-from-baileys)
8. [Troubleshooting and FAQ](#troubleshooting-and-faq)
9. [Updating, contributing, credits and licenses](#updating-contributing-credits-and-licenses)

## Installation and requirements

```bash
npm install @vihangayt_npm/baileys-mini
```

Full documentation, with a page for every topic: **https://baileys.vihangayt.com**

- Node.js **22.13 or newer**. `node:sqlite`, used by the default auth state,
  exists from 22.13.
- ESM (`import`) and CommonJS (`require`) both work.
- Bundled Baileys version: **7.3.1**.
- **No install-time dependencies.** The optional peers of Baileys (`sharp`,
  `jimp`, `link-preview-js`, `audio-decode`, `better-sqlite3`) stay external.
  Install one only when you use the feature that needs it.

## Quick start

### Easy setup in one call

`createBot` gives you a working bot with one line. It sets the session store,
the silent logger, low-memory options, group metadata cache and automatic
reconnect for you.

```js
// bot.mjs
import { createBot } from '@vihangayt_npm/baileys-mini'

const bot = await createBot() // session.db in the current folder

bot.on('messages.upsert', async ({ messages }) => {
  for (const msg of messages) {
    const text = msg.message?.conversation ?? msg.message?.extendedTextMessage?.text
    if (text) await bot.sendMessage(msg.key.remoteJid, { text: `you said: ${text}` })
  }
})
```

Scan the QR code that the bot prints. The session is saved, so the next start
skips login.

Options (all optional):

```js
const bot = await createBot({
  auth: 'session.db',        // file path, or your own { state, saveCreds }
  singleFile: false,         // true = JSON file instead of SQLite
  pairingNumber: undefined,  // '15551234567' = login with a pairing code
  history: false,            // true = sync chat history (more RAM)
  groupCacheSize: 50,        // group metadata entries kept in RAM
  groupCacheTtl: 300_000,    // group metadata lifetime, in ms
  reconnect: true,           // start again after a network drop
  reconnectDelay: 3000,      // ms to wait before a new start
  printQRInTerminal: true,
  onQR: qr => console.log(qr), // get the raw QR string or the pairing code
  logger: silentLogger       // pass a pino logger to get logs
})
```

What `createBot` returns:

| Member | Use |
| --- | --- |
| `bot.sock` | The raw Baileys socket |
| `bot.on(event, handler)` | Listen to any socket event; the handler stays after a reconnect |
| `bot.sendMessage(jid, content, options)` | Send a message |
| `bot.auth` | `{ state, saveCreds, close }` of the store |
| `bot.groupMetadata(jid)` | Cached group metadata |
| `bot.refreshGroupMetadata(jid)` | Drop the cache entry and fetch again |
| `bot.close()` | Close the socket and the store |

`createBot` turns on these low-memory settings: silent logger, no history
sync, `markOnlineOnConnect: false`, cached Signal keys, cached group metadata
with a size limit and a TTL, and no message store (`getMessage` returns
`undefined`).

`silentLogger` and `createGroupMetadataCache(fetch, { max, ttl })` are also
exported if you build your own socket.

### Plain setup

Use this when you want every option yourself.

#### ESM

```js
// bot.mjs
import makeWASocket, {
  useSQLiteAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion
} from '@vihangayt_npm/baileys-mini'

const { state, saveCreds } = await useSQLiteAuthState('session.db')
const { version } = await fetchLatestBaileysVersion()

const sock = makeWASocket({ version, auth: state, printQRInTerminal: true })

sock.ev.on('creds.update', saveCreds)
sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
  if (qr) console.log('Scan the QR in WhatsApp > Linked devices')
  if (connection === 'close') {
    const code = lastDisconnect?.error?.output?.statusCode
    if (code !== DisconnectReason.loggedOut) process.exit(1) // restart to reconnect
  }
  if (connection === 'open') console.log('connected as', sock.user.id)
})

sock.ev.on('messages.upsert', async ({ messages, type }) => {
  if (type !== 'notify') return
  for (const msg of messages) {
    const text = msg.message?.conversation ?? msg.message?.extendedTextMessage?.text
    if (!text) continue
    await sock.sendMessage(msg.key.remoteJid, { text: `you said: ${text}` })
  }
})
```

```bash
node bot.mjs
```

#### CommonJS

```js
// bot.cjs
const load = require('@vihangayt_npm/baileys-mini')

async function main() {
  const { default: makeWASocket, useSQLiteAuthState } = await load()
  const { state, saveCreds } = await useSQLiteAuthState('session.db')
  const sock = makeWASocket({ auth: state, printQRInTerminal: true })
  sock.ev.on('creds.update', saveCreds)
}
main()
```

`require` returns a loader function, not the module, because the bundle is ESM.
Call it once and keep the result. It caches the module after the first call.

## Full usage

The examples below assume `sock` comes from Quick start. Examples that need a
logged-in account were **not** run against a real number while writing this
README; they are marked **(needs account)**. Message building and reply reading
were run offline and are part of `npm test`.

### Login, QR, pairing code, reconnect, logout

**Pairing code** (needs account). Use it when your terminal cannot show a QR:

```js
import makeWASocket, { useSQLiteAuthState, delay } from '@vihangayt_npm/baileys-mini'

const { state, saveCreds } = await useSQLiteAuthState('session.db')
const sock = makeWASocket({ auth: state, printQRInTerminal: false })
sock.ev.on('creds.update', saveCreds)

if (!state.creds.registered) {
  await delay(2000) // let the socket connect first
  const code = await sock.requestPairingCode('15551234567') // country code, no +
  console.log('pairing code:', code) // Linked devices > Link with phone number
}
```

**Reconnect.** Start a new socket with the same auth state. For long-running
bots, restart the process: it clears memory and cached state.

```js
import { DisconnectReason } from '@vihangayt_npm/baileys-mini'

sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
  if (connection !== 'close') return
  const code = lastDisconnect?.error?.output?.statusCode
  if (code === DisconnectReason.loggedOut) {
    console.error('logged out, delete the session and pair again')
    process.exit(1)
  }
  // 428 connectionClosed, 408 connectionLost, 515 restartRequired: start again
  process.exit(1) // a process manager such as systemd restarts the bot
})
```

**Logout** (needs account):

```js
await sock.logout()
// then delete session.db, session.db-wal and session.db-shm
```

### Receive messages and read replies

`getInteractiveResponse` turns a button, list or native flow reply into one
simple object. It returns `undefined` for other messages.

```js
import {
  getInteractiveResponse,
  getContentType,
  normalizeMessageContent
} from '@vihangayt_npm/baileys-mini'

sock.ev.on('messages.upsert', ({ messages, type }) => {
  if (type !== 'notify') return
  for (const msg of messages) {
    if (msg.key.fromMe) return

    // button, list, template or native flow reply
    const reply = getInteractiveResponse(msg)
    if (reply) {
      switch (reply.type) {
        case 'template': // quick reply of replyButtons, interactive or a carousel card
          console.log('button id:', reply.id, 'text:', reply.text)
          break
        case 'buttons': // reply to an old buttonsMessage
          console.log('button id:', reply.id, 'text:', reply.text)
          break
        case 'list': // list row
          console.log('row id:', reply.id, 'title:', reply.title)
          break
        case 'native_flow': // raw native flow response
          console.log('flow:', reply.name, 'params:', reply.params)
          break
      }
      continue
    }

    // plain text
    const content = normalizeMessageContent(msg.message)
    const kind = getContentType(content)
    if (kind === 'conversation') console.log('text:', content.conversation)
    if (kind === 'extendedTextMessage') console.log('text:', content.extendedTextMessage.text)
  }
})
```

### Send messages

All of these need an account.

```js
const jid = '15551234567@s.whatsapp.net' // personal
// const jid = '120363000000000000@g.us'  // group
// const jid = '120363000000000000@newsletter' // channel

// text
await sock.sendMessage(jid, { text: 'hello' })

// reply to a message
await sock.sendMessage(jid, { text: 'answer' }, { quoted: msg })

// mention
await sock.sendMessage(jid, {
  text: 'hi @15551234567',
  mentions: ['15551234567@s.whatsapp.net']
})

// image, video, audio, document, sticker
await sock.sendMessage(jid, { image: { url: './photo.jpg' }, caption: 'photo' })
await sock.sendMessage(jid, { video: { url: './clip.mp4' }, caption: 'clip', gifPlayback: true })
await sock.sendMessage(jid, { audio: { url: './voice.ogg' }, mimetype: 'audio/ogg; codecs=opus', ptt: true })
await sock.sendMessage(jid, { document: { url: './file.pdf' }, mimetype: 'application/pdf', fileName: 'file.pdf' })
await sock.sendMessage(jid, { sticker: { url: './sticker.webp' } })

// location
await sock.sendMessage(jid, {
  location: { degreesLatitude: 24.121231, degreesLongitude: 55.1121221, name: 'office' }
})

// contact card
await sock.sendMessage(jid, {
  contacts: {
    displayName: 'Alice',
    contacts: [{ vcard: 'BEGIN:VCARD\nVERSION:3.0\nFN:Alice\nTEL;type=CELL:+15551234567\nEND:VCARD' }]
  }
})

// poll
await sock.sendMessage(jid, {
  poll: { name: 'Lunch?', values: ['Pizza', 'Sushi'], selectableCount: 1 }
})

// reaction
await sock.sendMessage(jid, { react: { text: '👍', key: msg.key } })

// edit a message you sent, then delete it
const sent = await sock.sendMessage(jid, { text: 'old text' })
await sock.sendMessage(jid, { text: 'new text', edit: sent.key })
await sock.sendMessage(jid, { delete: sent.key })
```

### Buttons, lists and carousel

Baileys 7.3.1 builds these message types for you. These examples were run
offline: the built message structure was checked, but nothing was sent to
WhatsApp. Sending needs an account.

**Reply buttons** - the form the library documents as "the form every client
renders":

```js
await sock.sendMessage(jid, {
  replyButtons: {
    body: 'Continue?',
    footer: 'footer text',
    buttons: [
      { id: 'yes', text: 'Yes' },
      { id: 'no', text: 'No' }
    ]
  }
})
```

The reply arrives as `templateButtonReplyMessage`, and
`getInteractiveResponse` reads it as `type: 'template'` with the same `id`.

**Interactive buttons** - up to 10 quick replies, or up to 3 call-to-action
buttons. Do not mix the two in one message: the library notes that WhatsApp Web
then refuses it.

```js
await sock.sendMessage(jid, {
  interactive: {
    body: 'Pick a size',
    footer: 'Shop',
    nativeFlow: {
      buttons: [
        { type: 'quick_reply', id: 'size_s', text: 'Small' },
        { type: 'quick_reply', id: 'size_l', text: 'Large' }
      ]
    }
  }
})
```

```js
// call-to-action buttons
await sock.sendMessage(jid, {
  interactive: {
    body: 'Links',
    nativeFlow: {
      buttons: [
        { type: 'cta_url', text: 'Open site', url: 'https://example.com' },
        { type: 'cta_call', text: 'Call us', phoneNumber: '+15551234567' },
        { type: 'cta_copy', text: 'Copy code', code: 'ABC123' }
      ]
    }
  }
})
```

For a limited-time offer card, add `limitedTimeOffer` to `nativeFlow`:

```js
await sock.sendMessage(jid, {
  interactive: {
    body: 'Offer',
    nativeFlow: {
      buttons: [{ type: 'cta_copy', text: 'Copy code', code: 'SAVE20' }],
      limitedTimeOffer: { text: '20% off', copyCode: 'SAVE20', expirationTime: Date.now() + 86_400_000 }
    }
  }
})
```

**List** - the library documents it as shown by every client:

```js
await sock.sendMessage(jid, {
  list: {
    title: 'Menu',
    body: 'Pick a section',
    buttonText: 'Open',
    footer: 'footer text',
    sections: [
      { title: 'Drinks', rows: [{ id: 'water', title: 'Water', description: 'cold' }] },
      { title: 'Food', rows: [{ id: 'bread', title: 'Bread' }] }
    ]
  }
})
```

The reply is a `listResponseMessage`; `getInteractiveResponse` reads it as
`type: 'list'`.

**Carousel** - every card header must carry an image or a video:

```js
await sock.sendMessage(jid, {
  interactive: {
    body: 'Look at these',
    carousel: {
      cards: [
        {
          header: { image: { url: './card1.jpg' } },
          body: 'Card 1',
          footer: 'footer',
          buttons: [{ type: 'quick_reply', id: 'c1', text: 'Pick' }]
        },
        {
          header: { image: { url: './card2.jpg' } },
          body: 'Card 2',
          buttons: [{ type: 'quick_reply', id: 'c2', text: 'Pick' }]
        }
      ]
    }
  }
})
```

**Template buttons** - `template` is kept for business use. The library warns
that WhatsApp shows templates only from the Business API and that recipients
usually see nothing. Use `interactive` or `replyButtons` for new code.

What renders where, based on the notes in the Baileys 7.3.1 type definitions
(this is the library's information, not a test we ran):

| Message type | Where it is documented to render | Notes |
| --- | --- | --- |
| `replyButtons` | every client | Sent as an `interactiveMessage` with native flow quick replies |
| `interactive` quick replies | every client | At most 10 buttons |
| `interactive` `cta_*` buttons | most clients | At most 3 buttons. Do not mix with quick replies |
| `cta_copy` offer card | Android, Business Android, iPhone, Mac | WhatsApp Web does not render offer cards |
| `cta_url` / `cta_call` | most clients | Plain URL and call buttons |
| `list` | every client | Replies arrive as `listResponseMessage` |
| `carousel` | mobile clients | The header of every card must have an image or video |
| `template` | Business API senders only | Recipients usually see nothing |
| `single_select` native flow button | Android only | Not shown on iPhone or WhatsApp Web |
| `send_location` native flow button | nobody in practice | Not shown on iPhone, Android or Web. Use `requestLocation` |

Always test on your target phone. WhatsApp changes rendering without notice.

### Media, groups, presence, receipts, profile

**Download media** (needs account):

```js
import { downloadMediaMessage, getContentType } from '@vihangayt_npm/baileys-mini'
import { writeFile } from 'node:fs/promises'

sock.ev.on('messages.upsert', async ({ messages }) => {
  for (const msg of messages) {
    const kind = getContentType(msg.message ?? {})
    if (kind !== 'imageMessage' && kind !== 'videoMessage') continue

    // download only when the command needs the bytes
    const buffer = await downloadMediaMessage(msg, 'buffer', {})
    await writeFile(`${msg.key.id}.bin`, buffer)
  }
})
```

For large files, stream instead of buffering:
`const stream = await downloadMediaMessage(msg, 'stream', {})`. Close the stream
when you are done.

**Groups:**

```js
import { isJidGroup } from '@vihangayt_npm/baileys-mini'

const metadata = await sock.groupMetadata(jid)          // subject, participants, ...
const code = await sock.groupInviteCode(jid)            // invite link code
await sock.groupCreate('My group', ['15551234567@s.whatsapp.net'])
await sock.groupParticipantsUpdate(jid, ['15551234567@s.whatsapp.net'], 'add')     // 'remove'
await sock.groupParticipantsUpdate(jid, ['15551234567@s.whatsapp.net'], 'promote') // 'demote'
await sock.groupUpdateSubject(jid, 'New name')
await sock.groupUpdateDescription(jid, 'New description')
await sock.groupLeave(jid)
```

**Presence and receipts:**

```js
await sock.sendPresenceUpdate('available', jid) // also 'unavailable', 'composing', 'paused'
await sock.readMessages([msg.key])               // blue ticks
await sock.sendReceipt(jid, undefined, [msg.key.id], 'read')
```

**Profile:**

```js
const url = await sock.profilePictureUrl(jid, 'image')
await sock.updateProfileStatus('Busy')
await sock.updateProfilePicture(sock.user.id, { url: './me.jpg' })
```

### Events, errors and low-memory settings

`sock.ev` is an event emitter plus a small buffered pipeline. Common events:

```js
sock.ev.on('messages.upsert', handler)         // new messages
sock.ev.on('messages.update', handler)         // edits, deletes, receipts
sock.ev.on('messages.reaction', handler)
sock.ev.on('message-receipt.update', handler)
sock.ev.on('presence.update', handler)
sock.ev.on('contacts.upsert', handler)
sock.ev.on('groups.upsert', handler)
sock.ev.on('groups.update', handler)           // refresh the group cache here
sock.ev.on('group-participants.update', handler)
sock.ev.on('call', handler)
sock.ev.on('creds.update', saveCreds)          // keep this one always
sock.ev.on('connection.update', handler)
```

Error handling:

```js
sock.ev.on('connection.update', ({ lastDisconnect }) => {
  const status = lastDisconnect?.error?.output?.statusCode
  if (status === 401) process.exit(1) // logged out
  if (status === 440) process.exit(1) // another session replaced this one
})

process.on('unhandledRejection', err => console.error('unhandled rejection', err))
```

A handler must not throw into the emitter. Wrap the work in `try`/`catch` and
keep slow work away from the handler.

**Low-memory socket** (every option below exists in the Baileys 7.3.1 type
definitions):

```js
import makeWASocket, {
  makeCacheableSignalKeyStore,
  fetchLatestBaileysVersion,
  useSQLiteAuthState
} from '@vihangayt_npm/baileys-mini'

const silent = {
  level: 'silent', child: () => silent,
  trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {}
}

const { version } = await fetchLatestBaileysVersion()
const { state, saveCreds } = await useSQLiteAuthState('session.db')

const groupCache = new Map()
const cacheGroup = async jid => {
  const hit = groupCache.get(jid)
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.meta
  const meta = await sock.groupMetadata(jid)
  groupCache.set(jid, { meta, at: Date.now() })
  if (groupCache.size > 50) groupCache.delete(groupCache.keys().next().value) // size limit
  return meta
}

const sock = makeWASocket({
  version,
  auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, silent) },
  logger: silent,
  syncFullHistory: false,
  shouldSyncHistoryMessage: () => false,
  markOnlineOnConnect: false,
  cachedGroupMetadata: cacheGroup,
  getMessage: async () => undefined // no message store in RAM
})

sock.ev.on('creds.update', saveCreds)
sock.ev.on('groups.update', updates => {
  for (const { id } of updates) groupCache.delete(id) // refresh on group events
})
```

| Setting | Effect |
| --- | --- |
| `logger: silent` | No log output and no log buffers |
| `syncFullHistory: false` | Do not sync the full history |
| `shouldSyncHistoryMessage: () => false` | Skip history messages. Test decryption and LID mapping again with this |
| `markOnlineOnConnect: false` | The phone keeps getting notifications; the bot stays offline |
| `cachedGroupMetadata` | Group metadata is fetched once per TTL, not per message |
| `makeCacheableSignalKeyStore` | Signal keys are cached in memory |
| `getMessage: async () => undefined` | No message store. Retries of old messages then fail |

**Concurrency and speed rules** used above:

- Cache group metadata and refresh it on group events.
- Handle different chats concurrently, keep order inside one chat, and limit
  how many handlers run at once:

```js
const chains = new Map()
const max = 8
let running = 0

function enqueue(jid, job) {
  const prev = chains.get(jid) ?? Promise.resolve()
  const next = prev.then(async () => {
    while (running >= max) await new Promise(r => setTimeout(r, 20))
    running++
    try { return await job() } finally { running-- }
  })
  chains.set(jid, next.catch(() => {}))
  return next
}

sock.ev.on('messages.upsert', ({ messages }) => {
  for (const msg of messages) {
    enqueue(msg.key.remoteJid, () => handle(msg)).catch(e => console.error(e))
  }
})
```

- No synchronous file reads and no CPU-heavy work in a handler.
- Stream media, and download media only when a command needs it.
- Measure receive-to-send time with your own traffic. In small bots most of the
  time goes to network round trips.

## Auth state: SQLite, single file, multi file

Baileys ships `useMultiFileAuthState` (one file per key). This package adds two
more.

### `useSQLiteAuthState(file)` - default choice

```js
import { useSQLiteAuthState } from '@vihangayt_npm/baileys-mini'

const { state, saveCreds, close } = await useSQLiteAuthState('session.db')
sock.ev.on('creds.update', saveCreds)
// at shutdown
close()
```

- One SQLite file, WAL mode, one transaction per key change.
- Needs Node.js 22.13 or newer, because it uses `node:sqlite`. Some Node
  versions print an `ExperimentalWarning` for that module. It is only a warning.
- Writes `session.db`, `session.db-wal` and `session.db-shm`. Ignore all three.
- To copy a session, stop the bot first, then copy the files.
- Use it for production, for many bots and for large sessions.

### `useSingleFileAuthState(file)` - one small bot

```js
import { useSingleFileAuthState } from '@vihangayt_npm/baileys-mini'

const { state, saveCreds } = await useSingleFileAuthState('auth.json')
sock.ev.on('creds.update', saveCreds)
```

- JSON only, easy to read and to back up.
- The whole file is rewritten on every key change, and every key stays in RAM.
  For large sessions or many bots, use SQLite.
- A damaged file throws. It is never overwritten silently.
- One process per session file.

`.gitignore` for any store:

```
session.db
session.db-wal
session.db-shm
auth.json
auth.json.tmp
```

## How it was made mini

Steps:

1. `esbuild` bundles the official `baileys` package into one ESM file,
   `dist/index.mjs`. The library source is not edited.
2. Tree shaking drops exports that nothing uses.
3. `minify: true` shortens names and removes whitespace. `keepNames: true`
   keeps function and class names, so logs and errors stay readable.
4. `legalComments: 'linked'` moves license comments into
   `dist/index.mjs.LEGAL.txt`.
5. `baileys-core` loads a Rust/WebAssembly core from `./wasm`. The build copies
   `simd.wasm` and `nosimd.wasm` into `dist/wasm/`, because the bundle resolves
   them from `import.meta.url`.

`build.js`:

```js
await build({
  entryPoints: ['src/entry.js'],
  outfile: 'dist/index.mjs',
  bundle: true, platform: 'node', format: 'esm', target: 'node22',
  minify: true, keepNames: true, treeShaking: true,
  legalComments: 'linked', metafile: true,
  external: ['sharp', 'jimp', 'link-preview-js', 'audio-decode', 'better-sqlite3'],
  banner: { js: "import{createRequire as __cr}from'module';const require=__cr(import.meta.url);" }
})
```

`src/entry.js` re-exports every name of `baileys`, then adds
`useSingleFileAuthState` and `useSQLiteAuthState`. `index.cjs` loads the ESM
file with `import()` for CommonJS users.

**External:** `sharp`, `jimp`, `link-preview-js`, `audio-decode`,
`better-sqlite3` - the optional peer dependencies of Baileys. They stay outside
the bundle, so you install only what you use.

**Not changed:** protobuf, Signal protocol code, crypto, the WebSocket client,
reconnect logic, the public API. Every export of the original package exists
under the same name. The only additions are the two auth helpers.

**Rebuild:**

```bash
npm install
npm run build   # writes dist/
npm test
npm run bench
npm run bench:memory
```

## Original `baileys` vs `baileys-mini`

Measured on 2026-12-27 with `npm run bench`:

- Machine: Linux x64 container, Node.js v24.22.1
- Method: `npm run bench`; median of 5 runs, each in a new process
- Installed size: a fresh `npm i baileys@7.3.1 --omit=dev` in an empty folder,
  measured with the script's recursive file walk

| Property | `baileys@7.3.1` | `baileys-mini@0.2.0` |
| --- | --- | --- |
| Installed size, production deps only | 29.86 MB | 7.07 MB |
| Files installed | 1426 | 4, plus `index.cjs` |
| Runtime dependencies | 51 packages | 0 |
| Import time, median of 5 | 552.6 ms | 363.7 ms |
| Import time, range | 548.5 - 678.5 ms | 336.1 - 387.7 ms |
| RSS after import | 181.2 MB | 189.0 MB |
| RSS after the socket starts connecting | 193.7 MB | 198.8 MB |
| Features | full | full, same code |
| TypeScript types | included (`.d.ts` tree) | **not included** |
| Debugging | source files with names | one 4.8 MB file; stack traces point into the bundle |
| Update timing | as soon as WhiskeySockets publishes | after a rebuild and a new release |

Read the table honestly:

- **Import is faster here:** 364 ms against 553 ms, about 1.5 times faster.
- **Memory at import is higher**, not lower: about 8 MB more after import and
  about 5 MB more after the socket starts connecting.
- **No types.** Add `baileys` as a dev dependency if you want its type
  definitions in your editor.
- "Connecting" means the socket reached the WhatsApp servers and started to
  connect. No account was logged in, so no chat traffic was measured.

A minified build does not make WhatsApp faster. Delivery time depends on the
network and on WhatsApp.

### Low-memory check: socket start

Measured with `npm run bench:memory`: a plain socket with default options,
against `createBot()` defaults. No account; both runs stop at the QR code.
Median of 3 runs, 2026-12-27, Node v24.22.1:

| Setup | Time to QR | RSS at QR |
| --- | --- | --- |
| Plain socket, default options | 752 ms | 201.3 MB |
| `createBot()` low-memory defaults | 502 ms | 202.6 MB |

`createBot()` reached the QR code about 250 ms sooner. RSS at that moment is
the same within noise, about 1 MB more.

The RAM saving of these settings shows up during use, not at start: no history
sync, no message store, a group metadata cache with a size limit, cached Signal
keys and a silent logger. We could not measure that part without a logged-in
account. Measure it with your own traffic before you trust a number.

## Migrating from `baileys`

Change the import:

```diff
-import makeWASocket, { useMultiFileAuthState, DisconnectReason } from 'baileys'
+import makeWASocket, { useSQLiteAuthState, DisconnectReason } from '@vihangayt_npm/baileys-mini'
```

CommonJS:

```diff
-const { default: makeWASocket } = require('baileys')
+const load = require('@vihangayt_npm/baileys-mini')
+const { default: makeWASocket } = await load()
```

Differences:

- `require()` returns a function that resolves to the module.
- `useSQLiteAuthState` is available if you want one SQLite file instead of many
  files.
- No bundled TypeScript types. Add `baileys` to `devDependencies` for types.
- Everything else keeps the same names and signatures. `useMultiFileAuthState`
  is still exported and still works.

## Troubleshooting and FAQ

**`Cannot find package '@vihangayt_npm/baileys-mini'`** - Install it in the
folder where the script runs.

**`require()` returns a function, not the module** - By design. Use
`const baileys = await require('@vihangayt_npm/baileys-mini')()`.

**`ERR_UNKNOWN_BUILTIN_MODULE` or `node:sqlite` not found** - Node.js is too
old. Install 22.13 or newer.

**`ExperimentalWarning: SQLite is an experimental feature`** - A warning only.
Hide it with `node --no-warnings bot.mjs` if it is noisy.

**The QR does not show in the terminal** - Many terminals do not render it.
Use pairing code login, or print the raw QR string yourself with a QR library.

**`Connection Failure` or `Connection Closed (428)`** - Normal. Start the socket
again. Never run two sockets with the same session.

**Logged out (401)** - The session is dead. Delete `session.db*` or `auth.json*`
and pair again.

**`Bad MAC` errors** - The session is damaged, or two processes used it. Pair
again with a fresh session.

**Buttons or lists do not show** - Rendering depends on the WhatsApp client.
See the table in [Buttons, lists and carousel](#buttons-lists-and-carousel).
Send `replyButtons` or `list` first; they are the forms Baileys documents as
widely supported.

**`Cannot find module 'sharp'` (or `jimp`, `link-preview-js`,
`audio-decode`)** - These are optional peers and are not bundled. Install the
one your feature needs: `npm i sharp`.

**The package is 4.8 MB plus 2.6 MB of wasm. Why "mini"?** - The name is about
one file and zero install dependencies. The wasm files are the Signal core and
cannot be removed.

**Can I run it in a browser, Bun or Deno?** - No. Node.js only, because of
`node:sqlite`, `node:crypto` and the wasm loader.

**Will my number get banned?** - It can. WhatsApp does not allow unofficial
clients. The risk is the same as with `baileys`, because it is the same code.

**Does the old Baileys 6 API work?** - No. This is Baileys 7. Update the login
options, the auth helpers and the interactive message code.

## Updating, contributing, credits and licenses

**Updating Baileys:**

```bash
npm i -D --save-exact baileys@latest
npm run build && npm test && npm run bench
```

Then update the numbers in this README, bump the version and publish.

**Contributing:** pull requests are welcome for the build script, the auth
helpers, the tests and the README. Do not edit bundled code. Change
`src/entry.js`, `src/*.js` helpers or `build.js` instead.

**Docs site:** the site in `docs-site/` is published at
https://baileys.vihangayt.com. Its source is in `docs-src/`; rebuild it with
`node tools/build-docs.mjs`.

**Credits:**

- [Baileys](https://github.com/WhiskeySockets/Baileys) by WhiskeySockets and
  contributors, MIT. This package is a build of their library.
- [libsignal](https://github.com/WhiskeySockets/libsignal-node) and
  [baileys-core](https://www.npmjs.com/package/baileys-core), MIT.
- Every bundled package is listed in
  [THIRD-PARTY-LICENSES.txt](./THIRD-PARTY-LICENSES.txt).

**License:** MIT for this wrapper, see [LICENSE](./LICENSE). Bundled code keeps
its own license. No bundled package uses a copyleft license.

Made by [vihangayt](https://vihangayt.com) · Docs:
[baileys.vihangayt.com](https://baileys.vihangayt.com)
