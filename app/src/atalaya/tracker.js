// Seguimiento basico de un punto (un jugador, el balon) entre fotogramas, por
// correlacion cruzada normalizada (NCC) de un recorte en escala de grises.
//
// Es un seguidor SIMPLE: busca el recorte inicial alrededor de la ultima posicion
// y va actualizando poco a poco el recorte. Funciona razonablemente con un jugador
// que se distingue de su entorno; puede perderlo si se tapa con otro, sale del
// plano o cambia mucho de aspecto. Cuando la correlacion cae por debajo de un
// umbral se declara PERDIDO y se detiene en vez de inventar una posicion.
// Es logica pura (arrays de gris), sin DOM, para poder probarla en Node.

// RGBA (Uint8ClampedArray) -> gris (Float32Array)
export function toGray(rgba, w, h) {
  const g = new Float32Array(w * h)
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2]
  return g
}

// Recorte cuadrado de lado 2r+1 centrado en (cx, cy); fuera de la imagen se repite el borde.
export function patchAt(gray, w, h, cx, cy, r) {
  const n = 2 * r + 1
  const out = new Float32Array(n * n)
  const x0 = Math.round(cx) - r
  const y0 = Math.round(cy) - r
  for (let y = 0; y < n; y++) {
    const sy = Math.min(h - 1, Math.max(0, y0 + y))
    for (let x = 0; x < n; x++) {
      const sx = Math.min(w - 1, Math.max(0, x0 + x))
      out[y * n + x] = gray[sy * w + sx]
    }
  }
  return out
}

// Pesos gaussianos del recorte: el centro (el objeto) pesa mucho mas que el borde, donde suele
// haber fondo que cambia al moverse el objeto (lineas del campo, publicidad, otros jugadores).
const weightCache = new Map()
function weightsFor(r) {
  if (!weightCache.has(r)) {
    const n = 2 * r + 1
    const w = new Float32Array(n * n)
    const sigma = Math.max(1, r * 0.55)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const d2 = (x - r) * (x - r) + (y - r) * (y - r)
      w[y * n + x] = Math.exp(-d2 / (2 * sigma * sigma))
    }
    weightCache.set(r, w)
  }
  return weightCache.get(r)
}

// Recorte con media ponderada 0 y norma ponderada 1 (null si es plano).
function normalize(p, w) {
  let sw = 0
  let sp = 0
  for (let i = 0; i < p.length; i++) { sw += w[i]; sp += w[i] * p[i] }
  const mean = sp / sw
  const out = new Float32Array(p.length)
  let ss = 0
  for (let i = 0; i < p.length; i++) { out[i] = p[i] - mean; ss += w[i] * out[i] * out[i] }
  const norm = Math.sqrt(ss)
  if (norm < 1e-6) return null
  for (let i = 0; i < out.length; i++) out[i] /= norm
  return out
}

// Mejor posicion del recorte `tpl` (lado 2r+1) en la ventana de busqueda (+-searchR) alrededor de (cx, cy).
// Correlacion cruzada normalizada ponderada: score en [-1, 1].
export function findBest(gray, w, h, tpl, r, cx, cy, searchR) {
  const wt = weightsFor(r)
  const t = normalize(tpl, wt)
  if (!t) return { x: cx, y: cy, score: 0 }
  const n = 2 * r + 1
  let W = 0
  for (let i = 0; i < wt.length; i++) W += wt[i]
  // plantilla ya multiplicada por el peso (para un solo producto por pixel)
  const tw = new Float32Array(t.length)
  for (let i = 0; i < t.length; i++) tw[i] = t[i] * wt[i]
  let best = { x: cx, y: cy, score: -1 }
  const ix = Math.round(cx)
  const iy = Math.round(cy)
  for (let dy = -searchR; dy <= searchR; dy++) {
    const py = iy + dy
    if (py < 0 || py >= h) continue
    for (let dx = -searchR; dx <= searchR; dx++) {
      const px = ix + dx
      if (px < 0 || px >= w) continue
      let sum = 0
      let sq = 0
      let dot = 0
      const x0 = px - r
      const y0 = py - r
      for (let y = 0; y < n; y++) {
        const sy = Math.min(h - 1, Math.max(0, y0 + y))
        const row = sy * w
        for (let x = 0; x < n; x++) {
          const i = y * n + x
          const v = gray[row + Math.min(w - 1, Math.max(0, x0 + x))]
          const wv = wt[i] * v
          sum += wv
          sq += wv * v
          dot += tw[i] * v
        }
      }
      const varSum = sq - (sum * sum) / W
      if (varSum < 1e-3) continue
      const score = dot / Math.sqrt(varSum)
      if (score > best.score) best = { x: px, y: py, score }
    }
  }
  return best
}

// Seguidor con estado. `start` = fotograma inicial (gris) y posicion (x, y) en pixeles.
//   step(gray) -> { x, y, score, lost, held }
//   held = correlacion baja en este paso (oclusion breve): se mantiene la ultima posicion conocida
//          y se busca en una ventana mayor en el siguiente; no se inventa movimiento.
//   lost = mas de `patience` pasos seguidos sin encontrarlo: el seguimiento se detiene.
export function createTracker({ gray, w, h, x, y, r = 14, searchR = 22, minScore = 0.55, adapt = 0.12, patience = 2 }) {
  let tpl = patchAt(gray, w, h, x, y, r)
  let pos = { x, y }
  let misses = 0
  return {
    step(next) {
      const best = findBest(next, w, h, tpl, r, pos.x, pos.y, Math.round(searchR * (1 + misses * 0.6)))
      if (best.score < minScore) {
        misses += 1
        return { x: pos.x, y: pos.y, score: best.score, lost: misses > patience, held: true }
      }
      misses = 0
      pos = { x: best.x, y: best.y }
      // el recorte se va actualizando solo cuando la coincidencia es buena (evita aprender un fondo equivocado)
      if (best.score > 0.8) {
        const cur = patchAt(next, w, h, pos.x, pos.y, r)
        for (let i = 0; i < tpl.length; i++) tpl[i] = tpl[i] * (1 - adapt) + cur[i] * adapt
      }
      return { x: pos.x, y: pos.y, score: best.score, lost: false, held: false }
    },
  }
}

// Fotogramas clave de una anotacion a partir de las muestras del seguimiento.
// samples: [{ t, x, y }] con x, y NORMALIZADOS (0..1); `points` = puntos originales de la
// figura (el punto 0 es el objeto seguido); toda la figura se traslada con el objeto.
export function keyframesFromTrack(points, samples) {
  if (!samples.length) return []
  const a = samples[0]
  return samples.map((s) => ({
    t: s.t,
    points: points.map((p) => ({ x: p.x + (s.x - a.x), y: p.y + (s.y - a.y) })),
  }))
}
