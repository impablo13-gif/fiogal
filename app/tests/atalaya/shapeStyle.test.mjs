import test from 'node:test'
import assert from 'node:assert/strict'
import { arrowHeadTriangle, arrowPath, cumulative, dashRanges, densify, parseHex, pointAt, ribbonArrow, ribbonSlice, rgba, shade } from '../../src/atalaya/shapeStyle.js'

test('colores: parseo, transparencia y mezcla con blanco / negro', () => {
  assert.deepEqual(parseHex('#ffd400'), { r: 255, g: 212, b: 0 })
  assert.deepEqual(parseHex('nada'), { r: 255, g: 255, b: 255 })
  assert.equal(rgba('#ff0000', 0.5), 'rgba(255,0,0,0.5)')
  assert.equal(rgba('#ff0000', 9), 'rgba(255,0,0,1)')
  assert.equal(shade('#808080', 1), 'rgb(255,255,255)')
  assert.equal(shade('#808080', -1), 'rgb(0,0,0)')
  assert.equal(shade('#102030', 0), 'rgb(16,32,48)')
})

test('el camino de una flecha curva pasa por los extremos y se abomba hacia el punto de control', () => {
  const P = [{ x: 0, y: 0 }, { x: 50, y: -80 }, { x: 100, y: 0 }]
  const path = arrowPath(P, true, 40)
  assert.deepEqual(path[0], P[0])
  assert.ok(Math.abs(path[path.length - 1].x - 100) < 1e-9)
  assert.ok(Math.min(...path.map((p) => p.y)) < -35) // la curva sube
  assert.equal(arrowPath([P[0], P[2]], false).length, 2) // recta: solo los extremos
})

test('densify respeta la separacion maxima y cumulative suma bien la longitud', () => {
  const d = densify([{ x: 0, y: 0 }, { x: 100, y: 0 }], 6)
  assert.ok(d.length >= 17)
  const { cum, L } = cumulative(d)
  assert.ok(Math.abs(L - 100) < 1e-9)
  assert.ok(cum.every((v, i) => i === 0 || v - cum[i - 1] <= 6 + 1e-9))
  const p = pointAt(d, cum, 50)
  assert.ok(Math.abs(p.x - 50) < 1e-9 && Math.abs(p.tx - 1) < 1e-9 && Math.abs(p.ty) < 1e-9)
})

test('la cinta es mas estrecha en la cola y mas ancha cerca de la punta', () => {
  const path = densify([{ x: 0, y: 0 }, { x: 200, y: 0 }], 4)
  const { cum } = cumulative(path)
  const poly = ribbonSlice(path, cum, 0, 150, (d) => (4 + (20 - 4) * (d / 150)) / 2)
  const widthAt = (x) => {
    const ys = poly.filter((p) => Math.abs(p.x - x) < 2).map((p) => p.y)
    return Math.max(...ys) - Math.min(...ys)
  }
  assert.ok(widthAt(4) < widthAt(145))
  assert.ok(Math.abs(widthAt(145) - 20) < 2)
})

test('la punta es un triangulo con el vertice en el final del camino y la base mas ancha que el cuerpo', () => {
  const path = densify([{ x: 0, y: 0 }, { x: 100, y: 0 }], 4)
  const { cum } = cumulative(path)
  const tri = arrowHeadTriangle(path, cum, 80, 40)
  assert.deepEqual(tri[1], { x: 100, y: 0 })
  assert.ok(Math.abs(tri[0].x - 80) < 1e-9 && Math.abs(tri[0].y - 20) < 1e-9)
  assert.ok(Math.abs(tri[2].y + 20) < 1e-9)
})

test('dashRanges reparte guiones y recorta el ultimo', () => {
  const r = dashRanges(11, 3, 2)
  assert.deepEqual(r, [[0, 3], [5, 8], [10, 11]])
  assert.deepEqual(dashRanges(0, 3, 2), [])
})

test('ribbonArrow: cuerpo continuo + punta, o guiones + punta; sin longitud no genera nada', () => {
  const path = densify([{ x: 0, y: 0 }, { x: 300, y: 0 }], 4)
  const solid = ribbonArrow(path, { wFull: 14, wTail: 5, headLen: 40, headW: 34 })
  assert.equal(solid.polygons.length, 2) // cuerpo + punta
  assert.ok(Math.abs(solid.bodyEnd - 260) < 1e-6)
  const dashed = ribbonArrow(path, { wFull: 14, wTail: 5, headLen: 40, headW: 34, dashed: true })
  assert.ok(dashed.polygons.length > 3)
  assert.deepEqual(ribbonArrow([{ x: 5, y: 5 }, { x: 5, y: 5 }], { wFull: 14, wTail: 5, headLen: 40, headW: 34 }).polygons, [])
  // una flecha muy corta recorta la punta a la mitad para no taparse a si misma
  const short = ribbonArrow(densify([{ x: 0, y: 0 }, { x: 30, y: 0 }], 4), { wFull: 14, wTail: 5, headLen: 40, headW: 34 })
  assert.ok(Math.abs(short.bodyEnd - 15) < 1e-6)
})
