// Importacion de estadisticas de NPA STATS y sincronizacion con el video.
//
// Formatos REALES que lee este modulo (verificados contra los archivos
// generados por la app npa-stats, no inventados):
//  - "npa-stats-copia" (copia de seguridad completa): { formato, version,
//    datos: { "matches:<equipo>:<fecha ISO>": "<JSON del partido>", ... } }
//  - "npa-stats-partido" (exportacion de un partido): { formato, version,
//    equipo, partido: {...} }   <- solo incluye goalEvents, no faltas/tiros
// El registro de un partido trae eventos con:
//  - goalEvents:       { id, type:'for'|'against', authorId/Name, assistId/Name,
//                        phase, zone, half, remaining, onCourt }
//  - disciplineEvents: { id, type:'fouls'|'foulsReceived'|'yellow'|'red',
//                        playerId/Name/Number, half, remaining, zone }
//  - zonedEvents:      { id, key:'turnovers'|'recoveries'|'shotsOn'|'shotsOff'|
//                        'shotsPost', playerId/Name/Number, zone, half, remaining }
// `remaining` son los segundos RESTANTES de la parte en el reloj del partido
// (cuenta atras). NPA STATS NO guarda el instante del video: la relacion
// reloj -> video se establece con una sincronizacion manual (ver mapToVideoTime).

import { FOTOS_PERMITIDAS } from './privacidad.js'
import { uid } from './model.js'

const OT_HALF_MIN = 3 // minutos de cada parte de prorroga (igual que npa-stats)

// Cada tipo de evento de NPA STATS (clave de origen) se importa como UN boton de
// Atalaya con su subcategoria: p. ej. tiro a puerta / fuera / al palo / gol
// son el boton "Tiro" con Resultado = A puerta / Fuera / Al palo / Gol.
const SHOT_OPTS = ['Gol', 'A puerta', 'Al palo', 'Fuera']
export const NPA_BUTTONS = {
  Tiro: { color: '#1f6fe0', group: { id: 'npa-tiro-resultado', label: 'Resultado', options: SHOT_OPTS } },
  'Gol en contra': { color: '#e3241a' },
  Pérdida: { color: '#ff8a3d' },
  Recuperación: { color: '#2ec4c0' },
  Falta: { color: '#e91e8c', group: { id: 'npa-falta-tipo', label: 'Tipo', options: ['Cometida', 'Recibida'] } },
  Tarjeta: { color: '#f2d200', group: { id: 'npa-tarjeta-color', label: 'Color', options: ['Amarilla', 'Roja'] } },
}
const npaButtonId = (name) => `npa-btn-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

export const NPA_CATEGORIES = {
  goalFor: { button: 'Tiro', option: 'Gol' },
  shotsOn: { button: 'Tiro', option: 'A puerta' },
  shotsPost: { button: 'Tiro', option: 'Al palo' },
  shotsOff: { button: 'Tiro', option: 'Fuera' },
  goalAgainst: { button: 'Gol en contra' },
  turnovers: { button: 'Pérdida' },
  recoveries: { button: 'Recuperación' },
  fouls: { button: 'Falta', option: 'Cometida' },
  foulsReceived: { button: 'Falta', option: 'Recibida' },
  yellow: { button: 'Tarjeta', option: 'Amarilla' },
  red: { button: 'Tarjeta', option: 'Roja' },
}
for (const c of Object.values(NPA_CATEGORIES)) {
  c.label = c.option ? `${c.button} › ${c.option}` : c.button
  c.color = NPA_BUTTONS[c.button].color
  c.hotkey = ''
}

// Zonas 3x3 de NPA STATS -> coordenadas de la pista de Atalaya
// (x = largo: defensa->ataque; y = ancho: izquierda->derecha).
const ZONE_ROW = { def: 0, medio: 1, ataque: 2 }
const ZONE_COL = { izq: 0, centro: 1, der: 2 }
export function npaZoneToXY(zoneKey) {
  if (!zoneKey || typeof zoneKey !== 'string') return null
  const [row, col] = zoneKey.split('-')
  if (!(row in ZONE_ROW) || !(col in ZONE_COL)) return null
  return { x: Math.round(((ZONE_ROW[row] + 0.5) / 3) * 100), y: Math.round(((ZONE_COL[col] + 0.5) / 3) * 100) }
}

// ---------------------------------------------------------------------------
// Lectura de archivos
// ---------------------------------------------------------------------------

export function parseNpaFile(text) {
  let json
  try {
    json = JSON.parse(text)
  } catch {
    throw new Error('El archivo no es un JSON válido.')
  }
  if (json?.formato === 'npa-stats-copia' && json.datos && typeof json.datos === 'object') {
    const matches = []
    const rosters = {}
    for (const [key, raw] of Object.entries(json.datos)) {
      if (key.startsWith('roster:')) {
        try {
          const r = typeof raw === 'string' ? JSON.parse(raw) : raw
          if (Array.isArray(r)) rosters[key.split(':')[1]] = r
        } catch { /* plantilla dañada: se ignora */ }
        continue
      }
      if (!key.startsWith('matches:')) continue
      try {
        const m = typeof raw === 'string' ? JSON.parse(raw) : raw
        if (m && typeof m === 'object' && m.date) matches.push({ key, match: m })
      } catch { /* registro dañado: se ignora, no se inventa */ }
    }
    if (!matches.length) throw new Error('La copia de seguridad no contiene partidos.')
    return { kind: 'copia', rosters, matches: matches.sort((a, b) => new Date(b.match.date) - new Date(a.match.date)) }
  }
  if (json?.formato === 'npa-stats-partido' && json.partido?.date) {
    return { kind: 'partido', rosters: {}, matches: [{ key: `partido:${json.partido.date}`, match: json.partido }] }
  }
  throw new Error('Formato no reconocido. Usa una copia de seguridad ("npa-stats-copia") o la exportación de un partido ("npa-stats-partido") de NPA STATS.')
}

// Plantilla (con fotos) del equipo al que pertenece un partido de una copia de seguridad.
export function rosterForMatch(parsed, matchKey) {
  const teamId = String(matchKey).startsWith('matches:') ? matchKey.split(':')[1] : null
  return (teamId && parsed?.rosters?.[teamId]) || []
}

export function describeMatch({ match }) {
  const d = new Date(match.date)
  const when = Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-ES')
  return `${when} · vs ${match.rivalName || 'Rival'} · ${match.teamGoals ?? 0}-${match.rivalScore ?? 0}`
}

// ---------------------------------------------------------------------------
// Eventos normalizados
// ---------------------------------------------------------------------------

const halfSeconds = (match, half) => (Number(half) <= 2 ? Number(match.halfLength) || 20 : OT_HALF_MIN) * 60
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

// Devuelve { events, issues }: issues lista eventos descartados por datos incompletos.
export function extractEvents(match, matchKey, roster = []) {
  const events = []
  const issues = []
  // dorsal de cada jugador: los goles solo guardan autor (id/nombre), el dorsal esta en la plantilla del partido
  // (la plantilla de la copia de seguridad trae ademas la FOTO de cada jugador)
  // el dorsal sale de la instantanea del partido (puede haber cambiado despues en la plantilla actual); la foto, de la plantilla
  const people = [...(match.players || []), ...(match.convocados || []), ...roster]
  const infoOf = (id, name, number) => {   // FíoGal: sin fotos (ver privacidad.js)
    const found = (id && people.find((p) => p.id === id)) || (name && people.find((p) => p.name === name)) || null
    const photo = FOTOS_PERMITIDAS ? (found?.photo || (id && roster.find((p) => p.id === id)?.photo) || null) : null
    const num = number ?? found?.number ?? null
    if (!id && !name && num == null) return null
    return { npaId: id || found?.id || null, number: num, name: name || found?.name || null, photo }
  }
  const numberOf = (id, name) => infoOf(id, name)?.number ?? null
  const push = (srcId, category, raw, extra) => {
    const half = Number(raw.half)
    if (!srcId || !half || !isNum(raw.remaining)) {
      issues.push(`Evento "${srcId || '?'}" (${NPA_CATEGORIES[category].label}) sin parte o reloj: no se puede situar en el vídeo.`)
      return
    }
    const total = halfSeconds(match, half)
    if (raw.remaining < 0 || raw.remaining > total) {
      issues.push(`Evento "${srcId}" con reloj fuera de rango (${raw.remaining}s de ${total}s): descartado.`)
      return
    }
    events.push({
      srcKey: `${matchKey}|${srcId}`,
      srcId,
      category,
      half,
      remaining: raw.remaining,
      elapsed: total - raw.remaining,
      zone: raw.zone || null,
      ...extra,
    })
  }

  for (const g of match.goalEvents || []) {
    const category = g.type === 'for' ? 'goalFor' : 'goalAgainst'
    push(g.id, category, g, {
      playerNumber: numberOf(g.authorId, g.authorName),
      playerName: g.authorName || null,
      playerId: g.authorId || null,
      player: infoOf(g.authorId, g.authorName),
      assist: g.assistId || g.assistName ? infoOf(g.assistId, g.assistName) : null,
      assistName: g.assistName || null,
      phase: g.phase || null,
    })
  }
  for (const d of match.disciplineEvents || []) {
    if (!NPA_CATEGORIES[d.type]) { issues.push(`Evento "${d.id}" de tipo desconocido "${d.type}": descartado.`); continue }
    push(d.id, d.type, d, { playerNumber: d.playerNumber ?? null, playerName: d.playerName || null, playerId: d.playerId || null, player: infoOf(d.playerId, d.playerName, d.playerNumber) })
  }
  for (const z of match.zonedEvents || []) {
    if (!NPA_CATEGORIES[z.key]) { issues.push(`Evento "${z.id}" de tipo desconocido "${z.key}": descartado.`); continue }
    push(z.id, z.key, z, { playerNumber: z.playerNumber ?? null, playerName: z.playerName || null, playerId: z.playerId || null, player: infoOf(z.playerId, z.playerName, z.playerNumber) })
  }
  return { events, issues }
}

// ---------------------------------------------------------------------------
// Sincronizacion reloj de partido -> tiempo de video
// ---------------------------------------------------------------------------
//
// El reloj de NPA STATS solo avanza con el juego en marcha (tiempo neto): en
// las paradas el video sigue corriendo, asi que reloj y video NO difieren en
// un desfase constante. Por eso la sincronizacion usa:
//  - sync.halves[h].start: segundo del video en que empieza la parte h
//    (reloj transcurrido = 0);
//  - anclas: jugadas ya situadas a mano en el video (timeLocked), que
//    corrigen la deriva acumulada. Entre dos anclas se interpola linealmente;
//    antes de la primera / despues de la ultima se extrapola con pendiente 1.
// Sin sync para una parte, NO se calcula nada (devuelve null).

export function mapToVideoTime(elapsed, half, sync, anchors = []) {
  const start = sync?.halves?.[half]?.start
  if (!isNum(start)) return null
  const pts = [{ e: 0, v: start }]
  for (const a of anchors) {
    if (a.half === half && isNum(a.elapsed) && isNum(a.videoTime) && a.elapsed > 0) pts.push({ e: a.elapsed, v: a.videoTime })
  }
  pts.sort((p, q) => p.e - q.e)
  if (pts.length === 1) return start + elapsed
  if (elapsed <= pts[0].e) return pts[0].v + (elapsed - pts[0].e)
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i], q = pts[i + 1]
    if (elapsed >= p.e && elapsed <= q.e) {
      const k = q.e === p.e ? 0 : (elapsed - p.e) / (q.e - p.e)
      return p.v + (q.v - p.v) * k
    }
  }
  const last = pts[pts.length - 1]
  return last.v + (elapsed - last.e)
}

// Anclas = jugadas importadas cuya hora de video el usuario fijo a mano.
export function anchorsFromProject(project, matchKey) {
  return (project.events || [])
    .filter((e) => e.source?.kind === 'npa-stats' && e.source.matchKey === matchKey && e.timeLocked)
    .map((e) => ({ half: e.source.half, elapsed: e.source.elapsed, videoTime: e.time }))
}

// ---------------------------------------------------------------------------
// Construccion de las jugadas del proyecto
// ---------------------------------------------------------------------------

function npaButtons() {
  return Object.entries(NPA_BUTTONS).map(([name, b]) => ({
    id: npaButtonId(name), name, color: b.color, hotkey: '', preRoll: 8, postRoll: 6,
    zoneEnabled: true, goalZoneEnabled: name === 'Tiro', playerEnabled: true, quick: false, npaName: name,
    fields: b.group ? [{ id: b.group.id, type: 'custom', kind: 'select', label: b.group.label, options: [...b.group.options] }] : [],
  }))
}

// Panel "NPA STATS": se crea o se pone al dia (conserva los botones que el
// usuario añadiera a mano; los de NPA se regeneran con sus subcategorias).
export function ensureNpaPanel(panels) {
  const existing = panels.find((p) => p.npa)
  const fresh = npaButtons()
  if (existing) {
    const keep = existing.buttons.filter((b) => !b.npaName && !b.npaKey)
    const merged = { ...existing, buttons: [...fresh, ...keep] }
    return { panels: panels.map((p) => (p === existing ? merged : p)), panel: merged }
  }
  const panel = { id: uid(), name: 'NPA STATS', buttons: fresh, npa: true }
  return { panels: [...panels, panel], panel }
}

const LEGACY_LABELS = new Set(['Gol a favor', 'Tiro a puerta', 'Tiro fuera', 'Tiro al palo', 'Gol en contra', 'Pérdida', 'Recuperación', 'Falta cometida', 'Falta recibida', 'Amarilla', 'Roja', 'Tiro', 'Falta', 'Tarjeta'])

// Adapta las jugadas importadas con versiones anteriores (botones sueltos
// "Gol a favor", "Tiro a puerta"...) al boton unico con subcategorias. Solo
// rellena lo que falta: no pisa lo que el usuario haya codificado a mano.
export function migrateNpaEvents(project) {
  if (!project.events.some((e) => e.source?.kind === 'npa-stats')) return project
  const { panels, panel } = ensureNpaPanel(project.panels)
  let changed = false
  const events = project.events.map((e) => {
    const cat = e.source?.kind === 'npa-stats' ? NPA_CATEGORIES[e.source.rawCategory] : null
    if (!cat) return e
    const button = panel.buttons.find((b) => b.npaName === cat.button)
    const tags = { ...e.tags }
    if (cat.option && button.fields[0] && tags[button.fields[0].id] == null) tags[button.fields[0].id] = cat.option
    const next = { ...e, panelId: panel.id, buttonId: button.id, label: LEGACY_LABELS.has(e.label) || e.label === cat.label ? cat.button : e.label, color: cat.color, tags }
    if (e.buttonId === next.buttonId && e.label === next.label && e.tags[button.fields[0]?.id] === tags[button.fields[0]?.id]) return e
    changed = true
    return next
  })
  return changed ? { ...project, panels, events } : { ...project, panels }
}

// Enlaza (o crea) el jugador de Atalaya con el de NPA STATS: por id de NPA,
// luego por dorsal, luego por nombre. Si ya existe sin foto y NPA STATS la
// trae, se la pone.
function findOrCreatePlayer(players, info) {
  if (!info || (info.number == null && !info.name)) return { players, id: null }
  const num = info.number != null ? String(info.number) : ''
  let idx = info.npaId ? players.findIndex((p) => p.npaId === info.npaId) : -1
  if (idx < 0 && num) idx = players.findIndex((p) => String(p.number) === num)
  if (idx < 0 && info.name) idx = players.findIndex((p) => p.name === info.name && (!num || !p.number))
  if (idx >= 0) {
    const cur = players[idx]
    const patch = {}
    if (info.photo && !cur.photo) patch.photo = info.photo
    if (info.npaId && !cur.npaId) patch.npaId = info.npaId
    if (!Object.keys(patch).length) return { players, id: cur.id }
    return { players: players.map((p, i) => (i === idx ? { ...p, ...patch } : p)), id: cur.id }
  }
  const created = { id: uid(), name: info.name || `Jugador ${num}`, number: num, photo: info.photo || null, npaId: info.npaId || null, fromNpa: true }
  return { players: [...players, created], id: created.id }
}

// options: { categories:Set, preRoll:{cat:s}|number, postRoll, nearDuplicateSeconds }
// Devuelve el plan SIN tocar el proyecto: { rows, ... } para revisarlo antes de importar.
export function planImport(project, matchKey, normalized, options) {
  const { categories, preRoll, postRoll, dedupeNear = 0, duration = 0 } = options
  const sync = project.npaSync
  const anchors = anchorsFromProject(project, matchKey)
  const bySrc = new Map((project.events || []).filter((e) => e.source?.kind === 'npa-stats').map((e) => [e.source.srcKey, e]))
  const pre = (c) => (typeof preRoll === 'object' ? preRoll[c] ?? 8 : preRoll)
  const post = (c) => (typeof postRoll === 'object' ? postRoll[c] ?? 6 : postRoll)

  const rows = normalized
    .filter((e) => categories.has(e.category))
    .map((e) => {
      const existing = bySrc.get(e.srcKey) || null
      const computed = mapToVideoTime(e.elapsed, e.half, sync, anchors)
      const time = existing?.timeLocked ? existing.time : computed
      let status = 'nuevo'
      let note = ''
      if (time == null) { status = 'sin-sync'; note = `Falta el inicio de la parte ${e.half} en el vídeo` }
      else if (time < 0 || (duration && time > duration)) { status = 'fuera'; note = 'Fuera de la duración del vídeo' }
      else if (existing) status = existing.timeLocked ? 'fijado' : 'existente'
      return { ev: e, existing, time, status, note, preRoll: pre(e.category), postRoll: post(e.category) }
    })

  // casi duplicados (misma categoria + jugador en pocos segundos): se marca el posterior
  if (dedupeNear > 0) {
    const seen = []
    for (const r of rows.filter((x) => x.time != null && !x.existing).sort((a, b) => a.time - b.time)) {
      const dup = seen.find((s) => s.ev.category === r.ev.category && (s.ev.playerNumber ?? s.ev.playerName) === (r.ev.playerNumber ?? r.ev.playerName) && Math.abs(s.time - r.time) <= dedupeNear)
      if (dup) { r.status = 'duplicado'; r.note = `A menos de ${dedupeNear}s de otro evento igual` } else seen.push(r)
    }
  }
  return rows
}

// Aplica el plan al proyecto: crea los eventos nuevos y recalcula los existentes
// no fijados. Idempotente: reimportar el mismo archivo no duplica nada.
export function applyImport(project, matchKey, rows) {
  const { panels, panel } = ensureNpaPanel(project.panels)
  let players = project.players
  const events = [...project.events]
  const stats = { added: 0, updated: 0, unchanged: 0, skipped: 0 }

  for (const r of rows) {
    if (r.status === 'sin-sync' || r.status === 'fuera' || r.status === 'duplicado') { stats.skipped++; continue }
    const cat = NPA_CATEGORIES[r.ev.category]
    const button = panel.buttons.find((b) => b.npaName === cat.button)
    const idx = events.findIndex((e) => e.source?.srcKey === r.ev.srcKey)
    if (idx >= 0) {
      const cur = events[idx]
      if (cur.timeLocked) { stats.unchanged++; continue }
      if (Math.abs(cur.time - r.time) < 0.001 && cur.preRoll === r.preRoll && cur.postRoll === r.postRoll) { stats.unchanged++; continue }
      events[idx] = { ...cur, time: r.time, preRoll: r.preRoll, postRoll: r.postRoll }
      stats.updated++
      continue
    }
    const ids = []
    const roles = {}
    const author = findOrCreatePlayer(players, r.ev.player)
    players = author.players
    if (author.id) { ids.push(author.id); roles[author.id] = r.ev.category.startsWith('goal') ? 'Autor' : 'Protagonista' }
    if (r.ev.assist) {
      const as = findOrCreatePlayer(players, r.ev.assist)
      players = as.players
      if (as.id && !ids.includes(as.id)) { ids.push(as.id); roles[as.id] = 'Asistencia' }
    }
    const xy = npaZoneToXY(r.ev.zone)
    events.push({
      id: uid(),
      panelId: panel.id,
      buttonId: button.id,
      label: cat.button,
      color: cat.color,
      time: r.time,
      preRoll: r.preRoll,
      postRoll: r.postRoll,
      zone: xy,
      zoneCoarse: !!xy, // NPA STATS solo distingue 9 zonas: ver eventInZone
      zoneKey: r.ev.zone || null,
      goalZone: null,
      playerId: ids[0] || null,
      playerIds: ids,
      playerRoles: roles,
      tags: {
        ...(r.ev.phase ? { 'npa-fase': r.ev.phase } : {}),
        ...(cat.option && button.fields[0] ? { [button.fields[0].id]: cat.option } : {}),
      },
      notes: '',
      annotationDataUrl: null,
      createdAt: Date.now(),
      timeLocked: false,
      source: {
        kind: 'npa-stats', matchKey, srcKey: r.ev.srcKey, srcId: r.ev.srcId, rawCategory: r.ev.category,
        half: r.ev.half, remaining: r.ev.remaining, elapsed: r.ev.elapsed,
      },
    })
    stats.added++
  }
  return { project: { ...project, panels, players, events }, stats }
}

// Recalcula la hora de video de las jugadas importadas NO fijadas (tras
// cambiar el inicio de una parte o fijar una nueva ancla).
export function resyncImported(project, matchKey, duration = 0) {
  const anchors = anchorsFromProject(project, matchKey)
  let changed = 0
  const events = project.events.map((e) => {
    if (e.source?.kind !== 'npa-stats' || e.source.matchKey !== matchKey || e.timeLocked) return e
    const t = mapToVideoTime(e.source.elapsed, e.source.half, project.npaSync, anchors)
    if (t == null || t < 0 || (duration && t > duration) || Math.abs(t - e.time) < 0.001) return e
    changed++
    return { ...e, time: t }
  })
  return { project: { ...project, events }, changed }
}
