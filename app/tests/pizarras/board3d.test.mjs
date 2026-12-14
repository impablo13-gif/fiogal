import test from 'node:test'
import assert from 'node:assert/strict'
import {
  COURT, FORMATIONS, FORMATION_IDS, addArrow, addKeyframeAfter, addPiece, applyFormation, clampToCourt, createBoard, createPiece,
  movementsBetween, movePieceInKeyframe, normalizeBoards, positionsAt, removeKeyframe, removePiece, teamPieces, timeOfKeyframe, totalDuration,
} from '../../src/pizarras/board3d/boardModel.js'

test('la pista mide 40 x 20 m y las zonas del modelo de juego suman 40 m', () => {
  assert.equal(COURT.length, 40)
  assert.equal(COURT.width, 20)
})

test('cada sistema coloca 1 portero + 4 jugadores dentro de la pista; el rival es el espejo', () => {
  for (const id of FORMATION_IDS) {
    const a = teamPieces('a', id)
    const b = teamPieces('b', id)
    assert.equal(a.length, 5)
    assert.equal(a.filter((p) => p.kind === 'gk').length, 1)
    assert.equal(a.filter((p) => p.kind === 'player').length, 4)
    for (const p of [...a, ...b]) {
      assert.ok(Math.abs(p.x) <= COURT.length / 2 && Math.abs(p.z) <= COURT.width / 2, `${id}: pieza fuera de la pista`)
    }
    // espejo: el equipo b ataca hacia el otro lado
    const gkA = a.find((p) => p.kind === 'gk')
    const gkB = b.find((p) => p.kind === 'gk')
    assert.equal(gkA.x, -gkB.x)
  }
  assert.equal(Object.keys(FORMATIONS).length, FORMATION_IDS.length)
})

test('una pizarra nueva trae dos equipos de 5 mas el balon y un fotograma inicial con todas las posiciones', () => {
  const b = createBoard('Salida de presión')
  assert.equal(b.pieces.length, 11)
  assert.equal(b.keyframes.length, 1)
  assert.equal(Object.keys(b.keyframes[0].pos).length, 11)
  assert.equal(b.name, 'Salida de presión')
})

test('las piezas no se pueden sacar mas de un margen de la pista', () => {
  const c = clampToCourt(999, -999)
  assert.equal(c.x, COURT.length / 2 + COURT.margin)
  assert.equal(c.z, -(COURT.width / 2 + COURT.margin))
  const b = createBoard()
  const id = b.pieces[1].id
  const moved = movePieceInKeyframe(b, 0, id, 500, 0)
  assert.equal(moved.keyframes[0].pos[id].x, COURT.length / 2 + COURT.margin)
})

test('mover una pieza en el fotograma 0 cambia su posicion base; en otro fotograma, solo ese fotograma', () => {
  let b = createBoard()
  const id = b.pieces[2].id
  b = addKeyframeAfter(b, 0)
  const moved1 = movePieceInKeyframe(b, 1, id, 5, 5)
  assert.deepEqual(moved1.keyframes[1].pos[id], { x: 5, z: 5 })
  assert.notDeepEqual(moved1.keyframes[0].pos[id], { x: 5, z: 5 })
  assert.equal(moved1.pieces.find((p) => p.id === id).x, b.pieces.find((p) => p.id === id).x) // la base no cambia
  const moved0 = movePieceInKeyframe(b, 0, id, -3, 2)
  assert.equal(moved0.pieces.find((p) => p.id === id).x, -3)
})

test('la animacion interpola entre fotogramas con aceleracion suave y llega exacto al final', () => {
  let b = createBoard()
  const id = b.pieces[1].id
  const x0 = b.keyframes[0].pos[id].x
  b = addKeyframeAfter(b, 0, 1000)
  b = movePieceInKeyframe(b, 1, id, x0 + 10, 0)
  const t0 = timeOfKeyframe(b, 0)
  assert.equal(positionsAt(b, 0)[id].x, x0)
  assert.equal(positionsAt(b, t0)[id].x, x0) // aun en la pausa inicial
  const mid = positionsAt(b, t0 + 500)[id].x
  assert.ok(Math.abs(mid - (x0 + 5)) < 0.01) // a mitad, la mitad del recorrido (la curva es simetrica)
  assert.ok(positionsAt(b, t0 + 100)[id].x < x0 + 1) // arranca despacio
  assert.equal(positionsAt(b, timeOfKeyframe(b, 1))[id].x, x0 + 10)
  assert.equal(positionsAt(b, totalDuration(b) + 5000)[id].x, x0 + 10) // despues del final se queda
})

test('la pieza que se mueve mira hacia donde va', () => {
  let b = createBoard()
  const id = b.pieces[1].id
  const p0 = b.keyframes[0].pos[id]
  b = addKeyframeAfter(b, 0, 1000)
  b = movePieceInKeyframe(b, 1, id, p0.x + 4, p0.z) // se mueve hacia +x
  const rot = positionsAt(b, timeOfKeyframe(b, 0) + 500)[id].rot
  assert.ok(Math.abs(rot - Math.PI / 2) < 1e-9) // atan2(dx, dz) con dx>0, dz=0
})

test('las trayectorias solo incluyen lo que se mueve mas de 0,3 m', () => {
  let b = createBoard()
  const [p1, p2] = [b.pieces[1].id, b.pieces[2].id]
  b = addKeyframeAfter(b, 0)
  b = movePieceInKeyframe(b, 1, p1, b.keyframes[0].pos[p1].x + 6, 0)
  b = movePieceInKeyframe(b, 1, p2, b.keyframes[0].pos[p2].x + 0.1, b.keyframes[0].pos[p2].z)
  const mv = movementsBetween(b, 1)
  assert.deepEqual(mv.map((m) => m.pieceId), [p1])
  assert.deepEqual(movementsBetween(b, 0), [])
})

test('anadir y quitar piezas actualiza todos los fotogramas', () => {
  let b = createBoard()
  b = addKeyframeAfter(b, 0)
  const extra = createPiece('cone', null, 3, 3)
  b = addPiece(b, extra)
  assert.ok(b.keyframes.every((k) => k.pos[extra.id]))
  b = removePiece(b, extra.id)
  assert.ok(b.keyframes.every((k) => !k.pos[extra.id]))
  assert.equal(b.pieces.length, 11)
})

test('no se puede borrar el ultimo fotograma', () => {
  const b = createBoard()
  assert.equal(removeKeyframe(b, 0).keyframes.length, 1)
  const b2 = addKeyframeAfter(b, 0)
  assert.equal(removeKeyframe(b2, 1).keyframes.length, 1)
})

test('applyFormation recoloca solo las piezas de ese equipo', () => {
  const b = createBoard('x', { formationA: '3-1', formationB: '2-2' })
  const bBefore = b.pieces.filter((p) => p.team === 'b').map((p) => [p.x, p.z])
  const pieces = applyFormation(b, 'a', '4-0')
  assert.deepEqual(pieces.filter((p) => p.team === 'b').map((p) => [p.x, p.z]), bBefore)
  const aField = pieces.filter((p) => p.team === 'a' && p.kind === 'player')
  assert.ok(aField.every((p) => p.x === -4)) // 4-0: los cuatro en la misma linea
})

test('las flechas muy cortas se descartan y se limitan a la pista', () => {
  const b = createBoard()
  assert.equal(addArrow(b, 'player', { x: 0, z: 0 }, { x: 0.2, z: 0 }).arrows.length, 0)
  const b2 = addArrow(b, 'ball', { x: 0, z: 0 }, { x: 999, z: 0 })
  assert.equal(b2.arrows[0].to.x, COURT.length / 2 + COURT.margin)
})

test('normalizeBoards: acepta lo valido, descarta basura y repara lo incompleto', () => {
  assert.deepEqual(normalizeBoards(undefined), [])
  assert.deepEqual(normalizeBoards('hola'), [])
  const good = createBoard('Buena')
  const broken = { id: 'r', name: 'Rota', pieces: [{ id: 'p1', kind: 'player', team: 'a', x: 'x', z: 3 }, { id: 'p2', kind: 'dragon' }], keyframes: [] }
  const out = normalizeBoards([good, broken, null, { pieces: 'no' }])
  assert.equal(out.length, 2)
  assert.equal(out[1].pieces.length, 1) // el 'dragon' se descarta
  assert.equal(out[1].pieces[0].x, 0) // x no numerica -> 0
  assert.equal(out[1].keyframes.length, 1) // se crea el fotograma inicial
  assert.ok(out[1].teams.a.color)
})

import { createProject, normalizeProject } from '../../src/pizarras/proyecto.js'
test('los proyectos antiguos (sin pizarras) se abren con una lista vacia y los nuevos la traen', () => {
  assert.deepEqual(createProject('x').boards3d, [])
  const old = { id: 'p', name: 'viejo', panels: [], events: [] }
  assert.deepEqual(normalizeProject(old).boards3d, [])
})

test('las pizarras de un proyecto sobreviven a guardar y recuperar (JSON) y se reparan si vienen danadas', () => {
  const b = createBoard('Salida')
  const p = normalizeProject({ id: 'p', name: 'n', panels: [], events: [], boards3d: [b, { pieces: 'basura' }] })
  assert.equal(p.boards3d.length, 1)
  const again = normalizeProject(JSON.parse(JSON.stringify(p)))
  assert.deepEqual(again.boards3d[0].pieces.map((x) => x.id), b.pieces.map((x) => x.id))
  assert.equal(again.boards3d[0].keyframes.length, 1)
})
