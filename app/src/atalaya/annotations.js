// Anotaciones vectoriales (telestracion) sobre el video.
//
// Todas las coordenadas son NORMALIZADAS al fotograma del video (0..1 en x e
// y), no a pixeles de pantalla: asi un dibujo sigue alineado con el video al
// redimensionar el reproductor o al exportar a la resolucion nativa. Los
// anchos de linea y tamaños se expresan en "unidades" de un fotograma de
// 1000 px de ancho y se escalan con W / FRAME_W.
//
// Una anotacion es visible entre t0 y t1 (segundos de video). Puede ser:
//  - estatica: solo `points`;
//  - animada a mano: `keyframes` [{t, points}] con interpolacion lineal.
// No hay seguimiento automatico de jugadores: todo movimiento lo define el
// usuario con fotogramas clave.

import { uid } from './model.js'
import { arrowPath, densify, ribbonArrow, rgba, shade } from './shapeStyle.js'

export const FRAME_W = 1000

export const DEFAULT_STYLE = {
  color: '#ffd400',
  width: 5,
  opacity: 1,
  dashed: false,
  fill: true,
  fillOpacity: 0.28,
  head: true, // punta de flecha (flecha / linea / trazo)
  curved: false,
  zoom: 2, // lupa
  size: 20, // radio del marcador
  fontSize: 36,
  angle: 30, // semiapertura del cono de vision, en grados
  label: '', // texto dentro del marcador / etiqueta de la figura
  shadow: true, // sombra suave (solo si no hay contorno oscuro)
  fade: true, // aparece y desaparece con un fundido corto
  // Acabado (las anotaciones antiguas, sin estos campos, se dibujan como siempre pero con contorno)
  outline: true, // contorno oscuro bajo el trazo: se lee sobre cualquier fondo
  fillMode: 'auto', // 'auto' (rayado en zonas, degradado en circulos/conos) | 'hatch' | 'gradient' | 'solid'
  arrowStyle: 'ribbon', // 'ribbon' (cinta con sombra de suelo) | 'line' (trazo con punta)
  vertices: true, // puntos en los vertices de las zonas
  beam: false, // haz de luz sobre el aro de jugador
}

// Duracion del fundido de entrada y de salida (segundos)
export const FADE_IN = 0.18
export const FADE_OUT = 0.35

// Opacidad (0..1) de la anotacion en el instante t por el fundido. El dibujo esta al 100 % en
// t0 (asi se ve entero con el video en pausa justo donde se dibujo): el fundido de ENTRADA
// ocurre en los FADE_IN segundos ANTERIORES a t0 y el de SALIDA en los ultimos FADE_OUT antes de t1.
export function fadeFactor(a, t) {
  if (a.style?.fade === false) return t >= a.t0 - 1e-6 && t <= a.t1 + 1e-6 ? 1 : 0
  if (t < a.t0) return Math.max(0, Math.min(1, (t - (a.t0 - FADE_IN)) / FADE_IN))
  const fout = Math.min(FADE_OUT, Math.max(0, (a.t1 - a.t0) / 2))
  if (fout <= 0) return t <= a.t1 + 1e-6 ? 1 : 0
  return Math.max(0, Math.min(1, (a.t1 - t) / fout))
}

// Visible en pantalla en el instante t (incluye el tramo del fundido de entrada)
export const isShown = (a, t) => fadeFactor(a, t) > 0.001

export function createAnnotation({ type, points, style, t0, t1, text = '', eventId = null }) {
  return {
    id: uid(),
    type,
    points,
    style: { ...DEFAULT_STYLE, ...style },
    t0,
    t1,
    text,
    eventId,
    keyframes: [],
  }
}

export const isAnimated = (a) => (a.keyframes?.length || 0) >= 2

const lerp = (a, b, k) => a + (b - a) * k
const coarsePointer = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches
const TARGET_RATIO = 0.42 // alto/ancho del aro de jugador (perspectiva de suelo)

// Puntos de la anotacion en el instante t (interpola entre fotogramas clave).
export function resolvePoints(ann, t) {
  const kfs = ann.keyframes
  if (!kfs || kfs.length === 0) return ann.points
  if (t <= kfs[0].t) return kfs[0].points
  const last = kfs[kfs.length - 1]
  if (t >= last.t) return last.points
  for (let i = 0; i < kfs.length - 1; i++) {
    const k0 = kfs[i]
    const k1 = kfs[i + 1]
    if (t >= k0.t && t <= k1.t) {
      if (k0.points.length !== k1.points.length) return k0.points
      const k = (t - k0.t) / Math.max(1e-6, k1.t - k0.t)
      return k0.points.map((p, j) => ({ x: lerp(p.x, k1.points[j].x, k), y: lerp(p.y, k1.points[j].y, k) }))
    }
  }
  return last.points
}

// Aplica una edicion de puntos en el instante t: en una anotacion animada
// crea/actualiza el fotograma clave de ese instante; en una estatica cambia
// directamente sus puntos.
export function setPointsAt(ann, t, points) {
  if (!ann.keyframes || ann.keyframes.length === 0) return { ...ann, points }
  const kfs = [...ann.keyframes]
  const i = kfs.findIndex((k) => Math.abs(k.t - t) < 0.04)
  if (i >= 0) kfs[i] = { t: kfs[i].t, points }
  else {
    kfs.push({ t, points })
    kfs.sort((a, b) => a.t - b.t)
  }
  return { ...ann, keyframes: kfs }
}

// Convierte una anotacion estatica en animada: fotograma clave inicial en t0
// (posicion base) y otro en `t` con los puntos actuales.
export function addKeyframe(ann, t) {
  const current = resolvePoints(ann, t)
  const base = ann.keyframes?.length ? ann.keyframes : [{ t: ann.t0, points: ann.points }]
  const kfs = [...base]
  const i = kfs.findIndex((k) => Math.abs(k.t - t) < 0.04)
  if (i >= 0) kfs[i] = { t: kfs[i].t, points: current }
  else kfs.push({ t, points: current })
  kfs.sort((a, b) => a.t - b.t)
  return { ...ann, keyframes: kfs }
}

export function removeKeyframe(ann, index) {
  const kfs = ann.keyframes.filter((_, i) => i !== index)
  // con un solo fotograma clave restante deja de ser animada: vuelve a estatica
  if (kfs.length <= 1) return { ...ann, points: kfs[0]?.points || ann.points, keyframes: [] }
  return { ...ann, keyframes: kfs }
}

export const isVisible = (a, t) => t >= a.t0 - 1e-6 && t <= a.t1 + 1e-6

// Tipos cuyo primer punto es el centro: arrastrarlo mueve toda la figura.
const CENTER_TYPES = new Set(['circle', 'ellipse', 'cross', 'spotlight', 'magnifier', 'target'])
// Figuras cuyo punto 0 es el objeto que se puede seguir (jugador, balon...)
export const TRACKABLE_TYPES = new Set(['marker', 'target', 'circle', 'cross', 'spotlight', 'magnifier', 'text'])
export const handleMovesAll = (type, idx) => CENTER_TYPES.has(type) && idx === 0

// Tipos de un unico punto o de forma libre: sin tiradores, se mueven arrastrando el cuerpo.
const NO_HANDLE_TYPES = new Set(['free', 'text', 'marker', 'timer'])
export const hasHandles = (type) => !NO_HANDLE_TYPES.has(type)

export function translatePoints(points, dx, dy) {
  return points.map((p) => ({ x: p.x + dx, y: p.y + dy }))
}

export function fmtTimer(sec) {
  const s = Math.max(0, sec)
  const m = Math.floor(s / 60)
  const r = s - m * 60
  return `${String(m).padStart(2, '0')}:${r.toFixed(1).padStart(4, '0')}`
}

// ---------------------------------------------------------------------------
// Renderizado (un unico renderizador: pantalla interactiva y exportacion)
// ---------------------------------------------------------------------------

function toPx(points, W, H) {
  return points.map((p) => ({ x: p.x * W, y: p.y * H }))
}

function setStroke(ctx, a, k) {
  const s = a.style
  ctx.globalAlpha = s.opacity
  ctx.strokeStyle = s.color
  ctx.fillStyle = s.color
  ctx.lineWidth = Math.max(1, s.width * k)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.setLineDash(s.dashed ? [s.width * k * 2.4, s.width * k * 1.8] : [])
  if (s.shadow !== false && s.outline === false) {
    ctx.shadowColor = 'rgba(0,0,0,0.6)'
    ctx.shadowBlur = 5 * k
    ctx.shadowOffsetY = 1.2 * k
  }
}

// Rotulo con fondo (nombre / dorsal sobre una figura)
function labelPill(ctx, text, x, y, fontPx, color, alpha) {
  ctx.save()
  ctx.shadowColor = 'transparent'
  ctx.globalAlpha = alpha
  ctx.font = `800 ${fontPx}px Inter, system-ui, sans-serif`
  const w = ctx.measureText(text).width + fontPx * 0.9
  const h = fontPx * 1.45
  ctx.fillStyle = 'rgba(12,13,16,0.82)'
  ctx.beginPath()
  ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2)
  ctx.fill()
  ctx.lineWidth = Math.max(1.5, fontPx * 0.12)
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, y + fontPx * 0.04)
  ctx.restore()
}

// Puntos de una linea ondulada de a a b (simbolo de conduccion / regate). amp y wave en pixeles.
export function wavyPath(a, b, amp, wave) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const L = Math.hypot(dx, dy)
  if (L < 1) return [a, b]
  const ux = dx / L
  const uy = dy / L
  const n = Math.max(8, Math.round(L / 2))
  const pts = []
  for (let i = 0; i <= n; i++) {
    const d = (i / n) * L
    // la onda se aplana en los extremos para que empiece y acabe sobre los puntos
    const env = Math.min(1, d / wave, (L - d) / wave)
    const off = Math.sin((d / wave) * Math.PI * 2) * amp * env
    pts.push({ x: a.x + ux * d - uy * off, y: a.y + uy * d + ux * off })
  }
  return pts
}

// Recta por los puntos a y b prolongada hasta los bordes del fotograma [0,W]x[0,H]
export function extendLine(a, b, W, H) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return [a, b]
  let u0 = -Infinity
  let u1 = Infinity
  const clip = (p, q) => { // p*u <= q
    if (Math.abs(p) < 1e-12) return q >= 0
    const r = q / p
    if (p < 0) u0 = Math.max(u0, r)
    else u1 = Math.min(u1, r)
    return true
  }
  const ok = clip(-dx, a.x) && clip(dx, W - a.x) && clip(-dy, a.y) && clip(dy, H - a.y)
  if (!ok || u0 > u1) return [a, b]
  return [{ x: a.x + u0 * dx, y: a.y + u0 * dy }, { x: a.x + u1 * dx, y: a.y + u1 * dy }]
}

function arrowHead(ctx, tip, angle, size) {
  ctx.save()
  ctx.setLineDash([])
  ctx.beginPath()
  ctx.moveTo(tip.x, tip.y)
  ctx.lineTo(tip.x - size * Math.cos(angle - Math.PI / 6), tip.y - size * Math.sin(angle - Math.PI / 6))
  ctx.lineTo(tip.x - size * Math.cos(angle + Math.PI / 6), tip.y - size * Math.sin(angle + Math.PI / 6))
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function quadPoint(p0, c, p1, u) {
  const a = (1 - u) * (1 - u)
  const b = 2 * (1 - u) * u
  const d = u * u
  return { x: a * p0.x + b * c.x + d * p1.x, y: a * p0.y + b * c.y + d * p1.y }
}

// ---------------------------------------------------------------------------
// Acabado de las formas: contorno oscuro (contraste sobre cualquier fondo), rellenos
// rayados / degradados, flechas tipo cinta con sombra de suelo, aros con brillo.
// ---------------------------------------------------------------------------

// Modo de relleno efectivo. Las anotaciones antiguas (sin fillMode) conservan el relleno liso de siempre.
function fillModeOf(a) {
  const m = a.style.fillMode
  if (m === undefined) return 'solid'
  if (m === 'auto') return a.type === 'rect' || a.type === 'polygon' ? 'hatch' : 'gradient'
  return m
}
const hasRibbon = (a) => a.type === 'arrow' && a.style.arrowStyle === 'ribbon'

// Trazo con "bajo contorno" oscuro un poco mas ancho: la linea se lee sobre cesped, pista clara u oscura
function strokeOutlined(ctx, s, k, build) {
  if (s.outline !== false) {
    ctx.save()
    ctx.shadowColor = 'transparent'
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'
    ctx.lineWidth += Math.max(2, 2.6 * k)
    build()
    ctx.stroke()
    ctx.restore()
  }
  build()
  ctx.stroke()
}

function bboxOfPoints(P, pad = 0) {
  const xs = P.map((p) => p.x)
  const ys = P.map((p) => p.y)
  const x = Math.min(...xs) - pad
  const y = Math.min(...ys) - pad
  return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y }
}

// Relleno rayado: franjas diagonales alternas del mismo color (como el cesped segado), dentro del trazado
function hatchFill(ctx, bb, color, k, op) {
  const cx = bb.x + bb.w / 2
  const cy = bb.y + bb.h / 2
  const half = Math.hypot(bb.w, bb.h) / 2 + 4
  const period = 17 * k
  ctx.globalAlpha = op * 0.17
  ctx.fillStyle = color
  ctx.fillRect(bb.x - 2, bb.y - 2, bb.w + 4, bb.h + 4)
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(-Math.PI / 4)
  ctx.fillStyle = color
  ctx.globalAlpha = op * 0.36
  for (let x = -half; x < half; x += period) ctx.fillRect(x, -half, period / 2, 2 * half)
  ctx.restore()
}

// Relleno con degradado suave. geo: { center, rx, ry } (circulos, elipses, aros), { apex, radius } (conos) o solo bbox.
function gradientFill(ctx, a, color, geo, op) {
  ctx.globalAlpha = op
  if (geo.rx) {
    ctx.save()
    ctx.translate(geo.center.x, geo.center.y)
    ctx.scale(1, geo.ry / geo.rx)
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, geo.rx)
    g.addColorStop(0, rgba(color, 0.1))
    g.addColorStop(0.6, rgba(color, 0.24))
    g.addColorStop(1, rgba(color, 0.58))
    ctx.fillStyle = g
    ctx.fillRect(-geo.rx - 2, -geo.rx - 2, 2 * geo.rx + 4, 2 * geo.rx + 4)
    ctx.restore()
  } else if (geo.apex) {
    const g = ctx.createRadialGradient(geo.apex.x, geo.apex.y, 0, geo.apex.x, geo.apex.y, geo.radius)
    g.addColorStop(0, rgba(color, 0.62))
    g.addColorStop(0.7, rgba(color, 0.26))
    g.addColorStop(1, rgba(color, 0.06))
    ctx.fillStyle = g
    ctx.fillRect(geo.bbox.x - 2, geo.bbox.y - 2, geo.bbox.w + 4, geo.bbox.h + 4)
  } else {
    const bb = geo.bbox
    const g = ctx.createLinearGradient(0, bb.y, 0, bb.y + bb.h)
    g.addColorStop(0, rgba(color, 0.4))
    g.addColorStop(1, rgba(color, 0.14))
    ctx.fillStyle = g
    ctx.fillRect(bb.x - 2, bb.y - 2, bb.w + 4, bb.h + 4)
  }
}

// Rellena el trazado actual (build() lo reconstruye) segun el modo de relleno
function paintFill(ctx, a, k, build, geo) {
  const s = a.style
  if (!s.fill) return
  const mode = fillModeOf(a)
  ctx.save()
  ctx.shadowColor = 'transparent'
  build()
  ctx.clip()
  if (mode === 'hatch') hatchFill(ctx, geo.bbox, s.color, k, s.opacity)
  else if (mode === 'gradient') gradientFill(ctx, a, s.color, geo, s.opacity)
  else {
    ctx.globalAlpha = s.opacity * s.fillOpacity
    ctx.fillStyle = s.color
    ctx.fillRect(geo.bbox.x - 2, geo.bbox.y - 2, geo.bbox.w + 4, geo.bbox.h + 4)
  }
  ctx.restore()
}

// Puntitos en los vertices de una zona (como las zonas de Once): marcan donde se puede agarrar
function vertexDots(ctx, s, k, P, r = 3.4) {
  if (s.vertices === false) return
  ctx.save()
  ctx.setLineDash([])
  ctx.shadowColor = 'transparent'
  for (const q of P) {
    ctx.beginPath()
    ctx.arc(q.x, q.y, Math.max(2.5, r * k), 0, Math.PI * 2)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.lineWidth = Math.max(1, 1.3 * k)
    ctx.strokeStyle = 'rgba(0,0,0,0.65)'
    ctx.stroke()
  }
  ctx.restore()
}

// Flecha tipo cinta: cuerpo que se ensancha hacia una punta grande, degradado, borde fino
// y sombra proyectada en el suelo. Con style.dashed el cuerpo se parte en tramos.
function drawRibbonArrow(ctx, a, P, k) {
  const s = a.style
  const path0 = arrowPath(P, s.curved && P.length === 3)
  const path = densify(path0, 5)
  const wFull = Math.max(4, s.width * k * 2.4)
  const geo = ribbonArrow(path, { wFull, wTail: wFull * 0.38, headLen: Math.max(16 * k, wFull * 2.5), headW: wFull * 2.3, dashed: !!s.dashed })
  if (!geo.polygons.length) return
  const build = () => {
    ctx.beginPath()
    for (const poly of geo.polygons) {
      ctx.moveTo(poly[0].x, poly[0].y)
      for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y)
      ctx.closePath()
    }
  }
  const tail = path[0]
  const tip = path[path.length - 1]
  const g = ctx.createLinearGradient(tail.x, tail.y, tip.x, tip.y)
  g.addColorStop(0, shade(s.color, 0.32))
  g.addColorStop(0.55, s.color)
  g.addColorStop(1, shade(s.color, -0.16))
  ctx.save()
  // sombra de suelo: la misma silueta desplazada y difuminada, por debajo
  build()
  ctx.fillStyle = s.color
  ctx.shadowColor = 'rgba(0,0,0,0.5)'
  ctx.shadowBlur = 9 * k
  ctx.shadowOffsetX = 5 * k
  ctx.shadowOffsetY = 10 * k
  ctx.fill()
  ctx.restore()
  ctx.save()
  ctx.shadowColor = 'transparent'
  build()
  ctx.fillStyle = g
  ctx.fill()
  ctx.lineJoin = 'round'
  ctx.lineWidth = Math.max(1, 1.4 * k)
  ctx.strokeStyle = 'rgba(0,0,0,0.42)'
  ctx.stroke()
  ctx.restore()
}

function drawPolylineLike(ctx, a, P, k) {
  const curved = a.type === 'arrow' && a.style.curved && P.length === 3
  let endAngle
  const build = () => {
    ctx.beginPath()
    ctx.moveTo(P[0].x, P[0].y)
    if (curved) {
      ctx.quadraticCurveTo(P[1].x, P[1].y, P[2].x, P[2].y)
    } else if (a.type === 'free' && P.length > 2) {
      for (let i = 1; i < P.length - 1; i++) {
        const mx = (P[i].x + P[i + 1].x) / 2
        const my = (P[i].y + P[i + 1].y) / 2
        ctx.quadraticCurveTo(P[i].x, P[i].y, mx, my)
      }
      ctx.lineTo(P[P.length - 1].x, P[P.length - 1].y)
    } else {
      for (let i = 1; i < P.length; i++) ctx.lineTo(P[i].x, P[i].y)
    }
  }
  const n = P.length
  endAngle = curved ? Math.atan2(P[2].y - P[1].y, P[2].x - P[1].x) : Math.atan2(P[n - 1].y - P[n - 2].y, P[n - 1].x - P[n - 2].x)
  strokeOutlined(ctx, a.style, k, build)
  if (a.style.head && P.length >= 2) {
    const size = Math.max(14 * k, a.style.width * k * 3.4)
    if (a.style.outline !== false) {
      ctx.save()
      ctx.shadowColor = 'transparent'
      ctx.fillStyle = 'rgba(0,0,0,0.5)'
      arrowHead(ctx, P[P.length - 1], endAngle, size + Math.max(3, 3.2 * k))
      ctx.restore()
    }
    arrowHead(ctx, P[P.length - 1], endAngle, size)
  }
}

function drawText(ctx, text, x, y, fontPx, color, alpha) {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.font = `700 ${fontPx}px Inter, system-ui, sans-serif`
  ctx.textBaseline = 'top'
  ctx.lineJoin = 'round'
  const lines = String(text).split('\n')
  lines.forEach((ln, i) => {
    const ly = y + i * fontPx * 1.2
    ctx.lineWidth = Math.max(3, fontPx * 0.22)
    ctx.strokeStyle = 'rgba(0,0,0,0.85)'
    ctx.strokeText(ln, x, ly)
    ctx.fillStyle = color
    ctx.fillText(ln, x, ly)
  })
  ctx.restore()
}

function drawOne(ctx, a, t, W, H, k, video) {
  const pts = resolvePoints(a, t)
  const P = toPx(pts, W, H)
  const s = a.style
  ctx.save()
  setStroke(ctx, a, k)
  switch (a.type) {
    case 'arrow':
      if (hasRibbon(a)) drawRibbonArrow(ctx, a, P, k)
      else drawPolylineLike(ctx, a, P, k)
      break
    case 'line':
    case 'free':
      drawPolylineLike(ctx, a, P, k)
      break
    case 'circle': {
      const r = Math.max(2, Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y))
      const build = () => { ctx.beginPath(); ctx.arc(P[0].x, P[0].y, r, 0, Math.PI * 2) }
      paintFill(ctx, a, k, build, { bbox: { x: P[0].x - r, y: P[0].y - r, w: 2 * r, h: 2 * r }, center: P[0], rx: r, ry: r })
      strokeOutlined(ctx, s, k, build)
      break
    }
    case 'ellipse': {
      const rx = Math.max(2, Math.abs(P[1].x - P[0].x))
      const ry = Math.max(2, Math.abs(P[1].y - P[0].y))
      const build = () => { ctx.beginPath(); ctx.ellipse(P[0].x, P[0].y, rx, ry, 0, 0, Math.PI * 2) }
      paintFill(ctx, a, k, build, { bbox: { x: P[0].x - rx, y: P[0].y - ry, w: 2 * rx, h: 2 * ry }, center: P[0], rx, ry })
      strokeOutlined(ctx, s, k, build)
      break
    }
    case 'target': {
      // aro en el suelo bajo el jugador: elipse aplastada con brillo, doble anillo y (opcional) haz de luz
      const r = Math.max(6, Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y))
      const ry = r * TARGET_RATIO
      if (s.beam) {
        const h = r * 3.4
        const bg = ctx.createLinearGradient(0, P[0].y, 0, P[0].y - h)
        bg.addColorStop(0, rgba(s.color, 0.42))
        bg.addColorStop(1, rgba(s.color, 0))
        ctx.save()
        ctx.shadowColor = 'transparent'
        ctx.fillStyle = bg
        ctx.beginPath()
        ctx.moveTo(P[0].x - r * 0.62, P[0].y)
        ctx.lineTo(P[0].x - r * 0.46, P[0].y - h)
        ctx.lineTo(P[0].x + r * 0.46, P[0].y - h)
        ctx.lineTo(P[0].x + r * 0.62, P[0].y)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
      }
      ctx.save()
      ctx.shadowColor = 'transparent'
      ctx.translate(P[0].x, P[0].y)
      ctx.scale(1, TARGET_RATIO)
      const glow = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.18)
      glow.addColorStop(0, rgba(s.color, 0.05))
      glow.addColorStop(0.62, rgba(s.color, 0.3))
      glow.addColorStop(1, rgba(s.color, 0))
      ctx.fillStyle = glow
      ctx.beginPath()
      ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      const ring = (rx, ryy) => () => { ctx.beginPath(); ctx.ellipse(P[0].x, P[0].y, rx, ryy, 0, 0, Math.PI * 2) }
      ctx.lineWidth = Math.max(1.5, s.width * k * 0.9)
      strokeOutlined(ctx, s, k, ring(r, ry))
      ctx.save()
      ctx.globalAlpha = s.opacity * 0.85
      ctx.lineWidth = Math.max(1, s.width * k * 0.45)
      ring(r * 0.72, ry * 0.72)()
      ctx.stroke()
      ctx.restore()
      if (s.label) labelPill(ctx, s.label, P[0].x, P[0].y - ry - s.fontSize * k * 0.5, Math.max(11, s.fontSize * k * 0.55), s.color, s.opacity)
      break
    }
    case 'offside': {
      const [e0, e1] = extendLine(P[0], P[1], W, H)
      // banda suave bajo la linea (marca el plano del fuera de juego) y linea nitida encima
      ctx.save()
      ctx.shadowColor = 'transparent'
      ctx.globalAlpha = s.opacity * 0.2
      ctx.lineWidth = Math.max(8, s.width * k * 5.5)
      ctx.setLineDash([])
      ctx.beginPath(); ctx.moveTo(e0.x, e0.y); ctx.lineTo(e1.x, e1.y); ctx.stroke()
      ctx.restore()
      strokeOutlined(ctx, s, k, () => { ctx.beginPath(); ctx.moveTo(e0.x, e0.y); ctx.lineTo(e1.x, e1.y) })
      vertexDots(ctx, s, k, P, 3.8)
      if (s.label) labelPill(ctx, s.label, (P[0].x + P[1].x) / 2, (P[0].y + P[1].y) / 2 - s.fontSize * k * 0.7, Math.max(11, s.fontSize * k * 0.5), s.color, s.opacity)
      break
    }
    case 'chain': {
      strokeOutlined(ctx, s, k, () => {
        ctx.beginPath()
        ctx.moveTo(P[0].x, P[0].y)
        for (let i = 1; i < P.length; i++) ctx.lineTo(P[i].x, P[i].y)
      })
      // en cada jugador, un anillo con el color de la linea
      ctx.save()
      ctx.setLineDash([])
      ctx.shadowColor = 'transparent'
      for (const q of P) {
        ctx.beginPath()
        ctx.arc(q.x, q.y, Math.max(4, s.width * k * 1.25), 0, Math.PI * 2)
        ctx.fillStyle = s.color
        ctx.fill()
        ctx.lineWidth = Math.max(1.5, 1.6 * k)
        ctx.strokeStyle = '#ffffff'
        ctx.stroke()
        ctx.lineWidth = Math.max(1, 1.1 * k)
        ctx.strokeStyle = 'rgba(0,0,0,0.55)'
        ctx.beginPath()
        ctx.arc(q.x, q.y, Math.max(4, s.width * k * 1.25) + Math.max(1.5, 1.6 * k) * 0.9, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.restore()
      break
    }
    case 'dribble': {
      const wp = wavyPath(P[0], P[1], Math.max(4, s.width * k * 1.5), Math.max(14, s.width * k * 5))
      strokeOutlined(ctx, s, k, () => {
        ctx.beginPath()
        ctx.moveTo(wp[0].x, wp[0].y)
        for (let i = 1; i < wp.length; i++) ctx.lineTo(wp[i].x, wp[i].y)
      })
      if (s.head) {
        const size = Math.max(14 * k, s.width * k * 3.4)
        const ang = Math.atan2(P[1].y - P[0].y, P[1].x - P[0].x)
        if (s.outline !== false) {
          ctx.save(); ctx.shadowColor = 'transparent'; ctx.fillStyle = 'rgba(0,0,0,0.5)'
          arrowHead(ctx, wp[wp.length - 1], ang, size + Math.max(3, 3.2 * k)); ctx.restore()
        }
        arrowHead(ctx, wp[wp.length - 1], ang, size)
      }
      break
    }
    case 'block': {
      // linea de movimiento que acaba en una barra perpendicular: el simbolo del bloqueo / pantalla
      const ang = Math.atan2(P[1].y - P[0].y, P[1].x - P[0].x)
      const bar = Math.max(12 * k, s.width * k * 3.2)
      strokeOutlined(ctx, s, k, () => {
        ctx.beginPath()
        ctx.moveTo(P[0].x, P[0].y)
        ctx.lineTo(P[1].x, P[1].y)
        ctx.moveTo(P[1].x - Math.sin(ang) * bar, P[1].y + Math.cos(ang) * bar)
        ctx.lineTo(P[1].x + Math.sin(ang) * bar, P[1].y - Math.cos(ang) * bar)
      })
      break
    }
    case 'cross': {
      const r = Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y) * 0.7071
      strokeOutlined(ctx, s, k, () => {
        ctx.beginPath()
        ctx.moveTo(P[0].x - r, P[0].y - r); ctx.lineTo(P[0].x + r, P[0].y + r)
        ctx.moveTo(P[0].x + r, P[0].y - r); ctx.lineTo(P[0].x - r, P[0].y + r)
      })
      break
    }
    case 'marker': {
      // disco de color con brillo, aro blanco y dorsal: se lee sobre cualquier camiseta
      const r = s.size * k
      const g = ctx.createRadialGradient(P[0].x - r * 0.35, P[0].y - r * 0.4, r * 0.1, P[0].x, P[0].y, r)
      g.addColorStop(0, shade(s.color, 0.35))
      g.addColorStop(1, shade(s.color, -0.12))
      ctx.save()
      ctx.shadowColor = 'rgba(0,0,0,0.55)'
      ctx.shadowBlur = 6 * k
      ctx.shadowOffsetY = 2.5 * k
      ctx.beginPath()
      ctx.arc(P[0].x, P[0].y, r, 0, Math.PI * 2)
      ctx.fillStyle = g
      ctx.globalAlpha = s.opacity * 0.95
      ctx.fill()
      ctx.restore()
      ctx.lineWidth = Math.max(2, r * 0.16)
      ctx.strokeStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(P[0].x, P[0].y, r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.lineWidth = Math.max(1, r * 0.08)
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'
      ctx.beginPath()
      ctx.arc(P[0].x, P[0].y, r + Math.max(2, r * 0.16) / 2 + 0.5, 0, Math.PI * 2)
      ctx.stroke()
      if (s.label) {
        ctx.save()
        ctx.shadowColor = 'transparent'
        ctx.globalAlpha = s.opacity
        ctx.font = `800 ${r * 1.05}px Inter, system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.lineJoin = 'round'
        ctx.lineWidth = Math.max(3, r * 0.25)
        ctx.strokeStyle = 'rgba(0,0,0,0.7)'
        ctx.strokeText(s.label, P[0].x, P[0].y + r * 0.05)
        ctx.fillStyle = '#ffffff'
        ctx.fillText(s.label, P[0].x, P[0].y + r * 0.05)
        ctx.restore()
      }
      break
    }
    case 'rect': {
      const x = Math.min(P[0].x, P[1].x)
      const y = Math.min(P[0].y, P[1].y)
      const w = Math.abs(P[1].x - P[0].x)
      const h = Math.abs(P[1].y - P[0].y)
      const build = () => { ctx.beginPath(); ctx.rect(x, y, w, h) }
      paintFill(ctx, a, k, build, { bbox: { x, y, w, h } })
      strokeOutlined(ctx, s, k, build)
      vertexDots(ctx, s, k, [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }])
      break
    }
    case 'polygon': {
      const build = () => {
        ctx.beginPath()
        ctx.moveTo(P[0].x, P[0].y)
        for (let i = 1; i < P.length; i++) ctx.lineTo(P[i].x, P[i].y)
        if (P.length > 2) ctx.closePath()
      }
      if (P.length > 2) paintFill(ctx, a, k, build, { bbox: bboxOfPoints(P) })
      strokeOutlined(ctx, s, k, build)
      vertexDots(ctx, s, k, P)
      break
    }
    case 'cone': {
      const dx = P[1].x - P[0].x
      const dy = P[1].y - P[0].y
      const L = Math.max(2, Math.hypot(dx, dy))
      const ang = Math.atan2(dy, dx)
      const half = (s.angle * Math.PI) / 180
      const build = () => {
        ctx.beginPath()
        ctx.moveTo(P[0].x, P[0].y)
        ctx.arc(P[0].x, P[0].y, L, ang - half, ang + half)
        ctx.closePath()
      }
      paintFill(ctx, a, k, build, { bbox: { x: P[0].x - L, y: P[0].y - L, w: 2 * L, h: 2 * L }, apex: P[0], radius: L })
      strokeOutlined(ctx, s, k, build)
      break
    }
    case 'text': {
      drawText(ctx, a.text || 'Texto', P[0].x, P[0].y, s.fontSize * k, s.color, s.opacity)
      break
    }
    case 'timer': {
      const txt = fmtTimer(t - a.t0)
      const fs = s.fontSize * k
      ctx.font = `800 ${fs}px Inter, system-ui, sans-serif`
      const w = ctx.measureText(txt).width + fs * 0.8
      const h = fs * 1.5
      ctx.globalAlpha = 0.78 * s.opacity
      ctx.fillStyle = '#0c0d10'
      ctx.beginPath()
      ctx.roundRect(P[0].x, P[0].y, w, h, h * 0.25)
      ctx.fill()
      ctx.globalAlpha = s.opacity
      ctx.fillStyle = s.color
      ctx.textBaseline = 'middle'
      ctx.fillText(txt, P[0].x + fs * 0.4, P[0].y + h / 2)
      break
    }
    default:
      break
  }
  ctx.restore()
}

function drawSpotlight(ctx, a, t, W, H) {
  const P = toPx(resolvePoints(a, t), W, H)
  const r = Math.max(4, Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y))
  const g = ctx.createRadialGradient(P[0].x, P[0].y, r * 0.8, P[0].x, P[0].y, r * 1.12)
  const dark = Math.min(0.92, Math.max(0.1, a.style.opacity))
  g.addColorStop(0, 'rgba(0,0,0,0)')
  g.addColorStop(1, `rgba(0,0,0,${dark})`)
  ctx.save()
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  ctx.restore()
}

function drawMagnifier(ctx, a, t, W, H, k, video) {
  const P = toPx(resolvePoints(a, t), W, H)
  const r = Math.max(8, Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y))
  const zoom = Math.max(1.2, a.style.zoom)
  ctx.save()
  if (video && video.readyState >= 2 && video.videoWidth) {
    const sr = r / zoom
    const sx = ((P[0].x - sr) / W) * video.videoWidth
    const sy = ((P[0].y - sr) / H) * video.videoHeight
    const sw = ((2 * sr) / W) * video.videoWidth
    const sh = ((2 * sr) / H) * video.videoHeight
    ctx.beginPath()
    ctx.arc(P[0].x, P[0].y, r, 0, Math.PI * 2)
    ctx.clip()
    try { ctx.drawImage(video, sx, sy, sw, sh, P[0].x - r, P[0].y - r, 2 * r, 2 * r) } catch { /* video aun no decodificado */ }
  }
  ctx.restore()
  ctx.save()
  ctx.globalAlpha = a.style.opacity
  ctx.strokeStyle = a.style.color
  ctx.lineWidth = Math.max(2, a.style.width * k)
  ctx.beginPath()
  ctx.arc(P[0].x, P[0].y, r, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

function drawHandles(ctx, a, t, W, H, dpr) {
  if (!hasHandles(a.type)) {
    // marcador/texto/cronometro/trazo: contorno discontinuo para indicar la seleccion
    const P = toPx(resolvePoints(a, t), W, H)
    const bb = bboxOf(a, P, W / FRAME_W)
    ctx.save()
    ctx.strokeStyle = '#45e9ad'
    ctx.lineWidth = 1.5 * dpr
    ctx.setLineDash([5 * dpr, 4 * dpr])
    ctx.strokeRect(bb.x - 4 * dpr, bb.y - 4 * dpr, bb.w + 8 * dpr, bb.h + 8 * dpr)
    ctx.restore()
    return
  }
  const P = toPx(resolvePoints(a, t), W, H)
  const hs = 5 * dpr
  ctx.save()
  ctx.setLineDash([])
  P.forEach((p) => {
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = '#16171a'
    ctx.lineWidth = 1.5 * dpr
    ctx.beginPath()
    ctx.rect(p.x - hs, p.y - hs, hs * 2, hs * 2)
    ctx.fill()
    ctx.stroke()
  })
  ctx.restore()
}

export function drawAnnotations(ctx, anns, t, W, H, { video = null, selectedId = null, dpr = 1 } = {}) {
  const k = W / FRAME_W
  // el fundido de entrada/salida se aplica como opacidad efectiva (la anotacion original no cambia)
  const faded = (a) => {
    const f = fadeFactor(a, t)
    return f >= 1 ? a : { ...a, style: { ...a.style, opacity: a.style.opacity * f } }
  }
  const visible = anns.filter((a) => !a.hidden).filter((a) => (a.id === selectedId ? isVisible(a, t) : isShown(a, t))).map((a) => (a.id === selectedId ? a : faded(a)))
  visible.filter((a) => a.type === 'spotlight').forEach((a) => drawSpotlight(ctx, a, t, W, H))
  visible.filter((a) => a.type === 'magnifier').forEach((a) => drawMagnifier(ctx, a, t, W, H, k, video))
  visible
    .filter((a) => a.type !== 'spotlight' && a.type !== 'magnifier')
    .forEach((a) => drawOne(ctx, a, t, W, H, k, video))
  const sel = visible.find((a) => a.id === selectedId)
  if (sel && !sel.locked) drawHandles(ctx, sel, t, W, H, dpr)
}

// ---------------------------------------------------------------------------
// Hit-testing
// ---------------------------------------------------------------------------

function distToSegment(p, a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  let u = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2
  u = Math.max(0, Math.min(1, u))
  return Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy))
}

function pointInPolygon(p, poly) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y
    if (yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function bboxOf(a, P, k) {
  const s = a.style
  if (a.type === 'marker') {
    const r = s.size * k
    return { x: P[0].x - r, y: P[0].y - r, w: 2 * r, h: 2 * r }
  }
  if (a.type === 'text') {
    const lines = String(a.text || 'Texto').split('\n')
    const fs = s.fontSize * k
    const w = Math.max(...lines.map((l) => l.length)) * fs * 0.62
    return { x: P[0].x, y: P[0].y, w, h: lines.length * fs * 1.2 }
  }
  if (a.type === 'timer') {
    const fs = s.fontSize * k
    return { x: P[0].x, y: P[0].y, w: fs * 5.2, h: fs * 1.5 }
  }
  const xs = P.map((p) => p.x)
  const ys = P.map((p) => p.y)
  const x = Math.min(...xs), y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

function bodyHit(a, t, pos, W, H, tol) {
  const k = W / FRAME_W
  const P = toPx(resolvePoints(a, t), W, H)
  const s = a.style
  const slack = tol + (s.width * k) * (a.type === 'arrow' && s.arrowStyle === 'ribbon' ? 1.3 : 0.5)
  switch (a.type) {
    case 'arrow':
    case 'line':
    case 'free': {
      if (a.type === 'arrow' && s.curved && P.length === 3) {
        let prev = P[0]
        for (let i = 1; i <= 24; i++) {
          const q = quadPoint(P[0], P[1], P[2], i / 24)
          if (distToSegment(pos, prev, q) <= slack) return true
          prev = q
        }
        return false
      }
      for (let i = 0; i < P.length - 1; i++) if (distToSegment(pos, P[i], P[i + 1]) <= slack) return true
      return false
    }
    case 'circle': {
      const r = Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y)
      const d = Math.hypot(pos.x - P[0].x, pos.y - P[0].y)
      return s.fill ? d <= r + slack : Math.abs(d - r) <= slack
    }
    case 'ellipse': {
      const rx = Math.max(1, Math.abs(P[1].x - P[0].x))
      const ry = Math.max(1, Math.abs(P[1].y - P[0].y))
      const f = Math.hypot((pos.x - P[0].x) / rx, (pos.y - P[0].y) / ry)
      return s.fill ? f <= 1 + slack / Math.min(rx, ry) : Math.abs(f - 1) * Math.min(rx, ry) <= slack
    }
    case 'cross': {
      const r = Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y) * 0.7071
      return distToSegment(pos, { x: P[0].x - r, y: P[0].y - r }, { x: P[0].x + r, y: P[0].y + r }) <= slack ||
        distToSegment(pos, { x: P[0].x + r, y: P[0].y - r }, { x: P[0].x - r, y: P[0].y + r }) <= slack
    }
    case 'target': {
      const rx = Math.max(6, Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y))
      const ry = rx * TARGET_RATIO
      const f = Math.hypot((pos.x - P[0].x) / rx, (pos.y - P[0].y) / ry)
      return f <= 1 + slack / ry
    }
    case 'offside': {
      const [e0, e1] = extendLine(P[0], P[1], W, H)
      return distToSegment(pos, e0, e1) <= slack + 3
    }
    case 'dribble':
    case 'block':
      return distToSegment(pos, P[0], P[1]) <= slack + 3
    case 'chain': {
      for (let i = 0; i < P.length - 1; i++) if (distToSegment(pos, P[i], P[i + 1]) <= slack) return true
      return P.some((q) => Math.hypot(pos.x - q.x, pos.y - q.y) <= slack + 4)
    }
    case 'marker':
      return Math.hypot(pos.x - P[0].x, pos.y - P[0].y) <= s.size * k + slack
    case 'rect': {
      const x = Math.min(P[0].x, P[1].x), y = Math.min(P[0].y, P[1].y)
      const w = Math.abs(P[1].x - P[0].x), h = Math.abs(P[1].y - P[0].y)
      const inside = pos.x >= x - slack && pos.x <= x + w + slack && pos.y >= y - slack && pos.y <= y + h + slack
      if (s.fill) return inside
      const edges = [[{ x, y }, { x: x + w, y }], [{ x: x + w, y }, { x: x + w, y: y + h }], [{ x: x + w, y: y + h }, { x, y: y + h }], [{ x, y: y + h }, { x, y }]]
      return edges.some(([e0, e1]) => distToSegment(pos, e0, e1) <= slack)
    }
    case 'polygon': {
      if (s.fill && P.length > 2 && pointInPolygon(pos, P)) return true
      for (let i = 0; i < P.length; i++) if (distToSegment(pos, P[i], P[(i + 1) % P.length]) <= slack) return true
      return false
    }
    case 'cone': {
      const dx = P[1].x - P[0].x, dy = P[1].y - P[0].y
      const L = Math.hypot(dx, dy)
      const d = Math.hypot(pos.x - P[0].x, pos.y - P[0].y)
      if (d > L + slack) return false
      let diff = Math.atan2(pos.y - P[0].y, pos.x - P[0].x) - Math.atan2(dy, dx)
      while (diff > Math.PI) diff -= 2 * Math.PI
      while (diff < -Math.PI) diff += 2 * Math.PI
      return Math.abs(diff) <= (s.angle * Math.PI) / 180 + 0.05
    }
    case 'spotlight':
    case 'magnifier': {
      const r = Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y)
      const d = Math.hypot(pos.x - P[0].x, pos.y - P[0].y)
      return a.type === 'magnifier' ? d <= r + slack : Math.abs(d - r) <= slack + 6 || d <= tol * 1.5
    }
    case 'text':
    case 'timer': {
      const bb = bboxOf(a, P, k)
      return pos.x >= bb.x - tol && pos.x <= bb.x + bb.w + tol && pos.y >= bb.y - tol && pos.y <= bb.y + bb.h + tol
    }
    default:
      return false
  }
}

// pos en pixeles del canvas. Devuelve {id, handle} (handle = indice de
// tirador si se pincha uno del elemento seleccionado) o null.
export function hitTest(anns, t, pos, W, H, { selectedId = null, dpr = 1 } = {}) {
  const tol = (coarsePointer() ? 16 : 8) * dpr // con el dedo hace falta mas margen para acertar
  anns = anns.filter((a) => !a.hidden && !a.locked) // lo oculto y lo bloqueado no se toca en el lienzo (se gestiona desde la lista)
  const sel = anns.find((a) => a.id === selectedId && isVisible(a, t))
  if (sel && hasHandles(sel.type)) {
    const P = toPx(resolvePoints(sel, t), W, H)
    for (let i = P.length - 1; i >= 0; i--) {
      const hs = (coarsePointer() ? 18 : 9) * dpr
      if (Math.abs(pos.x - P[i].x) <= hs && Math.abs(pos.y - P[i].y) <= hs) return { id: sel.id, handle: i }
    }
  }
  const visible = anns.filter((a) => isVisible(a, t))
  for (let i = visible.length - 1; i >= 0; i--) {
    if (bodyHit(visible[i], t, pos, W, H, tol)) return { id: visible[i].id, handle: null }
  }
  return null
}

// Fotograma anotado a la resolucion nativa del video (PNG).
export function renderFrameCanvas(video, anns, t) {
  const W = video.videoWidth
  const H = video.videoHeight
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  ctx.drawImage(video, 0, 0, W, H)
  drawAnnotations(ctx, anns, t, W, H, { video })
  return canvas
}

// ---------------------------------------------------------------------------
// Orden de capas (el orden del array es el orden de dibujo: el ultimo queda encima)
// ---------------------------------------------------------------------------

export function moveInStack(anns, id, where) {
  const i = anns.findIndex((a) => a.id === id)
  if (i < 0) return anns
  const out = [...anns]
  const [it] = out.splice(i, 1)
  const to = where === 'front' ? out.length : where === 'back' ? 0 : Math.max(0, Math.min(out.length, i + (where === 'up' ? 1 : -1)))
  out.splice(to, 0, it)
  return out
}

// Ajuste con Mayus al dibujar: las lineas / flechas se fijan a multiplos de 45 grados y las
// figuras con caja (rectangulo, elipse) se vuelven cuadradas. a y b son puntos NORMALIZADOS;
// W y H las dimensiones del lienzo en pixeles (el angulo se mide en pixeles, no en unidades normalizadas).
const ANGLE_TYPES = new Set(['arrow', 'line', 'dribble', 'block', 'offside', 'cone', 'chain', 'polygon'])
const SQUARE_TYPES = new Set(['rect', 'ellipse'])
export function snapEnd(a, b, W, H, type) {
  const dx = (b.x - a.x) * W
  const dy = (b.y - a.y) * H
  if (ANGLE_TYPES.has(type)) {
    const len = Math.hypot(dx, dy)
    if (len < 1e-6) return b
    const step = Math.PI / 4
    const ang = Math.round(Math.atan2(dy, dx) / step) * step
    return { x: a.x + (Math.cos(ang) * len) / W, y: a.y + (Math.sin(ang) * len) / H }
  }
  if (SQUARE_TYPES.has(type)) {
    const m = Math.max(Math.abs(dx), Math.abs(dy))
    return { x: a.x + (Math.sign(dx || 1) * m) / W, y: a.y + (Math.sign(dy || 1) * m) / H }
  }
  return b
}
