// Logica de la linea de tiempo (sin React): escala, carriles por categoria,
// filas para jugadas simultaneas, navegacion entre cortes y ajuste de tramos.

import { eventRange } from './clipRanges.js'
import { categoryOf, codesOf } from './playlists.js'
import { eventPlayerIds, eventZoneLabel, goalZoneRegionLabel, teamName } from './model.js'
import { tacticsSummary } from './tactics.js'

// Separaciones «bonitas» entre marcas de la regla, en segundos
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]

// Marcas de la regla: `major` lleva etiqueta; `minor` es la marca intermedia. Se elige el paso
// mas pequeño que deje al menos `minPx` pixeles entre marcas principales.
export function tickPlan(pxPerSecond, minPx = 84) {
  const major = STEPS.find((s) => s * pxPerSecond >= minPx) || STEPS[STEPS.length - 1]
  const idx = STEPS.indexOf(major)
  const divisors = { 1: 1, 2: 2, 5: 5, 10: 5, 15: 3, 30: 3, 60: 4, 120: 4, 300: 5, 600: 5, 900: 3, 1800: 3, 3600: 4 }
  const minorCount = divisors[major] || 1
  return { major, minor: major / minorCount, index: idx }
}

export function fmtClock(seconds, withTenths = false) {
  const t = Math.max(0, seconds)
  const s = Math.floor(t)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  const base = h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
  return withTenths ? `${base}.${Math.floor((t - s) * 10)}` : base
}

// Marcas visibles entre `from` y `to` segundos.
export function ticksBetween(from, to, plan) {
  const out = []
  const first = Math.floor(from / plan.minor) * plan.minor
  for (let t = first; t <= to + 1e-6; t += plan.minor) {
    if (t < 0) continue
    const isMajor = Math.abs(t / plan.major - Math.round(t / plan.major)) < 1e-6
    out.push({ t: Math.round(t * 1000) / 1000, major: isMajor })
  }
  return out
}

// Reparte en filas los tramos que se solapan en el tiempo (la fila 0 es la de arriba).
// items: [{ start, end }] -> añade `row` y devuelve cuantas filas hacen falta.
export function packRows(items, gap = 0.15) {
  const sorted = [...items].sort((a, b) => a.start - b.start || a.end - b.end)
  const ends = []
  for (const it of sorted) {
    let row = ends.findIndex((e) => e + gap <= it.start)
    if (row < 0) { row = ends.length; ends.push(0) }
    ends[row] = it.end
    it.row = row
  }
  return Math.max(1, ends.length)
}

// Carriles de la linea de tiempo. group=true: un carril por categoria (el boton que la creo),
// en el orden de los paneles; group=false: un unico carril con todas las jugadas.
export function buildLanes(events, panels, { group = true, duration = 0 } = {}) {
  const order = new Map()
  let n = 0
  for (const p of panels || []) for (const b of p.buttons || []) order.set(b.name, n++)
  const make = (key, label, color) => ({ key, label, color, items: [], rows: 1 })
  const lanes = new Map()
  for (const ev of events) {
    const key = group ? categoryOf(ev, panels) : '_todas'
    if (!lanes.has(key)) lanes.set(key, make(key, group ? key : 'Todas las jugadas', ev.color))
    const r = eventRange(ev, duration)
    lanes.get(key).items.push({ ev, start: r.start, end: r.end })
  }
  const list = [...lanes.values()].sort((a, b) => (order.get(a.key) ?? 1e6) - (order.get(b.key) ?? 1e6) || a.label.localeCompare(b.label, 'es'))
  for (const lane of list) lane.rows = packRows(lane.items)
  return list
}

// Jugada anterior / siguiente a un instante, ordenadas por su inicio. `epsilon` evita volver a la misma.
export function adjacentEvent(events, time, dir, duration = 0, epsilon = 0.25) {
  const ranges = events.map((ev) => ({ ev, start: eventRange(ev, duration).start })).sort((a, b) => a.start - b.start)
  if (dir > 0) return ranges.find((r) => r.start > time + epsilon)?.ev || null
  for (let i = ranges.length - 1; i >= 0; i--) if (ranges[i].start < time - epsilon) return ranges[i].ev
  return null
}

// Cambia el inicio o el fin del tramo de una jugada arrastrando su borde (modifica preRoll / postRoll
// y deja intacto el instante marcado). Devuelve el cambio a aplicar o null si no procede.
export function resizeRange(ev, edge, t, duration = 0) {
  const round = (v) => Math.round(v * 10) / 10
  if (edge === 'start') {
    const start = Math.max(0, Math.min(t, ev.time)) // el inicio no pasa del instante marcado
    return { preRoll: Math.max(0, round(ev.time - start)) }
  }
  if (edge === 'end') {
    let end = Math.max(t, ev.time)
    if (duration > 0) end = Math.min(end, duration)
    return { postRoll: Math.max(0, round(end - ev.time)) }
  }
  return null
}

// Zoom: devuelve el nuevo scrollLeft para que el instante bajo el cursor no se mueva.
export function zoomScroll({ scrollLeft, anchorPx, oldWidth, newWidth }) {
  if (!oldWidth) return 0
  const ratio = (scrollLeft + anchorPx) / oldWidth
  return Math.max(0, ratio * newWidth - anchorPx)
}

export const clampZoom = (z) => Math.min(60, Math.max(1, z))

// ---- Informacion contextual de una jugada ----
// Solo datos que existen en el proyecto: lo que falta no se muestra ni se inventa.
export function eventFacts(ev, { panels = [], players = [], teams, duration = 0 } = {}) {
  const r = eventRange(ev, duration)
  const byId = Object.fromEntries(players.map((p) => [p.id, p]))
  const who = eventPlayerIds(ev).map((id) => byId[id]).filter(Boolean)
  const codes = codesOf(ev, panels).filter((c) => c.option).map((c) => ({ group: c.group, option: c.option, color: c.color }))
  const goal = goalZoneRegionLabel(ev.goalZone)
  return {
    title: ev.label,
    category: categoryOf(ev, panels),
    start: r.start,
    end: r.end,
    duration: r.end - r.start,
    mark: ev.time,
    team: ev.team ? teamName(teams, ev.team) : '',
    players: who,
    codes,
    zone: eventZoneLabel(ev) || '',
    goal: goal ? `Portería: ${goal}` : '',
    tactics: tacticsSummary(ev),
    notes: (ev.notes || '').trim(),
  }
}
