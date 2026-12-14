import test from 'node:test'
import assert from 'node:assert/strict'
import { createProjectStore } from '../../src/atalaya/projectStore.js'

function fakeBackend(initial = [], { failPut = false } = {}) {
  const db = new Map(initial.map((p) => [p.id, p]))
  const calls = { put: 0 }
  return {
    db, calls,
    state: { failPut },
    async loadAll() { return [...db.values()] },
    async putMany(list) {
      calls.put++
      if (this.state.failPut) throw new Error('cuota llena')
      for (const p of list) db.set(p.id, p)
    },
    async remove(id) { db.delete(id) },
  }
}
const fakeLegacy = (list) => {
  const l = { list, cleared: false, read: () => (l.cleared ? [] : l.list), clear() { l.cleared = true } }
  return l
}
const noTimer = { setTimer: (fn) => { noTimer.fn = fn; return 1 }, clearTimer: () => {} }

test('migra los proyectos antiguos de localStorage y los borra solo tras comprobarlos', async () => {
  const backend = fakeBackend()
  const legacy = fakeLegacy([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }])
  const store = createProjectStore({ backend, legacy })
  const rep = await store.init()
  assert.equal(rep.migrated, 2)
  assert.equal(legacy.cleared, true)
  assert.deepEqual(store.list().map((p) => p.id).sort(), ['a', 'b'])
  assert.equal(backend.db.size, 2)
})

test('si la migracion falla, los datos antiguos se conservan y se siguen mostrando', async () => {
  const backend = fakeBackend([], { failPut: true })
  const legacy = fakeLegacy([{ id: 'a', name: 'A' }])
  const store = createProjectStore({ backend, legacy })
  const rep = await store.init()
  assert.equal(rep.kept, true)
  assert.equal(legacy.cleared, false)
  assert.deepEqual(store.list().map((p) => p.id), ['a'])
})

test('no pisa un proyecto que ya esta en el backend con el antiguo', async () => {
  const backend = fakeBackend([{ id: 'a', name: 'NUEVO' }])
  const legacy = fakeLegacy([{ id: 'a', name: 'viejo' }])
  const store = createProjectStore({ backend, legacy })
  await store.init()
  assert.equal(store.list().find((p) => p.id === 'a').name, 'NUEVO')
})

test('upsert actualiza la cache al instante y agrupa las escrituras', async () => {
  const backend = fakeBackend()
  const store = createProjectStore({ backend, ...noTimer })
  await store.init()
  const p1 = store.upsert({ id: 'a', n: 1 })
  store.upsert({ id: 'a', n: 2 })
  store.upsert({ id: 'a', n: 3 })
  assert.equal(store.list()[0].n, 3) // lectura inmediata
  assert.equal(backend.calls.put, 0) // aun no se ha escrito
  noTimer.fn()
  assert.equal(await p1, true)
  assert.equal(backend.calls.put, 1)
  assert.equal(backend.db.get('a').n, 3) // solo la ultima version
})

test('si falla la escritura avisa con false y reintenta en el siguiente guardado', async () => {
  const backend = fakeBackend([], { failPut: true })
  const store = createProjectStore({ backend, ...noTimer })
  await store.init()
  const p = store.upsert({ id: 'a', n: 1 })
  noTimer.fn()
  assert.equal(await p, false)
  backend.state.failPut = false
  const p2 = store.upsert({ id: 'b', n: 1 })
  noTimer.fn()
  assert.equal(await p2, true)
  assert.deepEqual([...backend.db.keys()].sort(), ['a', 'b']) // lo que fallo se reintento
})

test('remove borra de cache y backend, y cancela lo pendiente', async () => {
  const backend = fakeBackend([{ id: 'a' }, { id: 'b' }])
  const store = createProjectStore({ backend, ...noTimer })
  await store.init()
  store.upsert({ id: 'a', n: 9 })
  await store.remove('a')
  noTimer.fn?.()
  await store.flush()
  assert.deepEqual(store.list().map((p) => p.id), ['b'])
  assert.equal(backend.db.has('a'), false)
})
