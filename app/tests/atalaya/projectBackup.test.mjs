import test from 'node:test'
import assert from 'node:assert/strict'
import { buildProjectBackup, parseProjectBackup } from '../../src/atalaya/projectBackup.js'
import { createProject, normalizeProject } from '../../src/atalaya/model.js'
import { createAnnotation } from '../../src/atalaya/annotations.js'

test('ida y vuelta: se conservan jugadas, dibujos y sincronizacion; id nuevo', () => {
  const p = createProject('Partido')
  p.events.push({ id: 'e1', panelId: p.panels[0].id, buttonId: 'b', label: 'Gol', color: '#fff', time: 12.5, preRoll: 5, postRoll: 3 })
  p.annotations.push(createAnnotation({ type: 'arrow', points: [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.2 }], t0: 1, t1: 5 }))
  p.npaSync = { halves: { 1: { start: 33 } } }
  const restored = parseProjectBackup(JSON.stringify(buildProjectBackup(p)))
  assert.notEqual(restored.id, p.id)
  assert.equal(restored.events.length, 1)
  assert.equal(restored.events[0].time, 12.5)
  assert.equal(restored.annotations.length, 1)
  assert.equal(restored.npaSync.halves[1].start, 33)
})

test('rechaza archivos que no son una copia valida', () => {
  assert.throws(() => parseProjectBackup('{{'), /JSON válido/)
  assert.throws(() => parseProjectBackup(JSON.stringify({ formato: 'otro' })), /No es una copia/)
  assert.throws(() => parseProjectBackup(JSON.stringify({ formato: 'longonoia-proyecto', proyecto: { panels: [] } })), /incompleta/)
  assert.throws(() => parseProjectBackup(JSON.stringify({ formato: 'longonoia-proyecto', proyecto: { panels: [], events: [{ time: 'x' }] } })), /no válidos/)
})

test('normalizeProject: un proyecto antiguo (sin jugadores/dibujos/zona de porteria) se abre sin perder datos', () => {
  const old = {
    id: 'x', name: 'Antiguo',
    panels: [{ id: 'p', name: 'Ataque', buttons: [{ id: 'b', name: 'Gol', color: '#fff', hotkey: 'g', preRoll: 5, postRoll: 3, zoneEnabled: true, fields: [] }] }],
    events: [{ id: 'e', panelId: 'p', buttonId: 'b', label: 'Gol', color: '#fff', time: 7, preRoll: 5, postRoll: 3, zone: { x: 1, y: 2 } }],
  }
  const n = normalizeProject(old)
  assert.deepEqual(n.players, [])
  assert.deepEqual(n.annotations, [])
  assert.equal(n.panels[0].buttons[0].playerEnabled, false)
  assert.equal(n.events[0].time, 7)
  assert.deepEqual(n.events[0].zone, { x: 1, y: 2 })
  assert.equal(n.events[0].playerId, null)
})
