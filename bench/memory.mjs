// Compares a plain socket with the low-memory createBot defaults.
// Needs network but no account: it stops when WhatsApp sends the QR.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const RUNS = Number(process.env.RUNS ?? 3)
const mini = pathToFileURL(resolve('dist/index.mjs')).href

const plain = `
  import(${JSON.stringify(mini)}).then(async m => {
    const t = Date.now()
    const { useSQLiteAuthState } = m
    const { state, saveCreds } = await useSQLiteAuthState(process.argv[1])
    const sock = m.default({ auth: state, printQRInTerminal: false })
    sock.ev.on('creds.update', saveCreds)
    sock.ev.on('connection.update', u => {
      if (!u.qr) return
      console.log(JSON.stringify({ ms: Date.now() - t, rss: process.memoryUsage().rss }))
      process.exit(0)
    })
    setTimeout(() => { console.log(JSON.stringify({ error: 'timeout' })); process.exit(1) }, 90000)
  })
`

const easy = `
  import(${JSON.stringify(mini)}).then(async m => {
    const t = Date.now()
    const bot = await m.createBot({ auth: process.argv[1], printQRInTerminal: false })
    bot.on('connection.update', u => {
      if (!u.qr) return
      console.log(JSON.stringify({ ms: Date.now() - t, rss: process.memoryUsage().rss }))
      process.exit(0)
    })
    setTimeout(() => { console.log(JSON.stringify({ error: 'timeout' })); process.exit(1) }, 90000)
  })
`

const run = script => new Promise(done => {
  const dir = mkdtempSync(join(tmpdir(), 'mini-mem-'))
  const p = spawn(process.execPath, ['-e', script, join(dir, 'session.db')])
  let out = ''
  p.stdout.on('data', d => (out += d))
  p.on('close', () => {
    rmSync(dir, { recursive: true, force: true })
    try {
      done(JSON.parse(out.trim().split('\n').pop()))
    } catch {
      done({ error: 'no output' })
    }
  })
})

const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
const mb = b => (b / 1024 / 1024).toFixed(1) + ' MB'

for (const [name, script] of [['plain socket', plain], ['createBot (low memory)', easy]]) {
  const rows = []
  for (let i = 0; i < RUNS; i++) rows.push(await run(script))
  const bad = rows.find(r => r.error)
  if (bad) {
    console.log(name + ': not measured (' + bad.error + ')')
    continue
  }
  console.log(name + ': ' + Math.round(median(rows.map(r => r.ms))) + ' ms to QR, RSS ' + mb(median(rows.map(r => r.rss))))
}

console.log('runs: ' + RUNS + ', Node ' + process.version + ', ' + new Date().toISOString().slice(0, 10))
