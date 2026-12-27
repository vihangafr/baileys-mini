import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

test('ESM import loads and exports makeWASocket', async () => {
  const mini = await import('../dist/index.mjs')
  assert.equal(typeof mini.makeWASocket, 'function')
  assert.equal(typeof mini.default, 'function')
  assert.equal(typeof mini.useMultiFileAuthState, 'function')
  assert.equal(typeof mini.useSingleFileAuthState, 'function')
  assert.equal(typeof mini.useSQLiteAuthState, 'function')
})

test('CommonJS require loads the same module', async () => {
  const load = require('../index.cjs')
  assert.equal(typeof load, 'function')
  const mini = await load()
  assert.equal(typeof mini.makeWASocket, 'function')
  const again = await load()
  assert.equal(mini, again, 'loader must cache the module')
})

test('export names match the original baileys package plus our two additions', async () => {
  const mini = await import('../dist/index.mjs')
  const orig = await import('baileys')
  const extra = new Set(['useSingleFileAuthState', 'useSQLiteAuthState', 'createBot', 'createGroupMetadataCache', 'silentLogger'])
  const miniNames = Object.keys(mini).sort()
  const origNames = Object.keys(orig).sort()
  const missing = origNames.filter(n => !miniNames.includes(n))
  const added = miniNames.filter(n => !origNames.includes(n))
  assert.deepEqual(missing, [], 'mini must export every original name')
  assert.deepEqual(added.sort(), [...extra].sort(), 'mini must add only the auth helpers')
  assert.equal(miniNames.length, origNames.length + extra.size)
})
