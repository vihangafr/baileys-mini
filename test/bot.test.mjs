import test from 'node:test'
import assert from 'node:assert/strict'

const { createBot, createGroupMetadataCache, silentLogger } = await import('../dist/index.mjs')

test('createBot and helpers are exported', () => {
  assert.equal(typeof createBot, 'function')
  assert.equal(typeof createGroupMetadataCache, 'function')
  assert.equal(silentLogger.level, 'silent')
  assert.equal(silentLogger.child(), silentLogger)
  assert.doesNotThrow(() => {
    silentLogger.info('x')
    silentLogger.error('x')
    silentLogger.fatal('x')
  })
})

test('group metadata cache serves from memory inside the TTL', async () => {
  let calls = 0
  const cache = createGroupMetadataCache(async jid => {
    calls++
    return { id: jid, subject: 'group' }
  }, { ttl: 60_000 })

  assert.equal((await cache.get('a@g.us')).subject, 'group')
  assert.equal((await cache.get('a@g.us')).subject, 'group')
  assert.equal(calls, 1)
  assert.equal(cache.size, 1)

  await cache.clear('a@g.us')
  await cache.get('a@g.us')
  assert.equal(calls, 2)
})

test('group metadata cache refetches after the TTL', async () => {
  let calls = 0
  const cache = createGroupMetadataCache(async () => ({ n: ++calls }), { ttl: 1 })
  assert.equal((await cache.get('a@g.us')).n, 1)
  await new Promise(r => setTimeout(r, 5))
  assert.equal((await cache.get('a@g.us')).n, 2)
})

test('group metadata cache keeps the size limit', async () => {
  const cache = createGroupMetadataCache(async jid => ({ id: jid }), { max: 2 })
  await cache.get('1@g.us')
  await cache.get('2@g.us')
  await cache.get('3@g.us')
  assert.equal(cache.size, 2)
})

test('group metadata cache clears everything', async () => {
  const cache = createGroupMetadataCache(async jid => ({ id: jid }))
  await cache.get('1@g.us')
  await cache.get('2@g.us')
  cache.clear()
  assert.equal(cache.size, 0)
})

test('a failed group fetch does not fill the cache', async () => {
  let calls = 0
  const cache = createGroupMetadataCache(async () => {
    calls++
    if (calls === 1) throw new Error('network')
    return { ok: true }
  })
  await assert.rejects(() => cache.get('1@g.us'))
  assert.equal(cache.size, 0)
  assert.deepEqual(await cache.get('1@g.us'), { ok: true })
})
