import test from 'node:test'
import assert from 'node:assert/strict'
import { NO_ZOOM, ZOOM_MAX, clampView, panBy, toContent, zoomAt, isZoomed } from '../../src/atalaya/viewZoom.js'

const W = 800
const H = 450

test('el zoom deja fijo el punto que hay bajo el cursor', () => {
  const v = zoomAt(NO_ZOOM, 2, 400, 225, W, H)
  assert.equal(v.z, 2)
  // el punto central del contenedor sigue estando bajo el cursor
  const c = toContent(v, 400, 225)
  assert.ok(Math.abs(c.x - 400) < 1e-9 && Math.abs(c.y - 225) < 1e-9)
  const v2 = zoomAt(NO_ZOOM, 3, 100, 60, W, H)
  const c2 = toContent(v2, 100, 60)
  assert.ok(Math.abs(c2.x - 100) < 1e-9 && Math.abs(c2.y - 60) < 1e-9)
})

test('no se puede alejar mas del 100 % ni acercar mas del maximo', () => {
  assert.deepEqual(zoomAt(NO_ZOOM, 0.5, 100, 100, W, H), NO_ZOOM)
  assert.equal(zoomAt(NO_ZOOM, 100, 10, 10, W, H).z, ZOOM_MAX)
  assert.equal(isZoomed(NO_ZOOM), false)
})

test('el desplazamiento nunca deja huecos en los bordes', () => {
  const v = zoomAt(NO_ZOOM, 2, 0, 0, W, H) // zoom hacia la esquina sup. izq.
  assert.deepEqual([v.x, v.y], [0, 0])
  const p = panBy(v, 5000, 5000, W, H)
  assert.deepEqual([p.x, p.y], [0, 0]) // no se sale por arriba/izquierda
  const q = panBy(v, -5000, -5000, W, H)
  assert.deepEqual([q.x, q.y], [W - W * 2, H - H * 2]) // ni por abajo/derecha
})

test('al volver a 100 % se restablece el desplazamiento', () => {
  const z = zoomAt(NO_ZOOM, 3, 500, 300, W, H)
  const back = zoomAt(z, 1 / 3, 500, 300, W, H)
  assert.deepEqual(back, NO_ZOOM)
})

test('las coordenadas normalizadas de un dibujo no dependen del zoom', () => {
  // un punto del fotograma (0.25, 0.5) se ve en pantalla en (view.x + 0.25*W*z, ...) y se recupera igual
  const v = zoomAt(NO_ZOOM, 2.5, 300, 100, W, H)
  const screen = { x: v.x + 0.25 * W * v.z, y: v.y + 0.5 * H * v.z }
  const c = toContent(v, screen.x, screen.y)
  assert.ok(Math.abs(c.x / W - 0.25) < 1e-9 && Math.abs(c.y / H - 0.5) < 1e-9)
})

test('clampView corrige vistas fuera de rango', () => {
  const v = clampView({ z: 2, x: 100, y: -9999 }, W, H)
  assert.deepEqual([v.x, v.y], [0, H - H * 2])
})
