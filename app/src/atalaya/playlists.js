// Listas de reproduccion generadas a partir de las jugadas, por acciones,
// fases del juego, jugadores o zona del campo (18 zonas).
//
// Las listas guardadas son DINAMICAS: guardan el criterio ({dim, value}), no
// los ids de las jugadas, asi que siempre reflejan las jugadas actuales
// (si se etiqueta, borra o corrige una jugada, la lista se actualiza sola).

import { TEAM_KEYS, ZONE_COUNT, codedFields, eventInZone, eventPlayerIds, goalZoneRegionLabel, teamName, zoneIdLabel } from './model.js'

export const DIMENSIONS = [
  { id: 'action', label: 'Acción' },
  { id: 'team', label: 'Equipo' },
  { id: 'code', label: 'Subcategoría' },
  { id: 'phase', label: 'Fase del juego' },
  { id: 'player', label: 'Jugador' },
  { id: 'zone', label: 'Zona (18)' },
  { id: 'goal', label: 'Portería' },
]

// Fase del juego de una jugada: la fase de NPA STATS (ABP, Transición, 5x4...)
// si viene de alli; si no, el panel (fase) en que se etiqueto.
export function phaseOf(ev, panels = []) {
  const npa = ev.tags?.['npa-fase']
  if (npa) return npa
  return panels.find((p) => p.id === ev.panelId)?.name || 'Sin fase'
}

// ---- Subcategorias (grupos de etiquetas del boton con que se codifico la jugada) ----

export const buttonOf = (ev, panels = []) => {
  for (const p of panels) {
    const b = (p.buttons || []).find((x) => x.id === ev.buttonId)
    if (b) return b
  }
  return null
}

// Categoria de una jugada: el nombre de su boton (aunque el corte se haya renombrado). Sin boton, su propio nombre.
export const categoryOf = (ev, panels = []) => buttonOf(ev, panels)?.name || ev.label

const asArray = (v) => (Array.isArray(v) ? v : v ? [v] : [])

// Codigos (subcategorias) de una jugada: [{ key, label, button, group, option, fieldId }].
// key = "Boton|Grupo|Opcion". Una jugada de un boton con subcategorias que
// aun no tiene ninguna elegida cuenta como "sin codificar" (para ir
// completando la codificacion desde la lista).
export function codesOf(ev, panels = []) {
  const button = buttonOf(ev, panels)
  if (!button) return []
  const fields = codedFields(button)
  if (!fields.length) return []
  const out = []
  for (const f of fields) {
    for (const option of asArray(ev.tags?.[f.id])) {
      const label = fields.length === 1 ? `${button.name} › ${option}` : `${button.name} › ${f.label}: ${option}`
      out.push({ key: `${button.name}|${f.label}|${option}`, label, button: button.name, group: f.label, option, fieldId: f.id, color: f.colors?.[option] || null })
    }
  }
  if (!out.length) out.push({ key: `${button.name}||`, label: `${button.name} › sin codificar`, button: button.name, group: '', option: '', fieldId: null })
  return out
}

// Orden en que el usuario definio botones > grupos > opciones
function codeOrder(panels) {
  const order = new Map()
  let n = 0
  for (const p of panels) for (const b of p.buttons) {
    for (const f of codedFields(b)) for (const o of f.options) order.set(`${b.name}|${f.label}|${o}`, n++)
    order.set(`${b.name}||`, n++)
  }
  return order
}

const TEAM_ACTION = /^(.*)[|]team:(a|b)$/

function matches(ev, { dim, value }, ctx) {
  switch (dim) {
    case 'action': {
      const m = TEAM_ACTION.exec(value) // "Corner|team:a" = esa accion SOLO del equipo a
      return m ? categoryOf(ev, ctx.panels) === m[1] && ev.team === m[2] : categoryOf(ev, ctx.panels) === value
    }
    case 'team': return ev.team === value
    case 'code': return codesOf(ev, ctx.panels).some((c) => c.key === value)
    case 'phase': return phaseOf(ev, ctx.panels) === value
    case 'player': return eventPlayerIds(ev).includes(value)
    case 'zone': return eventInZone(ev, Number(value))
    case 'goal': return goalZoneRegionLabel(ev.goalZone) === value
    default: return false
  }
}

export function eventsFor(criteria, events, ctx = {}) {
  return events.filter((e) => matches(e, criteria, ctx)).sort((a, b) => a.time - b.time)
}

const byNumber = (a, b) => (Number(a.number) || 999) - (Number(b.number) || 999)

// Grupos disponibles para una dimension: [{ value, label, count, color? }]
export function groupsFor(dim, events, ctx = {}) {
  const make = (value, label, extra = {}) => ({ value, label, count: eventsFor({ dim, value }, events, ctx).length, ...extra })
  let groups = []
  if (dim === 'action') {
    // con equipos, cada accion se separa por equipo ("Córner · Mi equipo" / "Córner · Rival")
    const seen = new Map()
    events.forEach((e) => {
      const cat = categoryOf(e, ctx.panels)
      const value = e.team ? `${cat}|team:${e.team}` : cat
      if (!seen.has(value)) seen.set(value, { label: e.team ? `${cat} · ${teamName(ctx.teams, e.team)}` : cat, color: e.color })
    })
    groups = [...seen].map(([value, v]) => make(value, v.label, { color: v.color }))
  } else if (dim === 'team') {
    groups = TEAM_KEYS.map((k) => make(k, teamName(ctx.teams, k)))
  } else if (dim === 'code') {
    const agg = new Map()
    for (const e of events) for (const c of codesOf(e, ctx.panels)) {
      const g = agg.get(c.key) || { value: c.key, label: c.label, color: c.color || e.color, count: 0 }
      g.count += 1
      agg.set(c.key, g)
    }
    const order = codeOrder(ctx.panels || [])
    groups = [...agg.values()].sort((a, b) => (order.get(a.value) ?? 1e9) - (order.get(b.value) ?? 1e9))
  } else if (dim === 'phase') {
    groups = [...new Set(events.map((e) => phaseOf(e, ctx.panels)))].map((p) => make(p, p))
  } else if (dim === 'player') {
    const used = new Set(events.flatMap((e) => eventPlayerIds(e)))
    groups = (ctx.players || []).filter((p) => used.has(p.id)).sort(byNumber)
      .map((p) => make(p.id, p.number ? `${p.number} · ${p.name}` : p.name, { player: p }))
  } else if (dim === 'goal') {
    const labels = [...new Set(events.map((e) => goalZoneRegionLabel(e.goalZone)).filter(Boolean))]
    groups = labels.map((l) => make(l, l)).sort((a, b) => b.count - a.count)
  } else if (dim === 'zone') {
    groups = Array.from({ length: ZONE_COUNT }, (_, i) => make(String(i + 1), zoneIdLabel(i + 1)))
  }
  const present = groups.filter((g) => g.count > 0)
  // acciones y fases: las mas frecuentes primero; jugadores (por dorsal) y zonas (por numero) conservan su orden
  return dim === 'action' || dim === 'phase' ? present.sort((a, b) => b.count - a.count) : present
}

export function groupLabel(criteria, ctx = {}) {
  if (criteria.dim === 'code') return criteria.label || criteria.value.split('|').filter(Boolean).join(' › ')
  if (criteria.dim === 'player') {
    const p = (ctx.players || []).find((x) => x.id === criteria.value)
    return p ? (p.number ? `${p.number} · ${p.name}` : p.name) : 'Jugador'
  }
  if (criteria.dim === 'zone') return zoneIdLabel(Number(criteria.value))
  if (criteria.dim === 'team') return teamName(ctx.teams, criteria.value)
  if (criteria.dim === 'action') {
    const m = TEAM_ACTION.exec(criteria.value)
    if (m) return `${m[1]} · ${teamName(ctx.teams, m[2])}`
  }
  return criteria.value
}

export function playlistName(criteria, ctx = {}) {
  const dim = DIMENSIONS.find((d) => d.id === criteria.dim)?.label || ''
  return `${dim}: ${groupLabel(criteria, ctx)}`
}
