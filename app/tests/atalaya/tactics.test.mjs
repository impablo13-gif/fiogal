import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addGoalPoint, addMark, addPath, applyTactics, cellCenter, clearTactics, emptyTactics, hasTactics, moveGoalPoint, moveMark, movePath,
  movePathPoint, removeItem, sanitizeTactics, setItemKind, tacticsCells, tacticsOf, tacticsSummary, toggleZone, withGoalZone,
} from '../../src/atalaya/tactics.js'
import { eventInZone, eventZoneLabel, normalizeProject, zoneId } from '../../src/atalaya/model.js'
import { propagateEdit, withClones } from '../../src/atalaya/tagging.js'

const ev = (o = {}) => ({ id: 'e', zone: null, goalZone: null, tags: {}, ...o })

test('el centro de cada celda vuelve a caer en esa celda', () => {
  for (let c = 1; c <= 18; c++) assert.equal(zoneId(cellCenter(c)), c)
})

test('varias zonas: una por celda; repetir la misma clase la quita; otra clase la cambia', () => {
  let t = emptyTactics()
  t = toggleZone(t, 5, 'inicio')
  t = toggleZone(t, 14, 'fin')
  t = toggleZone(t, 9, 'presion')
  assert.deepEqual(t.zones.map((z) => [z.cell, z.kind]), [[5, 'inicio'], [14, 'fin'], [9, 'presion']])
  t = toggleZone(t, 14, 'libre') // cambia la clase
  assert.deepEqual(t.zones.find((z) => z.cell === 14).kind, 'libre')
  assert.equal(t.zones.length, 3)
  t = toggleZone(t, 14, 'libre') // mismo clic: quita
  assert.deepEqual(t.zones.map((z) => z.cell), [5, 9])
})

test('trayectorias: varias, con 2+ puntos, dentro del campo; editar un vertice, mover entera, cambiar clase, borrar', () => {
  let t = emptyTactics()
  t = addPath(t, 'pase', [{ x: 10, y: 20 }])
  assert.equal(t.paths.length, 0) // una trayectoria necesita inicio y fin
  t = addPath(t, 'pase', [{ x: 10, y: 20 }, { x: 60, y: 50 }, { x: 140, y: -5 }])
  t = addPath(t, 'conduccion', [{ x: 30, y: 80 }, { x: 70, y: 80 }])
  assert.equal(t.paths.length, 2)
  assert.deepEqual(t.paths[0].points[2], { x: 100, y: 0 }) // recortado al campo
  const [a, b] = t.paths
  t = movePathPoint(t, a.id, 1, { x: 55.55, y: 45 })
  assert.deepEqual(t.paths[0].points[1], { x: 55.6, y: 45 })
  t = movePath(t, b.id, 50, 30) // intenta salirse: se recorta conservando la forma
  assert.deepEqual(t.paths[1].points, [{ x: 60, y: 100 }, { x: 100, y: 100 }])
  t = setItemKind(t, b.id, 'tiro')
  assert.equal(t.paths[1].kind, 'tiro')
  t = setItemKind(t, b.id, 'noexiste')
  assert.equal(t.paths[1].kind, 'tiro')
  t = removeItem(t, a.id)
  assert.deepEqual(t.paths.map((p) => p.id), [b.id])
})

test('zonas, trayectorias, puntos y portería conviven sin interferirse', () => {
  let t = emptyTactics({ field: true, goal: true })
  t = toggleZone(t, 3, 'inicio')
  t = toggleZone(t, 16, 'finalizacion')
  t = addPath(t, 'pase', [{ x: 20, y: 30 }, { x: 80, y: 40 }])
  t = addPath(t, 'tiro', [{ x: 80, y: 40 }, { x: 98, y: 50 }])
  t = addMark(t, 'balon', { x: 50, y: 50 })
  t = addGoalPoint(t, { x: 30.4, y: 40.6 })
  assert.deepEqual([t.zones.length, t.paths.length, t.marks.length, t.goal.length], [2, 2, 1, 1])
  const m = t.marks[0]
  t = moveMark(t, m.id, { x: 51, y: 52 })
  t = moveGoalPoint(t, t.goal[0].id, { x: 80, y: 20 })
  assert.deepEqual([t.marks[0].x, t.marks[0].y, t.goal[0].x, t.goal[0].y], [51, 52, 80, 20])
  assert.equal(t.zones.length, 2)
  assert.equal(t.paths.length, 2)
  assert.equal(hasTactics(clearTactics(t)), false)
  assert.equal(clearTactics(t).view.goal, true) // limpiar no cambia lo que se muestra
})

test('guardar y recuperar: viaja por JSON sin perder nada', () => {
  let t = emptyTactics({ field: true, goal: true })
  t = toggleZone(t, 5, 'presion')
  t = addPath(t, 'desplazamiento', [{ x: 10, y: 10 }, { x: 40, y: 60 }])
  t = addMark(t, 'jugador', { x: 33, y: 66 })
  t = addGoalPoint(t, { x: 50, y: 50 })
  const saved = applyTactics(ev({ label: 'Salida' }), t)
  const reloaded = JSON.parse(JSON.stringify(saved))
  assert.deepEqual(tacticsOf(reloaded), t)
  assert.equal(tacticsSummary(reloaded), '1 zona · 1 trayectoria · 1 punto · 1 marca en portería')
})

test('applyTactics mantiene zone / goalZone antiguos sincronizados (filtros y listas siguen funcionando)', () => {
  let t = emptyTactics()
  t = toggleZone(t, 14, 'fin')
  t = toggleZone(t, 2, 'inicio')
  t = addGoalPoint(t, { x: 20, y: 30 })
  const a = applyTactics(ev(), t)
  assert.equal(zoneId(a.zone), 14) // la primera zona
  assert.deepEqual(a.goalZone, { x: 20, y: 30 })
  assert.equal(eventInZone(a, 14), true)
  assert.equal(eventInZone(a, 2), true) // la segunda tambien cuenta, aunque no sea la «principal»
  assert.equal(eventInZone(a, 7), false)
  assert.equal(eventZoneLabel(a), 'Z14 + Z2')
  assert.deepEqual(tacticsCells(a), [14, 2])
  // si no cambia la primera zona se conserva el punto original (no se pierde precision)
  const precise = ev({ zone: { x: 85, y: 20 } }) // celda 16
  const same = applyTactics(precise, toggleZone(tacticsOf(precise), 3, 'otra'))
  assert.deepEqual(same.zone, { x: 85, y: 20 })
  // vaciar todo quita tactics y los campos antiguos
  const none = applyTactics(a, emptyTactics())
  assert.equal('tactics' in none, false)
  assert.equal(none.zone, null)
  assert.equal(none.goalZone, null)
})

test('jugadas antiguas (solo zone / goalZone) se ven como una zona y una marca, sin tocar nada', () => {
  const old = ev({ zone: { x: 65, y: 40 }, goalZone: { x: 12, y: 80 }, zoneCoarse: true })
  const t = tacticsOf(old)
  assert.deepEqual(t.zones.map((z) => z.cell), [zoneId(old.zone)])
  assert.deepEqual([t.goal[0].x, t.goal[0].y], [12, 80])
  assert.equal(t.view.goal, true)
  assert.equal(old.tactics, undefined) // no se escribe nada hasta que el usuario edita
  assert.equal(tacticsOf(ev(), { goalDefault: true }).view.goal, true)
  assert.equal(tacticsOf(ev()).view.goal, false)
  assert.equal(tacticsOf(null).view.field, true)
})

test('datos dañados o manipulados se limpian sin lanzar', () => {
  const t = sanitizeTactics({
    view: 'x',
    zones: [{ cell: 99, kind: 'inicio' }, { cell: 4, kind: 'raro' }, { cell: 4, kind: 'fin' }, null, { cell: 'a' }],
    paths: [{ kind: 'pase', points: [{ x: 1, y: 1 }] }, { kind: 'zzz', points: [{ x: -5, y: 120 }, { x: 'a', y: 3 }, { x: 50, y: 50 }] }, 7],
    marks: [{ x: 'no', y: 1 }, { x: 5, y: 5, kind: 'loquesea' }],
    goal: [{ x: 9999, y: -9999 }, {}],
  })
  assert.deepEqual(t.view, { field: true, goal: false })
  assert.deepEqual(t.zones.map((z) => [z.cell, z.kind]), [[4, 'otra']]) // fuera de rango y duplicados descartados
  assert.equal(t.paths.length, 1)
  assert.deepEqual(t.paths[0].points, [{ x: 0, y: 100 }, { x: 50, y: 50 }])
  assert.equal(t.paths[0].kind, 'pase')
  assert.deepEqual(t.marks.map((m) => m.kind), ['inicio'])
  assert.deepEqual(t.goal.map((g) => [g.x, g.y]), [[150, -50]])
  assert.deepEqual(sanitizeTactics('nada'), emptyTactics())
  assert.deepEqual(sanitizeTactics(undefined), emptyTactics())
})

test('la barra rapida de codificacion actualiza la porteria de la representacion', () => {
  const plain = withGoalZone(ev(), { x: 10, y: 10 })
  assert.deepEqual(plain.goalZone, { x: 10, y: 10 })
  assert.equal(plain.tactics, undefined)
  let t = addGoalPoint(addGoalPoint(emptyTactics(), { x: 1, y: 1 }), { x: 2, y: 2 })
  const e = applyTactics(ev(), t)
  const moved = withGoalZone(e, { x: 70, y: 30 })
  assert.deepEqual(moved.tactics.goal.map((g) => [g.x, g.y]), [[70, 30], [2, 2]]) // solo la primera cambia
  assert.equal(moved.tactics.view.goal, true)
})

test('proyectos antiguos siguen abriendo; las jugadas con varias zonas se filtran en todas', () => {
  const project = normalizeProject({ id: 'p', name: 'Viejo', panels: [], events: [{ id: 'x', zone: { x: 10, y: 10 }, label: 'A' }, { id: 'y', label: 'B' }] })
  assert.equal(project.events.length, 2)
  assert.equal(project.events[0].tactics, undefined)
  assert.equal(eventInZone(project.events[0], 1), true)
  const multi = applyTactics(project.events[1], toggleZone(toggleZone(emptyTactics(), 6, 'inicio'), 18, 'fin'))
  assert.equal(eventInZone(multi, 18), true)
  assert.equal(eventInZone(multi, 6), true)
})

test('los clones heredan la representacion y la siguen cuando se edita el original', () => {
  const panels = [{ id: 'pa', buttons: [{ id: 'b1', name: 'A', fields: [], links: [{ buttonId: 'b2' }], preRoll: 1, postRoll: 1 }, { id: 'b2', name: 'B', fields: [], links: [], preRoll: 1, postRoll: 1 }] }]
  const base = ev({ id: 'p1', panelId: 'pa', buttonId: 'b1', time: 10, tags: {}, label: 'A', color: '#fff' })
  const prim = applyTactics(base, addPath(toggleZone(emptyTactics(), 8, 'inicio'), 'pase', [{ x: 1, y: 1 }, { x: 9, y: 9 }]))
  const { clones } = withClones(prim, panels)
  assert.equal(clones.length, 1)
  assert.deepEqual(clones[0].tactics, prim.tactics)
  const edited = applyTactics(prim, toggleZone(tacticsOf(prim), 9, 'fin'))
  const out = propagateEdit([prim, ...clones.map((c) => ({ ...c, cloneOf: 'p1' }))], prim, edited)
  assert.equal(out[1].tactics.zones.length, 2)
})
