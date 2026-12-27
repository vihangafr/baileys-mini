import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const RUNS = 5
const mini = pathToFileURL(resolve('dist/index.mjs')).href
const root = process.cwd()
const log = (...a) => console.log(...a)

const child = (spec, extra = '') => `
  import('node:perf_hooks').then(async ({ performance }) => {
    const t = performance.now()
    const m = await import(${JSON.stringify(spec)})
    const ms = performance.now() - t
    ${extra}
    console.log(JSON.stringify({ ms, rss: process.memoryUsage().rss }))
  })
`

const run = (spec, extra) => new Promise(done => {
  const p = spawn(process.execPath, ['-e', child(spec, extra)], { cwd: root })
  let out = ''
  let err = ''
  p.stdout.on('data', d => (out += d))
  p.stderr.on('data', d => (err += d))
  p.on('close', () => {
    try {
      done(JSON.parse(out.trim().split('\n').pop()))
    } catch {
      done({ error: err.split('\n')[0] || 'failed' })
    }
  })
})

const median = nums => {
  const s = [...nums].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

const measure = async spec => {
  const rows = []
  for (let i = 0; i < RUNS; i++) rows.push(await run(spec))
  const bad = rows.find(r => r.error)
  if (bad) return { error: bad.error }
  return {
    ms: median(rows.map(r => r.ms)),
    rss: median(rows.map(r => r.rss)),
    min: Math.min(...rows.map(r => r.ms)),
    max: Math.max(...rows.map(r => r.ms))
  }
}

const dirSize = dir => {
  let bytes = 0
  let files = 0
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) {
      const sub = dirSize(p)
      bytes += sub.bytes
      files += sub.files
    } else {
      bytes += statSync(p).size
      files++
    }
  }
  return { bytes, files }
}

const dirDeps = dir => {
  const json = execFileSync('npm', ['ls', '--all', '--parseable'], { cwd: dir, encoding: 'utf8' })
  return json.trim().split('\n').filter(l => l && l !== dir).length
}

const mb = b => (b / 1024 / 1024).toFixed(2) + ' MB'
const one = n => n.toFixed(1)

// installed size for the original package, production dependencies only
const origDir = mkdtempSync(join(tmpdir(), 'baileys-orig-'))
execFileSync('npm', ['init', '-y'], { cwd: origDir, stdio: 'ignore' })
execFileSync('npm', ['i', '--omit=dev', '--save-exact', 'baileys@7.3.1'], { cwd: origDir, stdio: 'ignore' })

const origSize = dirSize(join(origDir, 'node_modules'))
const origDeps = dirDeps(origDir)
const miniSize = dirSize(join(root, 'dist'))

row('original baileys@7.3.1', origSize, origDeps)
row('baileys-mini', miniSize, 0)
rmSync(origDir, { recursive: true, force: true })

function row(name, size, deps) {
  log(`${name}: ${mb(size.bytes)} installed, ${size.files} files, ${deps} dependencies`)
}

const a = await measure('baileys')
const b = await measure(mini)
for (const [name, r] of [['original', a], ['mini', b]]) {
  if (r.error) log(`${name}: import failed (${r.error})`)
  else log(`${name}: import ${one(r.ms)} ms (min ${one(r.min)}, max ${one(r.max)}), RSS after import ${mb(r.rss)}`)
}

const connect = spec => new Promise(done => {
  const script = `
    import(${JSON.stringify(spec)}).then(async baileys => {
      const makeWASocket = baileys.default
      const { useMultiFileAuthState } = baileys
      const { state, saveCreds } = await useMultiFileAuthState(process.argv[1])
      const child = () => silent
      const silent = { level: 'silent', child, trace(){}, debug(){}, info(){}, warn(){}, error(){}, fatal(){} }
      const sock = makeWASocket({
        auth: state, logger: silent,
        syncFullHistory: false, markOnlineOnConnect: false, printQRInTerminal: false
      })
      sock.ev.on('creds.update', saveCreds)
      const finish = tag => {
        console.log(JSON.stringify({ tag, rss: process.memoryUsage().rss }))
        process.exit(0)
      }
      sock.ev.on('connection.update', u => { if (u.qr || u.connection === 'connecting') finish(u.qr ? 'qr' : 'connecting') })
      setTimeout(() => finish('timeout'), 60000)
    }).catch(e => { console.log(JSON.stringify({ error: String(e).split('\\n')[0] })); process.exit(1) })
  `
  const session = mkdtempSync(join(tmpdir(), 'baileys-session-'))
  const p = spawn(process.execPath, ['-e', script, session], { cwd: root })
  let out = ''
  p.stdout.on('data', d => (out += d))
  p.on('close', code => {
    rmSync(session, { recursive: true, force: true })
    try {
      const r = JSON.parse(out.trim().split('\n').pop())
      done(r.error ? { error: r.error } : r)
    } catch {
      done({ error: 'no output (exit ' + code + ')' })
    }
  })
})

const ca = await connect('baileys')
const cb = await connect(mini)
for (const [name, r] of [['original', ca], ['mini', cb]]) {
  if (r.error) log(`${name}: connect not measured (${r.error})`)
  else log(`${name}: connected (${r.tag}), RSS ${mb(r.rss)}`)
}

log(`machine: ${process.platform} ${process.arch}, Node ${process.version}, ${new Date().toISOString().slice(0, 10)}`)
