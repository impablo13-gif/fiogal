import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addFrameAfter, addItem, applyFrame, createBoard, createItem, createPuppet, moveItemTo, normalizeBoards2d, removeFrame, setFrameDuration, setPuppetPose,
  snapshotItems, stateAt, syncFrame, timeOfFrame, totalDuration, updateItem,
} from '../../src/pizarras/board2d/boardModel.js'
import { POSES } from '../../src/pizarras/board2d/puppet.js'

function sample() {
  let b = createBoard('t', 'porteria')
  const gk = createPuppet('porteria', 'gk', 'a', 0)
  const ball = createItem('ball', { x: 3, y: -0.2 })
  const tok = createItem('token', { x: -2, y: -1, team: 'a' })
  b = addItem(addItem(addItem(b, gk), ball), tok)
  return { b, gk, ball, tok }
}

test('un tablero sin fotogramas no se anima: stateAt devuelve los items tal cual y la duracion es 0', () => {
  const { b } = sample()
  assert.equal(stateAt(b, 500), b.items)
  assert.equal(totalDuration(b), 0)
})

test('crear la animacion: el primer fotograma es la pausa inicial y el segundo copia el estado', () => {
  const { b, ball } = sample()
  const b2 = addFrameAfter(b, 0)
  assert.equal(b2.frames.length, 2)
  assert.equal(b2.frames[0].durationMs, 600)
  assert.deepEqual(b2.frames[1].state[ball.id], b2.frames[0].state[ball.id])
  assert.equal(totalDuration(b2), 600 + 1600 + 700)
  assert.equal(timeOfFrame(b2, 1), 2200)
})

test('editar con un fotograma activo: syncFrame guarda el cambio solo en ese fotograma', () => {
  const { b, ball } = sample()
  let b2 = addFrameAfter(b, 0)
  b2 = moveItemTo(b2, ball.id, 8, -1) // el usuario mueve el balon (fotograma 2 activo)
  b2 = syncFrame(b2, 1)
  assert.deepEqual([b2.frames[1].state[ball.id].x, b2.frames[1].state[ball.id].y], [8, -1])
  assert.equal(b2.frames[0].state[ball.id].x, 3) // el fotograma 1 no cambia
})

test('al cambiar de fotograma los items pasan a su estado guardado', () => {
  const { b, ball } = sample()
  let b2 = addFrameAfter(b, 0)
  b2 = syncFrame(moveItemTo(b2, ball.id, 8, -1), 1)
  const back = applyFrame(b2, 0)
  assert.equal(back.items.find((i) => i.id === ball.id).x, 3)
  assert.equal(applyFrame(back, 1).items.find((i) => i.id === ball.id).x, 8)
})

test('la animacion interpola posicion con aceleracion suave y llega exacta al final', () => {
  const { b, ball } = sample()
  let b2 = addFrameAfter(b, 0, 1000)
  b2 = syncFrame(moveItemTo(b2, ball.id, 7, -1), 1)
  const t0 = timeOfFrame(b2, 0)
  const at = (t) => stateAt(b2, t).find((i) => i.id === ball.id)
  assert.equal(at(0).x, 3)
  assert.equal(at(t0).x, 3)
  assert.ok(Math.abs(at(t0 + 500).x - 5) < 1e-9) // a mitad, mitad del recorrido
  assert.ok(at(t0 + 100).x < 3.2) // arranca despacio
  assert.equal(at(timeOfFrame(b2, 1)).x, 7)
  assert.equal(at(99999).x, 7)
})

test('las fichas giran por el camino corto (de 170 a -170 grados pasan por 180, no por 0)', () => {
  const { b, tok } = sample()
  let b2 = updateItem(b, tok.id, { rot: (170 * Math.PI) / 180 })
  b2 = addFrameAfter(b2, 0, 1000)
  b2 = syncFrame(updateItem(b2, tok.id, { rot: (-170 * Math.PI) / 180 }), 1)
  const mid = stateAt(b2, timeOfFrame(b2, 0) + 500).find((i) => i.id === tok.id).rot
  assert.ok(Math.abs(Math.abs(mid) - Math.PI) < 0.01, `rot a mitad: ${mid}`)
})

test('los muñecos interpolan su pose articulacion a articulacion (de la posicion basica a la estirada)', () => {
  const { b, gk } = sample()
  let b2 = addFrameAfter(b, 0, 1000)
  b2 = syncFrame(setPuppetPose(b2, gk.id, POSES.gk_estirada_baja.pose, 'gk_estirada_baja'), 1)
  const t0 = timeOfFrame(b2, 0)
  const pose = (t) => stateAt(b2, t).find((i) => i.id === gk.id).pose
  assert.equal(pose(t0).torso, POSES.gk_base.pose.torso)
  assert.ok(Math.abs(pose(t0 + 500).torso - POSES.gk_estirada_baja.pose.torso / 2) < 1e-9)
  assert.equal(pose(timeOfFrame(b2, 1)).torso, POSES.gk_estirada_baja.pose.torso)
  // el fotograma activo (el 2) enseña la pose de estirada y el 1 la basica
  assert.equal(applyFrame(b2, 0).items.find((i) => i.id === gk.id).pose.torso, POSES.gk_base.pose.torso)
})

test('items nuevos aparecen en todos los fotogramas; los borrados desaparecen de todos', () => {
  const { b } = sample()
  let b2 = addFrameAfter(b, 0)
  const extra = createItem('token', { x: 1, y: 1 })
  b2 = syncFrame(addItem(b2, extra), 1)
  assert.ok(b2.frames.every((f) => f.state[extra.id]))
  b2 = syncFrame({ ...b2, items: b2.items.filter((i) => i.id !== extra.id) }, 1)
  assert.ok(b2.frames.every((f) => !f.state[extra.id]))
})

test('quitar fotogramas: con uno solo la animacion se apaga; duracion minima de 0,2 s', () => {
  const { b } = sample()
  let b2 = addFrameAfter(addFrameAfter(b, 0), 1)
  assert.equal(b2.frames.length, 3)
  assert.equal(removeFrame(b2, 2).frames.length, 2)
  assert.equal(removeFrame(removeFrame(b2, 2), 1).frames.length, 0)
  assert.equal(setFrameDuration(b2, 1, 10).frames[1].durationMs, 200)
})

test('los fotogramas sobreviven a guardar y recuperar y se reparan si estan danados', () => {
  const { b, ball } = sample()
  let b2 = addFrameAfter(b, 0)
  b2 = syncFrame(moveItemTo(b2, ball.id, 6, -1), 1)
  const again = normalizeBoards2d(JSON.parse(JSON.stringify([b2])))[0]
  assert.equal(again.frames.length, 2)
  assert.equal(again.frames[1].state[ball.id].x, 6)
  const dirty = normalizeBoards2d([{ items: [{ type: 'ball', id: 'b1' }], frames: [{ durationMs: 'x', state: { b1: { x: 'a', y: 2 }, fantasma: { x: 1 } } }, { state: { b1: { x: 3, y: 3 } } }, null] }])[0]
  assert.equal(dirty.frames.length, 2)
  assert.equal(dirty.frames[0].state.b1.x, 0)
  assert.ok(!dirty.frames[0].state.fantasma) // un item que no existe se descarta
  assert.ok(dirty.frames[0].durationMs >= 200)
  assert.deepEqual(normalizeBoards2d([{ items: [], frames: [{ state: {} }] }])[0].frames, []) // un solo fotograma = sin animacion
  assert.deepEqual(Object.keys(snapshotItems([createItem('arrow'), createItem('text')])), []) // flechas y textos no se animan
});
