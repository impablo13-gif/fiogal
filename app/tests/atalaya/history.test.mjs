import test from 'node:test'
import assert from 'node:assert/strict'
import { createHistory } from '../../src/atalaya/history.js'
import { clonesOf, restoreOpenPeriods } from '../../src/atalaya/tagging.js'
import { createButton, createPanel } from '../../src/atalaya/model.js'

test('deshacer y rehacer recorren las versiones en orden', () => {
  const h = createHistory()
  h.record(['a'])
  h.record(['a', 'b'])
  assert.deepEqual(h.undo(['a', 'b', 'c']), ['a', 'b'])
  assert.deepEqual(h.undo(['a', 'b']), ['a'])
  assert.equal(h.undo(['a']), null)
  assert.deepEqual(h.redo(['a']), ['a', 'b'])
  assert.equal(h.canRedo(), true)
})

test('un cambio nuevo despues de deshacer descarta el rehacer', () => {
  const h = createHistory()
  h.record([1])
  h.undo([1, 2])
  assert.equal(h.canRedo(), true)
  h.record([1])
  assert.equal(h.canRedo(), false)
})

test('el historial tiene limite', () => {
  const h = createHistory(3)
  for (let i = 0; i < 10; i++) h.record([i])
  let n = 0
  while (h.undo([]) ) n++
  assert.equal(n, 3)
})

test('clonesOf devuelve solo los clones de esa jugada', () => {
  const evs = [{ id: 'a' }, { id: 'b', cloneOf: 'a' }, { id: 'c', cloneOf: 'x' }]
  assert.deepEqual(clonesOf(evs, 'a').map((e) => e.id), ['b'])
  assert.deepEqual(clonesOf(evs, 'b'), [])
})

test('restoreOpenPeriods descarta botones borrados, que no son de periodo o con inicio invalido', () => {
  const panel = createPanel('P')
  const per = { ...createButton({ name: 'Posesión' }), type: 'period' }
  const fixed = createButton({ name: 'Tiro' })
  panel.buttons = [per, fixed]
  const raw = {
    [per.id]: { start: 12.5, panelId: 'viejo' },
    [fixed.id]: { start: 3 },
    borrado: { start: 1 },
  }
  assert.deepEqual(restoreOpenPeriods(raw, [panel]), { [per.id]: { start: 12.5, panelId: panel.id } })
  assert.deepEqual(restoreOpenPeriods({ [per.id]: { start: 'x' } }, [panel]), {})
  assert.deepEqual(restoreOpenPeriods(null, [panel]), {})
})
