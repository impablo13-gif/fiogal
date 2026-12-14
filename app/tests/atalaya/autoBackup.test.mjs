import test from 'node:test'
import assert from 'node:assert/strict'
import { backupFileName, createAutoBackup, snapshotsToPrune } from '../../src/atalaya/autoBackup.js'

function rig({ ready = true } = {}) {
  const r = { t: 0, snaps: [], folder: [], timers: [], ready, failFolder: false }
  r.ab = createAutoBackup({
    now: () => r.t,
    saveSnapshot: async (p) => { r.snaps.push({ ...p }) },
    writeFolder: async (p) => { if (r.failFolder) throw new Error('sin permiso'); r.folder.push({ ...p }) },
    folderReady: () => r.ready,
    setTimer: (fn, ms) => { const h = { fn, ms }; r.timers.push(h); return h },
    clearTimer: (h) => { r.timers = r.timers.filter((x) => x !== h) },
  })
  return r
}
const tick = () => new Promise((res) => setImmediate(res))

test('la primera modificacion crea una version y las siguientes esperan al intervalo', async () => {
  const r = rig()
  r.ab.note({ id: 'a', n: 1 })
  r.ab.note({ id: 'a', n: 2 })
  await tick()
  assert.equal(r.snaps.length, 1)
  r.t = 5 * 60e3
  r.ab.note({ id: 'a', n: 3 })
  await tick()
  assert.equal(r.snaps.length, 1)
  r.t = 11 * 60e3
  r.ab.note({ id: 'a', n: 4 })
  await tick()
  assert.equal(r.snaps.length, 2)
  assert.equal(r.snaps[1].n, 4)
})

test('a la carpeta se escribe la ultima version, una vez por intervalo', async () => {
  const r = rig()
  r.ab.note({ id: 'a', n: 1 })
  r.ab.note({ id: 'a', n: 2 })
  assert.equal(r.timers.length, 1) // un solo temporizador
  await r.timers[0].fn()
  assert.deepEqual(r.folder.map((p) => p.n), [2])
  assert.ok(r.ab.status().lastFolderAt !== null)
})

test('sin carpeta disponible no programa escrituras; al estar lista, si', async () => {
  const r = rig({ ready: false })
  r.ab.note({ id: 'a', n: 1 })
  assert.equal(r.timers.length, 0)
  r.ready = true
  r.ab.folderChanged()
  assert.equal(r.timers.length, 1)
})

test('un fallo de la carpeta se anota y no se pierde el estado pendiente', async () => {
  const r = rig()
  r.failFolder = true
  r.ab.note({ id: 'a', n: 1 })
  await r.timers[0].fn()
  assert.equal(r.ab.status().folderError, 'sin permiso')
  r.failFolder = false
  const ok = await r.ab.flushFolder()
  assert.equal(ok, true)
  assert.equal(r.ab.status().folderError, null)
  assert.equal(r.folder.length, 1)
})

test('snapshotsToPrune conserva las N mas recientes de cada analisis', () => {
  const all = [1, 2, 3, 4].map((i) => ({ projectId: 'a', savedAt: i })).concat([{ projectId: 'b', savedAt: 1 }])
  const drop = snapshotsToPrune(all, 2)
  assert.deepEqual(drop.map((s) => s.savedAt).sort(), [1, 2])
  assert.ok(drop.every((s) => s.projectId === 'a'))
})

test('backupFileName es un nombre de archivo seguro y estable', () => {
  assert.equal(backupFileName({ name: 'Noia vs Ñandú: 2ª parte/!', id: 'abcdef123' }), 'Atalaya_Noia_vs_Nandu_2_parte_abcdef.json')
  assert.equal(backupFileName({ name: '', id: 'zz' }), 'Atalaya_analisis_zz.json')
})
