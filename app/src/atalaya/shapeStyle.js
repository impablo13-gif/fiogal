// Geometria y color del "acabado" de las formas de telestracion (sin DOM, para poder probarla):
// colores con transparencia, trayectorias muestreadas, flechas tipo cinta con punta y tramos de guiones.

export function parseHex(c) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim())
  if (!m) return { r: 255, g: 255, b: 255 }
  const n = parseInt(m[1], 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

export function rgba(c, a) {
  const { r, g, b } = parseHex(c)
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`
}

// amt en [-1, 1]: negativo oscurece (mezcla con negro), positivo aclara (mezcla con blanco)
export function shade(c, amt) {
  const { r, g, b } = parseHex(c)
  const t = amt < 0 ? 0 : 255
  const k = Math.abs(Math.max(-1, Math.min(1, amt)))
  const mix = (v) => Math.round(v + (t - v) * k)
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`
}

// ---------- trayectorias ----------

export function quadPointAt(p0, c, p1, u) {
  const a = (1 - u) * (1 - u)
  const b = 2 * (1 - u) * u
  const d = u * u
  return { x: a * p0.x + b * c.x + d * p1.x, y: a * p0.y + b * c.y + d * p1.y }
}

// Camino de una flecha: recto (2 puntos) o curva cuadratica (3 puntos), muestreado en `n` tramos
export function arrowPath(P, curved, n = 48) {
  if (curved && P.length === 3) {
    const out = []
    for (let i = 0; i <= n; i++) out.push(quadPointAt(P[0], P[1], P[2], i / n))
    return out
  }
  return [P[0], P[P.length - 1]]
}

// Camino con puntos a distancia maxima `step` entre si
export function densify(path, step) {
  const out = [path[0]]
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]
    const b = path[i]
    const d = Math.hypot(b.x - a.x, b.y - a.y)
    const parts = Math.max(1, Math.ceil(d / step))
    for (let j = 1; j <= parts; j++) out.push({ x: a.x + ((b.x - a.x) * j) / parts, y: a.y + ((b.y - a.y) * j) / parts })
  }
  return out
}

export function cumulative(path) {
  const cum = [0]
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y))
  return { cum, L: cum[cum.length - 1] }
}

// Punto y tangente (unitaria) a la distancia d a lo largo del camino
export function pointAt(path, cum, d) {
  const L = cum[cum.length - 1]
  const dd = Math.max(0, Math.min(L, d))
  let i = 1
  while (i < cum.length - 1 && cum[i] < dd) i++
  const a = path[i - 1]
  const b = path[i]
  const seg = Math.max(1e-9, cum[i] - cum[i - 1])
  const u = (dd - cum[i - 1]) / seg
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, tx: (b.x - a.x) / len, ty: (b.y - a.y) / len }
}

// ---------- cinta ----------

// Poligono cerrado de un tramo de cinta entre las distancias d0 y d1, con semiancho variable half(d).
export function ribbonSlice(path, cum, d0, d1, half) {
  const steps = Math.max(2, Math.ceil((d1 - d0) / 4))
  const left = []
  const right = []
  for (let i = 0; i <= steps; i++) {
    const d = d0 + ((d1 - d0) * i) / steps
    const p = pointAt(path, cum, d)
    const h = half(d)
    left.push({ x: p.x - p.ty * h, y: p.y + p.tx * h })
    right.push({ x: p.x + p.ty * h, y: p.y - p.tx * h })
  }
  return [...left, ...right.reverse()]
}

// Triangulo de la punta: base ancha centrada en la distancia `at` y vertice en el final del camino
export function arrowHeadTriangle(path, cum, at, headWidth) {
  const base = pointAt(path, cum, at)
  const tip = path[path.length - 1]
  const h = headWidth / 2
  return [
    { x: base.x - base.ty * h, y: base.y + base.tx * h },
    { x: tip.x, y: tip.y },
    { x: base.x + base.ty * h, y: base.y - base.tx * h },
  ]
}

// Rangos [d0, d1] de los guiones de un tramo de longitud `total`; el ultimo se recorta
export function dashRanges(total, dash, gap) {
  const out = []
  if (!(total > 0) || !(dash > 0)) return out
  for (let d = 0; d < total - 1e-6; d += dash + gap) out.push([d, Math.min(total, d + dash)])
  return out
}

// Geometria completa de una flecha tipo cinta: lista de poligonos (cuerpo o guiones + punta)
export function ribbonArrow(path, { wFull, wTail, headLen, headW, dashed = false }) {
  const { cum, L } = cumulative(path)
  if (L < 1) return { polygons: [], L, bodyEnd: 0 }
  const hl = Math.min(headLen, L * 0.5)
  const bodyEnd = Math.max(0.01, L - hl)
  const half = (d) => (wTail + (wFull - wTail) * Math.min(1, d / bodyEnd)) / 2
  const ranges = dashed ? dashRanges(bodyEnd, wFull * 2.4, wFull * 1.4) : [[0, bodyEnd]]
  const polygons = ranges.map(([a, b]) => ribbonSlice(path, cum, a, b, half))
  polygons.push(arrowHeadTriangle(path, cum, bodyEnd, headW))
  return { polygons, L, bodyEnd }
}
