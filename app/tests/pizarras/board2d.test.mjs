import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ARROW_KINDS, BACKGROUNDS, BACKGROUND_IDS, TOKEN_STYLES, addItem, applyPosePreset, arrowControl, createBoard, createItem, createPuppet,
  duplicateItem, moveInStack, moveItemTo, normalizeBoards2d, removeItem, setPuppetPose, splitBoards2d, updateItem,
} from '../../src/pizarras/board2d/boardModel.js'
import { POSES } from '../../src/pizarras/board2d/puppet.js'
import { createProject, normalizeProject } from '../../src/pizarras/proyecto.js'

test('hay fondos para pista, media pista, area, pista blanca y porteria de frente; cada uno con su ventana', () => {
  assert.deepEqual([...BACKGROUND_IDS].sort(), ['area', 'areaIzq', 'blanca', 'lateral', 'media', 'mediaIzq', 'pista', 'porteria'])
  for (const id of BACKGROUND_IDS) { const v = BACKGROUNDS[id].view; assert.equal(v.length, 4); assert.ok(v[2] > 0 && v[3] > 0) }
})

test('hay cuatro estilos de ficha y cuatro tipos de flecha', () => {
  assert.equal(Object.keys(TOKEN_STYLES).length, 4)
  assert.deepEqual(Object.keys(ARROW_KINDS), ['pase', 'movimiento', 'conduccion', 'tiro'])
})

test('crear, mover, duplicar y borrar elementos no muta el tablero original', () => {
  const b = createBoard('t')
  const tok = createItem('token', { x: 1, y: 2, number: 7 })
  const b1 = addItem(b, tok)
  assert.equal(b.items.length, 0)
  const b2 = moveItemTo(b1, tok.id, 5, -3)
  assert.deepEqual([b2.items[0].x, b2.items[0].y], [5, -3])
  assert.deepEqual([b1.items[0].x, b1.items[0].y], [1, 2])
  const b3 = duplicateItem(b2, tok.id)
  assert.equal(b3.items.length, 2)
  assert.notEqual(b3.items[0].id, b3.items[1].id)
  assert.equal(removeItem(b3, tok.id).items.length, 1)
})

test('mover una flecha la desplaza entera conservando su longitud', () => {
  const a = createItem('arrow', { from: { x: 0, y: 0 }, to: { x: 6, y: 0 } })
  const b = moveItemTo(addItem(createBoard(), a), a.id, 10, 4)
  const m = b.items[0]
  assert.equal(m.to.x - m.from.x, 6)
  assert.deepEqual([(m.from.x + m.to.x) / 2, (m.from.y + m.to.y) / 2], [10, 4])
})

test('curvatura de la flecha: bend 0 es recta; distinto de 0 desplaza el punto de control hacia un lado', () => {
  const a = { from: { x: 0, y: 0 }, to: { x: 10, y: 0 }, bend: 0 }
  assert.deepEqual(arrowControl(a), { x: 5, y: 0 })
  const c = arrowControl({ ...a, bend: 0.3 })
  assert.equal(c.x, 5)
  assert.equal(c.y, 3)
})

test('el muñeco del portero nace con su pose y en la porteria de frente apoya los pies en el suelo', () => {
  const gk = createPuppet('porteria', 'gk', 'a', 0)
  assert.equal(gk.role, 'gk')
  assert.equal(gk.number, 1)
  assert.equal(gk.poseId, 'gk_base')
  assert.ok(gk.y < 0 && gk.y > -1.2) // cadera sobre el suelo (y = 0), eje y hacia abajo
  const onCourt = createPuppet('pista', 'player', 'b', 3)
  assert.ok(onCourt.scale > 1.5) // en la pista el muñeco se agranda para verse
})

test('cambiar la pose por un preset o a mano deja los angulos dentro de limites', () => {
  const gk = createPuppet('porteria', 'gk')
  const b0 = addItem(createBoard('x', 'porteria'), gk)
  const b1 = applyPosePreset(b0, gk.id, 'gk_estirada_baja')
  assert.equal(b1.items[0].poseId, 'gk_estirada_baja')
  assert.equal(b1.items[0].pose.torso, POSES.gk_estirada_baja.pose.torso)
  const b2 = setPuppetPose(b1, gk.id, { ...b1.items[0].pose, shR: 3 }) // rodilla doblada al reves
  assert.ok(b2.items[0].pose.shR < 0.1)
  assert.equal(b2.items[0].poseId, null) // ya no es el preset
  assert.equal(applyPosePreset(b0, gk.id, 'no-existe'), b0)
})

test('llevar al frente / al fondo cambia el orden de dibujo', () => {
  let b = createBoard()
  const [a, c, d] = [createItem('ball'), createItem('ball'), createItem('ball')]
  b = addItem(addItem(addItem(b, a), c), d)
  assert.deepEqual(moveInStack(b, a.id, 'front').items.map((i) => i.id), [c.id, d.id, a.id])
  assert.deepEqual(moveInStack(b, d.id, 'back').items.map((i) => i.id), [d.id, a.id, c.id])
})

test('normalizeBoards2d: acepta lo valido, descarta basura y repara campos', () => {
  assert.deepEqual(normalizeBoards2d(undefined), [])
  const good = addItem(createBoard('Buena'), createPuppet('porteria', 'gk'))
  const out = normalizeBoards2d([
    good,
    { name: 'sucia', bg: 'marte', items: [{ type: 'dragon' }, { type: 'token', style: 'raro', team: 'z', x: 'x', y: 2 }, { type: 'puppet', scale: 99, pose: { uaR: 9 }, role: 'x' }, null] },
    'basura', null,
  ])
  assert.equal(out.length, 2)
  assert.equal(out[1].bg, 'pista') // fondo desconocido -> pista
  assert.equal(out[1].items.length, 2) // el dragon y el null se descartan
  assert.equal(out[1].items[0].style, 'partida')
  assert.equal(out[1].items[0].team, 'a')
  assert.equal(out[1].items[0].x, 0)
  assert.ok(out[1].items[1].scale <= 6)
  assert.ok(out[1].items[1].pose.uaR <= Math.PI) // angulos limitados
  assert.equal(out[1].items[1].role, 'player')
})

test('los proyectos antiguos traen una lista vacia de pizarras 2D y las nuevas sobreviven a JSON', () => {
  assert.deepEqual(createProject('x').boards2d, [])
  assert.deepEqual(normalizeProject({ id: 'p', name: 'v', panels: [], events: [] }).boards2d, [])
  const board = addItem(createBoard('Salida'), createItem('token', { x: 3, y: 1, number: 9 }))
  const p = normalizeProject(JSON.parse(JSON.stringify(normalizeProject({ id: 'p', name: 'v', panels: [], events: [], boards2d: [board] }))))
  assert.equal(p.boards2d[0].items[0].number, 9)
  assert.equal(updateItem(p.boards2d[0], p.boards2d[0].items[0].id, { number: 4 }).items[0].number, 4)
})

import { angleToward, rotateItemTo, normAngle } from '../../src/pizarras/board2d/boardModel.js'
test('las fichas miran hacia donde se les dice: el equipo B arranca mirando al lado contrario', () => {
  assert.equal(createItem('token', { team: 'a' }).rot, 0)
  assert.equal(createItem('token', { team: 'b' }).rot, Math.PI)
})

test('girar una ficha hacia un punto: el angulo se mide desde su centro y puede ajustarse a pasos', () => {
  const t = createItem('token', { x: 10, y: 5 })
  assert.ok(Math.abs(angleToward(t, { x: 10, y: 9 }) - Math.PI / 2) < 1e-9) // punto debajo -> mira hacia abajo
  assert.ok(Math.abs(angleToward(t, { x: 6, y: 5 }) - Math.PI) < 1e-9)
  const b = addItem(createBoard(), t)
  const snapped = rotateItemTo(b, t.id, (47 * Math.PI) / 180, Math.PI / 4).items[0].rot
  assert.ok(Math.abs(snapped - Math.PI / 4) < 1e-3) // 47 grados -> 45
  assert.ok(Math.abs(normAngle(3 * Math.PI) - Math.PI) < 1e-9) // se normaliza a (-pi, pi]
})

test('la orientacion de la ficha sobrevive a guardar y recuperar, y un valor corrupto se repara', () => {
  const t = createItem('token', { team: 'b', rot: 1.2 })
  const ok = normalizeBoards2d([addItem(createBoard(), t)])[0].items[0]
  assert.equal(ok.rot, 1.2)
  const bad = normalizeBoards2d([{ items: [{ type: 'token', team: 'b', rot: 'norte' }] }])[0].items[0]
  assert.equal(bad.rot, Math.PI) // valor no numerico -> el predeterminado de su equipo
})

import { GOAL_GRIDS, goalSideX, shotAngle } from '../../src/pizarras/board2d/boardModel.js'
test('angulo de tiro: desde el punto de penalti (6 m, centrado) la porteria de 3 m se ve bajo ~28 grados', () => {
  const r = shotAngle({ x: 14, y: 0 }, 20)
  assert.ok(Math.abs(r.angle - 2 * Math.atan(1.5 / 6) * (180 / Math.PI)) < 1e-9)
  assert.ok(Math.abs(r.angle - 28.07) < 0.01)
  assert.equal(r.distance, 6)
})

test('angulo de tiro: cuanto mas cerca o mas centrado, mas ancho; en la linea de fondo fuera de los postes es 0', () => {
  const near = shotAngle({ x: 17, y: 0 }, 20).angle
  const far = shotAngle({ x: 10, y: 0 }, 20).angle
  assert.ok(near > far)
  assert.ok(shotAngle({ x: 14, y: 0 }, 20).angle > shotAngle({ x: 14, y: 6 }, 20).angle) // escorado: se cierra el angulo
  assert.ok(shotAngle({ x: 20, y: 5 }, 20).angle < 1e-6) // desde la linea de fondo no se ve la porteria
  // simetria entre las dos porterias
  assert.ok(Math.abs(shotAngle({ x: -14, y: 3 }, -20).angle - shotAngle({ x: 14, y: 3 }, 20).angle) < 1e-9)
})

test('la porteria que se mira es la mas cercana salvo que se elija', () => {
  assert.equal(goalSideX({ x: 5, goal: 'auto' }), 20)
  assert.equal(goalSideX({ x: -5, goal: 'auto' }), -20)
  assert.equal(goalSideX({ x: 5, goal: 'left' }), -20)
})

test('goles y paradas: las marcas conservan su tipo y numero, y las cuadriculas de la porteria existen', () => {
  const out = normalizeBoards2d([{ goalGrid: '9', rulers: false, items: [{ type: 'mark', style: 'gol', label: 7 }, { type: 'mark', style: 'raro', label: 'x'.repeat(9) }, { type: 'shotangle', goal: 'mitad', x: 12 }] }])[0]
  assert.equal(out.goalGrid, '9')
  assert.equal(out.rulers, false)
  assert.equal(out.items[0].style, 'gol')
  assert.equal(out.items[0].label, '7')
  assert.equal(out.items[1].style, 'dot')
  assert.equal(out.items[1].label.length, 3)
  assert.equal(out.items[2].goal, 'auto')
  assert.equal(GOAL_GRIDS['9'].cols * GOAL_GRIDS['9'].rows, 9)
  assert.equal(GOAL_GRIDS['6'].cols * GOAL_GRIDS['6'].rows, 6)
  assert.equal(normalizeBoards2d([{ items: [] }])[0].goalGrid, 'none')
})

test('Pizarra 2D y Pizarra Porteros son listas separadas; los modos solo ofrecen sus fondos', async () => {
  const { BOARD_MODES } = await import('../../src/pizarras/board2d/boardModel.js')
  assert.deepEqual(BOARD_MODES['2d'].backgrounds, ['pista', 'media', 'blanca'])
  assert.equal(BOARD_MODES.porteros.defaultBg, 'porteria')
  for (const m of Object.values(BOARD_MODES)) for (const id of m.backgrounds) assert.ok(BACKGROUNDS[id])
  assert.equal(createProject('x').boardsGk.length, 0)
})

test('un proyecto antiguo con pizarras de porteria en boards2d las pasa a boardsGk sin perder nada, y es idempotente', async () => {
  const pista = addItem(createBoard('Salida', 'pista'), createItem('token', { x: 3, y: 1, number: 9 }))
  const frontal = addItem(createBoard('Paradas', 'porteria'), createPuppet('porteria', 'gk'))
  const cenital = createBoard('Angulos', 'area')
  const p = normalizeProject({ id: 'p', name: 'v', panels: [], events: [], boards2d: [pista, frontal, cenital] })
  assert.deepEqual(p.boards2d.map((b) => b.name), ['Salida'])
  assert.deepEqual(p.boardsGk.map((b) => b.name), ['Paradas', 'Angulos'])
  assert.equal(p.boardsGk[0].items[0].type, 'puppet')
  const again = normalizeProject(JSON.parse(JSON.stringify(p)))
  assert.deepEqual(again.boards2d.map((b) => b.id), p.boards2d.map((b) => b.id))
  assert.deepEqual(again.boardsGk.map((b) => b.id), p.boardsGk.map((b) => b.id))
  // una pizarra de porteros que el entrenador pasa a «media pista» sigue siendo de porteros
  const media = { ...frontal, bg: 'media' }
  const q = normalizeProject({ id: 'q', name: 'v', panels: [], events: [], boardsGk: [media] })
  assert.equal(q.boardsGk.length, 1)
  assert.equal(q.boards2d.length, 0)
  // un mismo id no se duplica
  const r = splitBoards2d([frontal], [frontal])
  assert.equal(r.boardsGk.length, 1)
})

test('zonas de finalizacion: numeradas desde la linea de fondo, de arriba abajo, y espejo para la porteria izquierda', async () => {
  const { finishingZone, finishingStats, FIN_GRIDS, BACKGROUNDS: B } = await import('../../src/pizarras/board2d/boardModel.js')
  // porteria derecha (x = 20): dentro del area (<6 m) centro -> zona 2; arriba -> 1; abajo -> 3
  assert.equal(finishingZone({ x: 17, y: 0 }, '9', 20), 2)
  assert.equal(finishingZone({ x: 17, y: -6 }, '9', 20), 1)
  assert.equal(finishingZone({ x: 17, y: 6 }, '9', 20), 3)
  // entre 6 y 10 m -> segunda fila; mas de 10 m -> tercera
  assert.equal(finishingZone({ x: 13, y: 0 }, '9', 20), 5)
  assert.equal(finishingZone({ x: 8, y: 0 }, '9', 20), 8)
  // con 6 zonas, todo lo que pasa de 6 m es la segunda fila
  assert.equal(finishingZone({ x: 8, y: 0 }, '6', 20), 5)
  assert.equal(finishingZone({ x: 12, y: 8 }, '6', 20), 6)
  // limites: justo en 6 m ya es la segunda fila; fuera de la zona o sin cuadricula -> null
  assert.equal(finishingZone({ x: 14, y: 0 }, '9', 20), 5)
  assert.equal(finishingZone({ x: 2, y: 0 }, '9', 20), null)
  assert.equal(finishingZone({ x: 17, y: 11 }, '9', 20), null)
  assert.equal(finishingZone({ x: 17, y: 0 }, 'none', 20), null)
  // espejo: porteria izquierda (x = -20)
  assert.equal(finishingZone({ x: -17, y: 0 }, '9', -20), 2)
  assert.equal(finishingZone({ x: -13, y: -6 }, '9', -20), 4)
  assert.equal(B.areaIzq.goalSide, -1)
  assert.equal(B.area.goalSide, 1)
  assert.equal(B.lateral.goalSide, undefined)
  assert.equal(FIN_GRIDS['9'].depths.length - 1, 3)
})

test('estadisticas por zona: cuenta goles y paradas y deja aparte lo que cae fuera', async () => {
  const { finishingStats } = await import('../../src/pizarras/board2d/boardModel.js')
  const mk = (style, x, y) => createItem('mark', { style, x, y })
  const items = [mk('gol', 17, 0), mk('gol', 18, 1), mk('parada', 17, -1), mk('parada', 13, 0), mk('gol', 1, 0), createItem('mark', { style: 'cone', x: 17, y: 0 }), createItem('token', { x: 17, y: 0 })]
  const st = finishingStats(items, '9', 20)
  assert.equal(st.zones.length, 9)
  assert.deepEqual(st.zones[1], { n: 2, goals: 2, saves: 1 })
  assert.deepEqual(st.zones[4], { n: 5, goals: 0, saves: 1 })
  assert.equal(st.outside, 1)
  assert.equal(finishingStats(items, 'none', 20).zones.length, 0)
})

test('las pizarras de porteros nuevas (cenital izquierda, lateral, media a la izquierda) se quedan en Porteros y guardan finGrid', () => {
  for (const bg of ['areaIzq', 'lateral', 'mediaIzq']) {
    const p = normalizeProject({ id: 'p', name: 'v', panels: [], events: [], boards2d: [{ ...createBoard('x', bg), finGrid: '6' }] })
    assert.equal(p.boards2d.length, 0, bg)
    assert.equal(p.boardsGk[0].bg, bg)
    assert.equal(p.boardsGk[0].finGrid, '6')
  }
  assert.equal(normalizeBoards2d([{ finGrid: 'raro', items: [] }])[0].finGrid, 'none')
  assert.equal(createBoard().finGrid, 'none')
})
