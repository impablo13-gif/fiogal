import test from 'node:test'
import assert from 'node:assert/strict'
import { adjacentEvent, buildLanes, eventFacts, clampZoom, fmtClock, packRows, resizeRange, tickPlan, ticksBetween, zoomScroll } from '../../src/atalaya/timelineModel.js'

const E = (id, buttonId, label, time, pre = 2, post = 2, o = {}) => ({ id, buttonId, label, color: '#fff', time, preRoll: pre, postRoll: post, ...o })
const panels = [
  { id: 'p1', buttons: [{ id: 'bt', name: 'Tiro' }, { id: 'bp', name: 'Pérdida' }] },
  { id: 'p2', buttons: [{ id: 'bc', name: 'Córner' }] },
]

test('regla: marcas con separacion legible segun el zoom', () => {
  assert.equal(tickPlan(20).major, 5) // 20 px/s -> cada 5 s (100 px)
  assert.equal(tickPlan(1).major, 120)
  assert.equal(tickPlan(0.05).major, 1800)
  assert.equal(tickPlan(0.0001).major, 3600) // nunca se queda sin paso
  const plan = tickPlan(10)
  assert.equal(plan.major, 10)
  assert.equal(plan.minor, 2)
  const ticks = ticksBetween(0, 20, plan)
  assert.deepEqual(ticks.filter((t) => t.major).map((t) => t.t), [0, 10, 20])
  assert.equal(ticks.length, 11)
  assert.deepEqual(ticksBetween(-5, 3, tickPlan(10)).map((t) => t.t).filter((t) => t < 0), [])
})

test('formato del reloj', () => {
  assert.equal(fmtClock(75), '1:15')
  assert.equal(fmtClock(3725), '1:02:05')
  assert.equal(fmtClock(5.37, true), '0:05.3')
  assert.equal(fmtClock(-4), '0:00')
})

test('jugadas simultaneas: las que se solapan van a filas distintas; las demas comparten fila', () => {
  const items = [{ start: 0, end: 10 }, { start: 5, end: 12 }, { start: 11, end: 15 }, { start: 20, end: 22 }, { start: 6, end: 7 }]
  const rows = packRows(items)
  assert.equal(rows, 3)
  const byStart = Object.fromEntries(items.map((i) => [`${i.start}`, i.row]))
  assert.equal(byStart[0], 0)
  assert.equal(byStart[5], 1)
  assert.equal(byStart[6], 2)
  assert.equal(byStart[11], 0) // la fila 0 ya quedo libre
  assert.equal(byStart[20], 0)
  assert.equal(packRows([]), 1)
})

test('carriles por categoria: en el orden de los paneles, y aunque el corte tenga otro nombre', () => {
  const events = [
    E('a', 'bc', 'Córner', 50), E('b', 'bt', 'Salida de presión', 10), E('c', 'bp', 'Pérdida', 30), E('d', 'bt', 'Tiro', 12),
    E('x', null, 'Sin boton', 5),
  ]
  const lanes = buildLanes(events, panels)
  assert.deepEqual(lanes.map((l) => l.label), ['Tiro', 'Pérdida', 'Córner', 'Sin boton'])
  assert.deepEqual(lanes[0].items.map((i) => i.ev.id).sort(), ['b', 'd']) // el corte renombrado sigue en su categoria
  assert.equal(lanes[0].rows, 2) // b y d se solapan (8-12 y 10-14)
  const one = buildLanes(events, panels, { group: false })
  assert.equal(one.length, 1)
  assert.equal(one[0].items.length, 5)
})

test('navegar entre cortes: siguiente y anterior segun el inicio, sin atascarse en el actual', () => {
  const events = [E('a', 'bt', 'A', 10), E('b', 'bt', 'B', 30), E('c', 'bt', 'C', 60)] // inicios 8, 28, 58
  assert.equal(adjacentEvent(events, 0, 1).id, 'a')
  assert.equal(adjacentEvent(events, 8, 1).id, 'b') // estando en el inicio de A, el siguiente es B
  assert.equal(adjacentEvent(events, 30, -1).id, 'b')
  assert.equal(adjacentEvent(events, 28, -1).id, 'a')
  assert.equal(adjacentEvent(events, 58, 1), null)
  assert.equal(adjacentEvent(events, 5, -1), null)
  assert.equal(adjacentEvent([], 5, 1), null)
})

test('arrastrar bordes: cambia preRoll / postRoll sin mover el instante marcado', () => {
  const ev = E('a', 'bt', 'A', 100, 6, 4) // tramo 94-104
  assert.deepEqual(resizeRange(ev, 'start', 90), { preRoll: 10 })
  assert.deepEqual(resizeRange(ev, 'start', 99.96), { preRoll: 0 })
  assert.deepEqual(resizeRange(ev, 'start', 120), { preRoll: 0 }) // no pasa del instante marcado
  assert.deepEqual(resizeRange(ev, 'start', -20), { preRoll: 100 }) // no antes del inicio del video
  assert.deepEqual(resizeRange(ev, 'end', 110.26), { postRoll: 10.3 })
  assert.deepEqual(resizeRange(ev, 'end', 50), { postRoll: 0 })
  assert.deepEqual(resizeRange(ev, 'end', 500, 120), { postRoll: 20 }) // no mas alla del final del video
  assert.equal(resizeRange(ev, 'otro', 5), null)
})

test('zoom: el instante bajo el cursor se queda donde esta', () => {
  assert.equal(zoomScroll({ scrollLeft: 0, anchorPx: 100, oldWidth: 1000, newWidth: 2000 }), 100)
  assert.equal(zoomScroll({ scrollLeft: 300, anchorPx: 200, oldWidth: 2000, newWidth: 1000 }), 50)
  assert.equal(zoomScroll({ scrollLeft: 0, anchorPx: 0, oldWidth: 0, newWidth: 1000 }), 0)
  assert.equal(clampZoom(0.2), 1)
  assert.equal(clampZoom(500), 60)
})

test('ficha de la jugada: solo datos almacenados, nada inventado', () => {
  const panelsX = [{ id: 'p1', buttons: [{ id: 'bt', name: 'Tiro', fields: [{ id: 'res', label: 'Resultado', kind: 'select', options: ['Gol', 'Fuera'] }] }] }]
  const players = [{ id: 'j9', name: 'Nueve', number: '9' }]
  const full = { ...E('a', 'bt', 'Salida de presión', 100, 6, 4), team: 'a', playerIds: ['j9', 'fantasma'], tags: { res: 'Gol' }, zone: { x: 85, y: 20 }, goalZone: { x: 50, y: 50 }, notes: ' buen apoyo ' }
  const f = eventFacts(full, { panels: panelsX, players, teams: { a: 'Noia', b: 'Rival' }, duration: 3000 })
  assert.deepEqual([f.title, f.category, f.start, f.end, f.duration, f.mark], ['Salida de presión', 'Tiro', 94, 104, 10, 100])
  assert.equal(f.team, 'Noia')
  assert.deepEqual(f.players.map((p) => p.name), ['Nueve']) // el jugador que ya no existe se ignora
  assert.deepEqual(f.codes.map((c) => c.option), ['Gol'])
  assert.match(f.zone, /Z16/)
  assert.equal(f.goal, 'Portería: Centro')
  assert.equal(f.notes, 'buen apoyo')
  assert.equal(f.tactics, '')
  const bare = eventFacts(E('b', 'bt', 'Tiro', 10), { panels: panelsX })
  assert.deepEqual([bare.team, bare.players.length, bare.zone, bare.goal, bare.notes, bare.tactics], ['', 0, '', '', '', ''])
})
