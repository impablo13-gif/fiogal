import test from 'node:test'
import assert from 'node:assert/strict'
import { createTracker, keyframesFromTrack, toGray } from '../../src/atalaya/tracker.js'

// Datos SINTETICOS: fondo con textura pseudoaleatoria y un "jugador" (bloque texturado) que se mueve.
const W = 240
const H = 140
function rng(seed) { let s = seed; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }
const bg = (() => { const r = rng(7); const a = new Float32Array(W * H); for (let i = 0; i < a.length; i++) a[i] = 90 + r() * 60; return a })()
const sprite = (() => { const r = rng(99); const w = 18; const h = 26; const a = new Float32Array(w * h); for (let i = 0; i < a.length; i++) a[i] = 20 + r() * 215; return { a, w, h } })()

function frame(cx, cy, { hide = false, pan = 0 } = {}) {
  const g = new Float32Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = bg[y * W + ((x + pan + W * 10) % W)]
  if (!hide) {
    for (let y = 0; y < sprite.h; y++) for (let x = 0; x < sprite.w; x++) {
      const px = Math.round(cx) - 9 + x
      const py = Math.round(cy) - 13 + y
      if (px >= 0 && px < W && py >= 0 && py < H) g[py * W + px] = sprite.a[y * sprite.w + x]
    }
  }
  return g
}

test('sigue a un objeto que se mueve con error de pocos pixeles', () => {
  const tr = createTracker({ gray: frame(60, 70), w: W, h: H, x: 60, y: 70 })
  let maxErr = 0
  for (let i = 1; i <= 60; i++) {
    const cx = 60 + i * 2.5
    const cy = 70 + Math.sin(i / 8) * 18
    const res = tr.step(frame(cx, cy))
    assert.equal(res.lost, false, `perdido en el paso ${i}`)
    maxErr = Math.max(maxErr, Math.hypot(res.x - cx, res.y - cy))
  }
  assert.ok(maxErr <= 1.5, `error maximo ${maxErr.toFixed(2)} px`)
})

test('declara perdido (y no inventa posicion) si el objeto desaparece de forma duradera', () => {
  const tr = createTracker({ gray: frame(100, 70), w: W, h: H, x: 100, y: 70 })
  const ok = tr.step(frame(104, 70))
  assert.equal(ok.lost, false)
  const results = [1, 2, 3, 4].map(() => tr.step(frame(108, 70, { hide: true })))
  assert.equal(results[0].held, true) // primeros pasos: mantiene la ultima posicion
  assert.equal(results[0].lost, false)
  assert.equal(results[3].lost, true) // al superar la paciencia se detiene
  assert.ok(results.every((r) => r.x === ok.x && r.y === ok.y)) // nunca inventa un movimiento
})

test('tolera una oclusion breve y recupera al objeto cuando reaparece', () => {
  const tr = createTracker({ gray: frame(60, 70), w: W, h: H, x: 60, y: 70 })
  for (let i = 1; i <= 5; i++) assert.equal(tr.step(frame(60 + i * 3, 70)).lost, false)
  const hidden = [6, 7].map((i) => tr.step(frame(60 + i * 3, 70, { hide: true })))
  assert.ok(hidden.every((r) => r.held && !r.lost))
  const back = tr.step(frame(60 + 8 * 3, 70))
  assert.equal(back.held, false)
  assert.ok(Math.hypot(back.x - 84, back.y - 70) <= 1.5)
})

test('tolera un pequeno cambio de brillo global', () => {
  const tr = createTracker({ gray: frame(80, 60), w: W, h: H, x: 80, y: 60 })
  const f = frame(90, 64)
  for (let i = 0; i < f.length; i++) f[i] = Math.min(255, f[i] * 0.85 + 12)
  const res = tr.step(f)
  assert.equal(res.lost, false)
  assert.ok(Math.hypot(res.x - 90, res.y - 64) <= 1.5)
})

test('toGray convierte RGBA con las ponderaciones de luminancia', () => {
  const g = toGray(new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]), 3, 1)
  assert.deepEqual([...g].map((v) => Math.round(v)), [76, 150, 29])
})

test('keyframesFromTrack traslada toda la figura con el objeto', () => {
  const pts = [{ x: 0.5, y: 0.5 }, { x: 0.54, y: 0.5 }]
  const kfs = keyframesFromTrack(pts, [{ t: 1, x: 0.5, y: 0.5 }, { t: 2, x: 0.6, y: 0.55 }])
  assert.equal(kfs.length, 2)
  assert.deepEqual(kfs[0].points, pts)
  assert.ok(Math.abs(kfs[1].points[0].x - 0.6) < 1e-9 && Math.abs(kfs[1].points[1].x - 0.64) < 1e-9)
  assert.ok(Math.abs(kfs[1].points[1].y - 0.55) < 1e-9)
  assert.deepEqual(keyframesFromTrack(pts, []), [])
})

test('sigue a un objeto cuando cruza un borde fuerte del fondo (el recorte lleva fondo)', () => {
  // fondo plano con un salto brusco de brillo en x=120 (como la linea entre dos zonas de color)
  const edgeFrame = (cx, cy) => {
    const g = new Float32Array(W * H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = x < 120 ? 225 : 30
    for (let y = 0; y < sprite.h; y++) for (let x = 0; x < sprite.w; x++) {
      const px = Math.round(cx) - 9 + x
      const py = Math.round(cy) - 13 + y
      if (px >= 0 && px < W && py >= 0 && py < H) g[py * W + px] = sprite.a[y * sprite.w + x]
    }
    return g
  }
  // el recorte (r=9 -> 19x19) queda dentro del objeto (18x26): asi no arrastra fondo
  const tr = createTracker({ gray: edgeFrame(80, 70), w: W, h: H, x: 80, y: 70, r: 9 })
  let maxErr = 0
  for (let i = 1; i <= 30; i++) {
    const cx = 80 + i * 3
    const res = tr.step(edgeFrame(cx, 70))
    assert.equal(res.lost, false, `perdido cruzando el borde, paso ${i} (x=${cx})`)
    maxErr = Math.max(maxErr, Math.hypot(res.x - cx, res.y - 70))
  }
  assert.ok(maxErr <= 2, `error maximo ${maxErr.toFixed(2)} px`)
})

import { patchRadius } from '../../src/atalaya/trackRunner.js'
test('el recorte se adapta al tamano de la figura y se queda dentro de unos limites', () => {
  assert.equal(patchRadius('player', 0), 8) // sin tamano conocido: valor por defecto
  assert.equal(patchRadius('player', 9.6), 8) // marcador de tamano 20
  assert.equal(patchRadius('player', 40), 10) // un aro enorme no hace el recorte enorme
  assert.equal(patchRadius('ball', 3), 4) // minimo
  assert.ok(patchRadius('group', 30) > patchRadius('player', 30))
})
