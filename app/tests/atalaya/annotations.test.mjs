import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createAnnotation, resolvePoints, setPointsAt, addKeyframe, removeKeyframe,
  isAnimated, isVisible, hitTest, handleMovesAll,
} from '../../src/atalaya/annotations.js'

const arrow = () => createAnnotation({
  type: 'arrow', points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 }], t0: 10, t1: 14,
})

test('anotacion estatica: devuelve sus puntos base', () => {
  const a = arrow()
  assert.deepEqual(resolvePoints(a, 12), a.points)
  assert.equal(isAnimated(a), false)
})

test('visibilidad: solo entre t0 y t1', () => {
  const a = arrow()
  assert.equal(isVisible(a, 9.9), false)
  assert.equal(isVisible(a, 10), true)
  assert.equal(isVisible(a, 14), true)
  assert.equal(isVisible(a, 14.1), false)
})

test('fotogramas clave: interpolacion lineal y clamp en los extremos', () => {
  let a = arrow()
  // mover el extremo final a t=14 -> dos fotogramas clave (t0 base + t=14)
  a = addKeyframe(a, 14)
  a = setPointsAt(a, 14, [{ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 }])
  assert.equal(isAnimated(a), true)
  assert.equal(a.keyframes.length, 2)
  const mid = resolvePoints(a, 12) // mitad exacta del intervalo 10..14
  assert.ok(Math.abs(mid[0].y - 0.3) < 1e-9)
  assert.ok(Math.abs(mid[1].x - 0.7) < 1e-9)
  assert.deepEqual(resolvePoints(a, 5), a.keyframes[0].points)
  assert.deepEqual(resolvePoints(a, 99), a.keyframes[1].points)
})

test('editar en un instante con fotograma clave cercano lo actualiza, no lo duplica', () => {
  let a = addKeyframe(arrow(), 14)
  a = setPointsAt(a, 14.02, [{ x: 0, y: 0 }, { x: 1, y: 1 }])
  assert.equal(a.keyframes.length, 2)
  a = setPointsAt(a, 12, [{ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.6 }])
  assert.equal(a.keyframes.length, 3)
  assert.deepEqual(a.keyframes.map((k) => k.t), [10, 12, 14])
})

test('borrar fotogramas clave hasta quedar uno devuelve la anotacion a estatica', () => {
  let a = addKeyframe(arrow(), 14)
  a = removeKeyframe(a, 1)
  assert.equal(isAnimated(a), false)
  assert.equal(a.keyframes.length, 0)
  assert.equal(a.points.length, 2)
})

test('hit-test: flecha por su cuerpo y por sus tiradores', () => {
  const a = arrow()
  const W = 1000, H = 500
  // punto sobre la flecha (x=0.3 -> 300px, y=0.1 -> 50px)
  assert.deepEqual(hitTest([a], 12, { x: 300, y: 52 }, W, H), { id: a.id, handle: null })
  // lejos de la flecha
  assert.equal(hitTest([a], 12, { x: 300, y: 300 }, W, H), null)
  // fuera de su ventana temporal no se selecciona
  assert.equal(hitTest([a], 20, { x: 300, y: 50 }, W, H), null)
  // tirador del extremo final cuando esta seleccionada
  assert.deepEqual(hitTest([a], 12, { x: 500, y: 50 }, W, H, { selectedId: a.id }), { id: a.id, handle: 1 })
})

test('hit-test: circulo hueco solo por el borde, relleno por dentro', () => {
  const c = createAnnotation({
    type: 'circle', points: [{ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.5 }], t0: 0, t1: 10, style: { fill: false },
  })
  const W = 1000, H = 1000
  assert.equal(hitTest([c], 1, { x: 500, y: 500 }, W, H), null) // centro de un circulo hueco
  assert.deepEqual(hitTest([c], 1, { x: 600, y: 500 }, W, H), { id: c.id, handle: null }) // borde
  c.style.fill = true
  assert.deepEqual(hitTest([c], 1, { x: 500, y: 500 }, W, H), { id: c.id, handle: null })
})

test('tiradores: el centro de figuras radiales mueve la figura entera', () => {
  assert.equal(handleMovesAll('circle', 0), true)
  assert.equal(handleMovesAll('circle', 1), false)
  assert.equal(handleMovesAll('arrow', 0), false)
})

// ---- Telestracion renovada: fundidos, rectas prolongadas, tipos nuevos ----
import { extendLine, fadeFactor, isShown, TRACKABLE_TYPES } from '../../src/atalaya/annotations.js'
import { createAnnotation as mk } from '../../src/atalaya/annotations.js'

test('el dibujo esta al 100 % en el instante en que se crea (video en pausa) y se desvanece al final', () => {
  const a = mk({ type: 'arrow', points: [{ x: 0.1, y: 0.1 }, { x: 0.3, y: 0.2 }], t0: 10, t1: 14 })
  assert.equal(fadeFactor(a, 10), 1)
  assert.equal(fadeFactor(a, 12), 1)
  assert.ok(fadeFactor(a, 13.9) < 1 && fadeFactor(a, 13.9) > 0)
  assert.equal(fadeFactor(a, 14), 0)
  assert.equal(fadeFactor(a, 15), 0)
})

test('el fundido de entrada ocurre justo antes de t0 y fuera de ese margen no se ve', () => {
  const a = mk({ type: 'line', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], t0: 10, t1: 14 })
  assert.ok(isShown(a, 9.95))
  assert.ok(!isShown(a, 9.0))
  assert.ok(fadeFactor(a, 9.9) < fadeFactor(a, 9.99))
})

test('sin fundido (style.fade=false) el dibujo es todo o nada', () => {
  const a = mk({ type: 'line', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], t0: 5, t1: 6, style: { fade: false } })
  assert.equal(fadeFactor(a, 5.9), 1)
  assert.equal(fadeFactor(a, 4.9), 0)
  assert.equal(fadeFactor(a, 6.1), 0)
})

test('extendLine prolonga la recta hasta los bordes del fotograma', () => {
  const [p, q] = extendLine({ x: 100, y: 50 }, { x: 200, y: 50 }, 1000, 500)
  assert.deepEqual([p.x, p.y, q.x, q.y], [0, 50, 1000, 50])
  const [r, s] = extendLine({ x: 400, y: 100 }, { x: 500, y: 200 }, 1000, 500) // diagonal 45 grados
  assert.ok(Math.abs(r.y - (r.x - 300)) < 1e-6 && Math.abs(s.y - (s.x - 300)) < 1e-6)
  assert.ok(Math.abs(s.x - 800) < 1e-6 && Math.abs(s.y - 500) < 1e-6)
})

test('la linea de fuera de juego se selecciona tocando cualquier punto de la recta prolongada', () => {
  const a = mk({ type: 'offside', points: [{ x: 0.4, y: 0.5 }, { x: 0.5, y: 0.5 }], t0: 0, t1: 5 })
  assert.equal(hitTest([a], 1, { x: 900, y: 500 }, 1000, 1000, {})?.id, a.id) // lejos de los puntos, sobre la recta
  assert.equal(hitTest([a], 1, { x: 900, y: 700 }, 1000, 1000, {}), null)
})

test('el aro de jugador es una elipse aplastada: se selecciona dentro, no por encima', () => {
  const a = mk({ type: 'target', points: [{ x: 0.5, y: 0.5 }, { x: 0.55, y: 0.5 }], t0: 0, t1: 5 })
  assert.equal(hitTest([a], 1, { x: 500, y: 500 }, 1000, 1000, {})?.id, a.id)
  assert.equal(hitTest([a], 1, { x: 500, y: 430 }, 1000, 1000, {}), null) // 70 px por encima: fuera del aro (ry ~21 px)
})

test('se pueden seguir marcadores y aros, no zonas ni flechas', () => {
  assert.ok(TRACKABLE_TYPES.has('marker') && TRACKABLE_TYPES.has('target') && TRACKABLE_TYPES.has('spotlight'))
  assert.ok(!TRACKABLE_TYPES.has('rect') && !TRACKABLE_TYPES.has('arrow') && !TRACKABLE_TYPES.has('polygon'))
})

import { moveInStack, wavyPath, hitTest as hit2 } from '../../src/atalaya/annotations.js'
import { sanitizeStyles, makeFavorite, BUILTIN_STYLES } from '../../src/atalaya/teleStyles.js'

test('orden de capas: traer al frente, enviar al fondo, subir y bajar', () => {
  const l = ['a', 'b', 'c', 'd'].map((id) => ({ id }))
  const ids = (x) => x.map((a) => a.id).join('')
  assert.equal(ids(moveInStack(l, 'b', 'front')), 'acdb')
  assert.equal(ids(moveInStack(l, 'c', 'back')), 'cabd')
  assert.equal(ids(moveInStack(l, 'a', 'up')), 'bacd')
  assert.equal(ids(moveInStack(l, 'd', 'up')), 'abcd') // ya esta arriba
  assert.equal(ids(moveInStack(l, 'c', 'down')), 'acbd')
  assert.equal(moveInStack(l, 'zz', 'front'), l)
})

test('lo oculto y lo bloqueado no se selecciona sobre el video', () => {
  const mkLine = (extra) => ({ ...mk({ type: 'line', points: [{ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 }], t0: 0, t1: 5 }), ...extra })
  const pos = { x: 500, y: 500 }
  assert.ok(hit2([mkLine({})], 1, pos, 1000, 1000, {}))
  assert.equal(hit2([mkLine({ hidden: true })], 1, pos, 1000, 1000, {}), null)
  assert.equal(hit2([mkLine({ locked: true })], 1, pos, 1000, 1000, {}), null)
})

test('la linea de conduccion es ondulada: se aleja de la recta pero empieza y acaba en sus puntos', () => {
  const pts = wavyPath({ x: 0, y: 0 }, { x: 200, y: 0 }, 8, 24)
  assert.equal(pts[0].x, 0); assert.ok(Math.abs(pts[0].y) < 1e-9)
  const last = pts[pts.length - 1]
  assert.ok(Math.abs(last.x - 200) < 1e-6 && Math.abs(last.y) < 1e-6)
  assert.ok(Math.max(...pts.map((p) => Math.abs(p.y))) > 6) // llega casi a la amplitud
  assert.ok(Math.max(...pts.map((p) => Math.abs(p.y))) <= 8.0001)
  assert.deepEqual(wavyPath({ x: 5, y: 5 }, { x: 5, y: 5 }, 8, 24).length, 2) // sin longitud: no se rompe
})

test('estilos favoritos: se descarta lo invalido y se limita a valores seguros', () => {
  const ok = sanitizeStyles([
    { name: 'Presión', tool: 'arrow', style: { color: '#ff0000', width: 7, dashed: true, evil: 'x', fontSize: 'grande' } },
    { name: 'sin herramienta', style: { color: '#ffffff' } },
    null,
    { tool: 'marker', style: { color: 'rojo' } },
  ])
  assert.equal(ok.length, 2)
  assert.deepEqual(ok[0].style, { color: '#ff0000', width: 7, dashed: true })
  assert.deepEqual(ok[1].style, {}) // color no valido descartado
  assert.deepEqual(sanitizeStyles('no es una lista'), [])
  const fav = makeFavorite('Mi estilo', 'arrow', { color: '#abcdef', width: 5, label: 'no se guarda', dashed: false })
  assert.equal(fav.style.label, undefined)
  assert.equal(fav.style.width, 5)
  assert.ok(BUILTIN_STYLES.every((b) => b.builtin && b.tool))
})

import { snapEnd } from '../../src/atalaya/annotations.js'
test('Mayus: las lineas se ajustan a multiplos de 45 grados (medidos en pixeles, no en unidades normalizadas)', () => {
  const a = { x: 0.2, y: 0.2 }
  // 1600x900: un arrastre casi horizontal se vuelve horizontal exacto
  const h = snapEnd(a, { x: 0.6, y: 0.2 + 0.01 }, 1600, 900, 'arrow')
  assert.ok(Math.abs(h.y - 0.2) < 1e-9 && h.x > 0.55)
  // casi diagonal: 45 grados reales => dx_px == dy_px
  const d = snapEnd(a, { x: 0.5, y: 0.2 + (300 * 1.1) / 900 }, 1600, 900, 'line')
  assert.ok(Math.abs((d.x - a.x) * 1600 - (d.y - a.y) * 900) < 1e-6)
  // la longitud se conserva
  const raw = Math.hypot(0.3 * 1600, (300 * 1.1))
  assert.ok(Math.abs(Math.hypot((d.x - a.x) * 1600, (d.y - a.y) * 900) - raw) < 1e-6)
})

test('Mayus: rectangulo y elipse se vuelven cuadrados; otras figuras no cambian', () => {
  const a = { x: 0.1, y: 0.1 }
  const r = snapEnd(a, { x: 0.3, y: 0.15 }, 1000, 1000, 'rect')
  assert.ok(Math.abs((r.x - a.x) - (r.y - a.y)) < 1e-9)
  const c = { x: 0.4, y: 0.4 }
  assert.deepEqual(snapEnd(a, c, 1000, 1000, 'circle'), c)
  assert.deepEqual(snapEnd(a, a, 1000, 1000, 'arrow'), a) // sin longitud: no se rompe
})
