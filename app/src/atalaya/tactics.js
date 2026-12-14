// Representacion tactica de una jugada: varias zonas del campo, trayectorias,
// puntos sueltos y marcas en la porteria. Vive en `ev.tactics` y AMPLIA (no sustituye) a
// los campos antiguos `ev.zone` (un punto) y `ev.goalZone` (un punto en la porteria), de los
// que dependen los filtros, las listas, las estadisticas y la importacion de NPA STATS:
// `applyTactics` mantiene esos dos campos sincronizados con la primera zona / primer punto.
//
// Coordenadas: porcentaje (0-100) sobre el largo (x, de la porteria propia a la rival) y
// el ancho (y) del campo -- las mismas que ya usaba `ev.zone`. En la porteria, igual que
// `goalZone`: porcentaje relativo al marco (0-100 dentro; fuera de ese rango = fuera).
//
// ev.tactics = {
//   v: 1,
//   view:  { field: true, goal: false },               // que se enseña; independientes
//   zones: [{ id, cell: 1..18, kind }],                  // varias; una por celda
//   paths: [{ id, kind, points: [{x,y}, ...] }],         // trayectorias (2+ puntos)
//   marks: [{ id, kind, x, y }],                         // puntos sueltos (inicio, fin, balon, jugador)
//   goal:  [{ id, x, y }],                               // marcas en la porteria
// }

import { ZONE_COLS, ZONE_LANES, ZONE_COUNT, uid, zoneId } from './model.js'

export const ZONE_KINDS = [
  { id: 'inicio', label: 'Inicio', color: '#30d158' },
  { id: 'fin', label: 'Fin', color: '#ff453a' },
  { id: 'finalizacion', label: 'Finalización', color: '#ff375f' },
  { id: 'presion', label: 'Presión', color: '#ff9f0a' },
  { id: 'libre', label: 'Espacio libre', color: '#64d2ff' },
  { id: 'ocupado', label: 'Ocupada por jugadores', color: '#bf5af2' },
  { id: 'circulacion', label: 'Circulación', color: '#0a84ff' },
  { id: 'otra', label: 'Zona', color: '#a1a1a6' },
]

export const PATH_KINDS = [
  { id: 'pase', label: 'Pase', color: '#ffffff', style: 'dashed', hint: 'Línea discontinua con flecha' },
  { id: 'conduccion', label: 'Conducción', color: '#ffd60a', style: 'wavy', hint: 'Línea ondulada con flecha' },
  { id: 'desplazamiento', label: 'Desplazamiento sin balón', color: '#64d2ff', style: 'dotted', hint: 'Línea de puntos con flecha' },
  { id: 'tiro', label: 'Tiro', color: '#ff453a', style: 'solid', hint: 'Línea gruesa con flecha' },
  { id: 'presion', label: 'Presión / cobertura', color: '#ff9f0a', style: 'solid', hint: 'Línea fina continua con flecha' },
]

export const MARK_KINDS = [
  { id: 'inicio', label: 'Inicio', color: '#30d158' },
  { id: 'fin', label: 'Fin', color: '#ff453a' },
  { id: 'balon', label: 'Balón', color: '#ffd60a' },
  { id: 'jugador', label: 'Jugador', color: '#0a84ff' },
]

const kindIds = (list) => list.map((k) => k.id)
export const zoneKind = (id) => ZONE_KINDS.find((k) => k.id === id) || ZONE_KINDS[ZONE_KINDS.length - 1]
export const pathKind = (id) => PATH_KINDS.find((k) => k.id === id) || PATH_KINDS[0]
export const markKind = (id) => MARK_KINDS.find((k) => k.id === id) || MARK_KINDS[0]

const num = (v) => typeof v === 'number' && Number.isFinite(v)
const clampPct = (v) => Math.min(100, Math.max(0, v))
const round1 = (v) => Math.round(v * 10) / 10

export function cellCenter(cell) {
  const col = Math.floor((cell - 1) / ZONE_LANES)
  const lane = (cell - 1) % ZONE_LANES
  return { x: round1(((col + 0.5) / ZONE_COLS) * 100), y: round1(((lane + 0.5) / ZONE_LANES) * 100) }
}

export function emptyTactics(view = { field: true, goal: false }) {
  return { v: 1, view: { field: !!view.field, goal: !!view.goal }, zones: [], paths: [], marks: [], goal: [] }
}

// Valida y limpia lo que venga guardado (proyectos antiguos, datos dañados): nunca lanza.
export function sanitizeTactics(t) {
  const base = emptyTactics()
  if (!t || typeof t !== 'object') return base
  const view = t.view && typeof t.view === 'object' ? { field: t.view.field !== false, goal: !!t.view.goal } : base.view
  const seenCells = new Set()
  const zones = (Array.isArray(t.zones) ? t.zones : [])
    .filter((z) => z && Number.isInteger(z.cell) && z.cell >= 1 && z.cell <= ZONE_COUNT && !seenCells.has(z.cell) && seenCells.add(z.cell))
    .map((z) => ({ id: z.id || uid(), cell: z.cell, kind: kindIds(ZONE_KINDS).includes(z.kind) ? z.kind : 'otra' }))
  const paths = (Array.isArray(t.paths) ? t.paths : [])
    .map((p) => ({
      id: p?.id || uid(),
      kind: kindIds(PATH_KINDS).includes(p?.kind) ? p.kind : 'pase',
      points: (Array.isArray(p?.points) ? p.points : []).filter((q) => q && num(q.x) && num(q.y)).map((q) => ({ x: round1(clampPct(q.x)), y: round1(clampPct(q.y)) })),
    }))
    .filter((p) => p.points.length >= 2)
  const marks = (Array.isArray(t.marks) ? t.marks : [])
    .filter((m) => m && num(m.x) && num(m.y))
    .map((m) => ({ id: m.id || uid(), kind: kindIds(MARK_KINDS).includes(m.kind) ? m.kind : 'inicio', x: round1(clampPct(m.x)), y: round1(clampPct(m.y)) }))
  const goal = (Array.isArray(t.goal) ? t.goal : [])
    .filter((g) => g && num(g.x) && num(g.y))
    .map((g) => ({ id: g.id || uid(), x: Math.round(Math.min(150, Math.max(-50, g.x))), y: Math.round(Math.min(150, Math.max(-50, g.y))) }))
  return { v: 1, view, zones, paths, marks, goal }
}

export const tacticsCount = (t) => (t ? t.zones.length + t.paths.length + t.marks.length + t.goal.length : 0)
export const hasTactics = (t) => tacticsCount(t) > 0

// Representacion de una jugada para editarla o mostrarla. Si la jugada solo tiene la zona /
// porteria antiguas (un punto cada una), se ven como una zona y una marca: nada se pierde ni se inventa.
export function tacticsOf(ev, { goalDefault = false } = {}) {
  if (ev?.tactics) {
    const t = sanitizeTactics(ev.tactics)
    return t
  }
  const t = emptyTactics({ field: true, goal: goalDefault || !!ev?.goalZone })
  if (ev?.zone && num(ev.zone.x) && num(ev.zone.y)) t.zones = [{ id: 'legacy-zone', cell: zoneId(ev.zone), kind: 'otra' }]
  if (ev?.goalZone && num(ev.goalZone.x) && num(ev.goalZone.y)) t.goal = [{ id: 'legacy-goal', x: ev.goalZone.x, y: ev.goalZone.y }]
  return t
}

// Celdas de campo (1..18) que ocupa la jugada segun su representacion tactica (no la zona antigua).
export const tacticsCells = (ev) => (ev?.tactics ? sanitizeTactics(ev.tactics).zones.map((z) => z.cell) : [])

// Guarda `t` en la jugada y mantiene sincronizados los campos antiguos:
//  - zone       = centro de la primera zona (si ya era esa celda, se conserva el punto original)
//  - goalZone   = primera marca de la porteria
// Si la representacion queda vacia se elimina `tactics` (la jugada no arrastra datos vacios).
export function applyTactics(ev, t) {
  const clean = sanitizeTactics(t)
  const next = { ...ev }
  const first = clean.zones[0]
  if (!first) {
    next.zone = null
    next.zoneCoarse = false
  } else if (!ev.zone || zoneId(ev.zone) !== first.cell) {
    next.zone = cellCenter(first.cell)
    next.zoneCoarse = false
  }
  const g = clean.goal[0]
  if (!g) next.goalZone = null
  else if (!ev.goalZone || ev.goalZone.x !== g.x || ev.goalZone.y !== g.y) next.goalZone = { x: g.x, y: g.y }
  if (!hasTactics(clean)) delete next.tactics
  else next.tactics = clean
  return next
}

// La zona de la porteria cambia desde otro sitio (barra rapida de codificacion): la representacion sigue al dia.
export function withGoalZone(ev, zone) {
  const next = { ...ev, goalZone: zone }
  if (!ev.tactics) return next
  const t = sanitizeTactics(ev.tactics)
  const rest = t.goal.slice(1)
  return { ...next, tactics: { ...t, view: zone ? { ...t.view, goal: true } : t.view, goal: zone ? [{ id: t.goal[0]?.id || uid(), x: zone.x, y: zone.y }, ...rest] : rest } }
}

// ---- Operaciones (puras: devuelven una representacion nueva) ----

// Una zona por celda. Pulsar una celda con la misma clase la quita; con otra clase, la cambia.
export function toggleZone(t, cell, kind) {
  const cur = t.zones.find((z) => z.cell === cell)
  if (cur && cur.kind === kind) return { ...t, zones: t.zones.filter((z) => z.cell !== cell) }
  if (cur) return { ...t, zones: t.zones.map((z) => (z.cell === cell ? { ...z, kind } : z)) }
  return { ...t, zones: [...t.zones, { id: uid(), cell, kind }] }
}

export function addPath(t, kind, points) {
  const pts = points.map((q) => ({ x: round1(clampPct(q.x)), y: round1(clampPct(q.y)) }))
  if (pts.length < 2) return t
  return { ...t, paths: [...t.paths, { id: uid(), kind, points: pts }] }
}

export function addMark(t, kind, point) {
  return { ...t, marks: [...t.marks, { id: uid(), kind, x: round1(clampPct(point.x)), y: round1(clampPct(point.y)) }] }
}

export function addGoalPoint(t, point) {
  return { ...t, goal: [...t.goal, { id: uid(), x: Math.round(point.x), y: Math.round(point.y) }] }
}

// Quita un elemento (zona, trayectoria, marca o punto de porteria) por su id.
export function removeItem(t, id) {
  return {
    ...t,
    zones: t.zones.filter((z) => z.id !== id),
    paths: t.paths.filter((p) => p.id !== id),
    marks: t.marks.filter((m) => m.id !== id),
    goal: t.goal.filter((g) => g.id !== id),
  }
}

export function setItemKind(t, id, kind) {
  return {
    ...t,
    zones: t.zones.map((z) => (z.id === id && kindIds(ZONE_KINDS).includes(kind) ? { ...z, kind } : z)),
    paths: t.paths.map((p) => (p.id === id && kindIds(PATH_KINDS).includes(kind) ? { ...p, kind } : p)),
    marks: t.marks.map((m) => (m.id === id && kindIds(MARK_KINDS).includes(kind) ? { ...m, kind } : m)),
  }
}

// Mueve un vertice de una trayectoria.
export function movePathPoint(t, pathId, index, point) {
  return {
    ...t,
    paths: t.paths.map((p) => (p.id === pathId ? { ...p, points: p.points.map((q, i) => (i === index ? { x: round1(clampPct(point.x)), y: round1(clampPct(point.y)) } : q)) } : p)),
  }
}

// Desplaza una trayectoria entera sin sacarla del campo (el desplazamiento se recorta para conservar su forma).
export function movePath(t, pathId, dx, dy) {
  return {
    ...t,
    paths: t.paths.map((p) => {
      if (p.id !== pathId) return p
      const minX = Math.min(...p.points.map((q) => q.x))
      const maxX = Math.max(...p.points.map((q) => q.x))
      const minY = Math.min(...p.points.map((q) => q.y))
      const maxY = Math.max(...p.points.map((q) => q.y))
      const ddx = Math.min(100 - maxX, Math.max(-minX, dx))
      const ddy = Math.min(100 - maxY, Math.max(-minY, dy))
      return { ...p, points: p.points.map((q) => ({ x: round1(q.x + ddx), y: round1(q.y + ddy) })) }
    }),
  }
}

export function moveMark(t, id, point) {
  return { ...t, marks: t.marks.map((m) => (m.id === id ? { ...m, x: round1(clampPct(point.x)), y: round1(clampPct(point.y)) } : m)) }
}

export function moveGoalPoint(t, id, point) {
  return { ...t, goal: t.goal.map((g) => (g.id === id ? { ...g, x: Math.round(point.x), y: Math.round(point.y) } : g)) }
}

export function clearTactics(t) {
  return { ...t, zones: [], paths: [], marks: [], goal: [] }
}

// Texto corto para listas y avisos: «2 zonas · 1 trayectoria».
export function tacticsSummary(ev) {
  const t = ev?.tactics ? sanitizeTactics(ev.tactics) : null
  if (!t || !hasTactics(t)) return ''
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
  return [
    t.zones.length && plural(t.zones.length, 'zona', 'zonas'),
    t.paths.length && plural(t.paths.length, 'trayectoria', 'trayectorias'),
    t.marks.length && plural(t.marks.length, 'punto', 'puntos'),
    t.goal.length && plural(t.goal.length, 'marca en portería', 'marcas en portería'),
  ].filter(Boolean).join(' · ')
}

// Etiquetas de las zonas (para el indice CSV y las listas).
export function tacticsZoneLabels(ev, labelOf) {
  return tacticsCells(ev).map((c) => labelOf(c))
}
