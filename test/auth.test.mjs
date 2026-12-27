import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const { useSingleFileAuthState, useSQLiteAuthState } = await import('../dist/index.mjs')

const dir = await mkdtemp(join(tmpdir(), 'baileys-mini-auth-'))
test.after(() => rm(dir, { recursive: true, force: true }))

const buf = n => Buffer.from([n, n + 1, n + 2])

test('single-file: save and reload keeps Buffers', async () => {
  const file = join(dir, 'single-1.json')
  const { state, saveCreds } = await useSingleFileAuthState(file)
  await state.keys.set({ 'pre-key': { '1': buf(10) } })
  await state.keys.set({ session: { 'user@s.whatsapp.net': { a: buf(20) } } })
  await saveCreds()

  const { state: reloaded } = await useSingleFileAuthState(file)
  const keys = await reloaded.keys.get('pre-key', ['1'])
  assert.ok(Buffer.isBuffer(keys['1']))
  assert.deepEqual(keys['1'], buf(10))
  const s = await reloaded.keys.get('session', ['user@s.whatsapp.net'])
  assert.ok(Buffer.isBuffer(s['user@s.whatsapp.net'].a), 'nested Buffers survive the reload')
  assert.ok(Buffer.isBuffer(reloaded.creds.noiseKey.private))
  assert.ok(Buffer.isBuffer(reloaded.creds.signedIdentityKey.private))

  const raw = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(raw.creds.noiseKey.private.type, 'Buffer')
  assert.equal(typeof raw.creds.noiseKey.private.data, 'string', 'Buffers are stored as base64')
})

test('single-file: missing ids come back as an empty object', async () => {
  const file = join(dir, 'single-1b.json')
  const { state } = await useSingleFileAuthState(file)
  assert.deepEqual(await state.keys.get('pre-key', ['nope']), {})
  assert.deepEqual(await state.keys.get('never-used', ['x']), {})
})

test('single-file: deleting a key works', async () => {
  const file = join(dir, 'single-2.json')
  const { state } = await useSingleFileAuthState(file)
  await state.keys.set({ 'pre-key': { a: buf(1), b: buf(3) } })
  await state.keys.set({ 'pre-key': { a: null } })
  const once = await state.keys.get('pre-key', ['a', 'b'])
  assert.deepEqual(Object.keys(once), ['b'])

  await state.keys.set({ 'pre-key': { b: null } })
  assert.deepEqual(await state.keys.get('pre-key', ['a', 'b']), {})
  const raw = JSON.parse(await readFile(file, 'utf8'))
  assert.deepEqual(raw.keys['pre-key'], {})
})

test('single-file: many parallel set calls leave valid JSON', async () => {
  const file = join(dir, 'single-3.json')
  const { state } = await useSingleFileAuthState(file)
  await Promise.all(Array.from({ length: 50 }, (_, i) =>
    state.keys.set({ 'pre-key': { [String(i)]: buf(i) } })))
  const parsed = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(Object.keys(parsed.keys['pre-key']).length, 50)

  const { state: reloaded } = await useSingleFileAuthState(file)
  const keys = await reloaded.keys.get('pre-key', Array.from({ length: 50 }, (_, i) => String(i)))
  assert.equal(Object.keys(keys).length, 50)
  assert.ok(Buffer.isBuffer(keys['7']))
})

test('single-file: a damaged file throws instead of being overwritten', async () => {
  const file = join(dir, 'single-4.json')
  await writeFile(file, '{ not json')
  await assert.rejects(() => useSingleFileAuthState(file), SyntaxError)
  assert.equal(await readFile(file, 'utf8'), '{ not json')
})

test('sqlite: save, reload and delete', async () => {
  const file = join(dir, 'auth-1.db')
  const a = await useSQLiteAuthState(file)
  await a.state.keys.set({ 'pre-key': { '1': buf(5) }, session: { x: buf(6) } })
  await a.saveCreds()
  a.close()

  const b = await useSQLiteAuthState(file)
  const keys = await b.state.keys.get('pre-key', ['1'])
  assert.ok(Buffer.isBuffer(keys['1']))
  assert.deepEqual(keys['1'], buf(5))
  const session = await b.state.keys.get('session', ['x'])
  assert.ok(Buffer.isBuffer(session.x))
  assert.ok(Buffer.isBuffer(b.state.creds.noiseKey.private))

  await b.state.keys.set({ 'pre-key': { '1': null } })
  assert.deepEqual(await b.state.keys.get('pre-key', ['1']), {})
  b.close()
})

test('sqlite: rollback leaves the database unchanged', async () => {
  const file = join(dir, 'auth-2.db')
  const db = await useSQLiteAuthState(file)
  await db.state.keys.set({ 'pre-key': { keep: buf(9) } })

  const circular = { a: 1 }
  circular.self = circular
  await assert.rejects(() => db.state.keys.set({ 'pre-key': { keep: null, bad: circular } }))

  const keys = await db.state.keys.get('pre-key', ['keep', 'bad'])
  assert.deepEqual(Object.keys(keys), ['keep'], 'rollback must keep the old value')
  assert.deepEqual(keys.keep, buf(9))

  await db.state.keys.set({ 'pre-key': { added: buf(2) } })
  assert.deepEqual(Object.keys(await db.state.keys.get('pre-key', ['keep', 'added'])), ['keep', 'added'])
  db.close()
})

test('sqlite: creds are persisted after saveCreds', async () => {
  const file = join(dir, 'auth-3.db')
  const a = await useSQLiteAuthState(file)
  a.state.creds.registered = true
  await a.saveCreds()
  a.close()
  const b = await useSQLiteAuthState(file)
  assert.equal(b.state.creds.registered, true)
  b.close()
})
