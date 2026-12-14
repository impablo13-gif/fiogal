// Modelo de datos: un "proyecto" es un partido ya grabado (video post-partido,
// no en directo) mas los paneles de etiquetado que se usan para analizarlo y
// las jugadas ya etiquetadas sobre el.
//
// Los "paneles" (dashboards) son configurables por el usuario, igual que las
// plantillas de categorias de LongoMatch: cada panel es un conjunto de
// botones de etiqueta que se pueden pulsar (o disparar con una tecla) para
// marcar un instante del video. Los paneles se guardan aparte como
// "plantillas" reutilizables entre partidos.

import { normalizeBoards } from '../pizarras/board3d/boardModel.js'
import { splitBoards2d } from '../pizarras/board2d/boardModel.js'

export function uid() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

// Paleta amplia para botones de etiqueta -- saturada para leerse bien sobre
// el tema oscuro tipo LongoMatch, con el rojo/granate/azul del club como
// primeras opciones y el verde menta como color de acento.
export const TAG_COLORS = [
  '#e3241a', // rojo (club)
  '#8c1424', // granate (club)
  '#1f6fe0', // azul (club)
  '#45e9ad', // menta (acento)
  '#2ecc71', // verde
  '#f2b134', // dorado
  '#8e5fd1', // violeta
  '#2ec4c0', // teal
  '#ff8a3d', // naranja
  '#5dade2', // azul claro
  '#e91e8c', // magenta
  '#7f8c8d', // gris
]

// Color de texto (blanco o casi negro) con mejor contraste sobre un fondo
// dado -- para que las etiquetas claras (dorado, menta...) sigan siendo
// legibles con texto blanco por defecto.
export function textColorFor(hex) {
  const c = (hex || '').replace('#', '')
  if (c.length !== 6) return '#ffffff'
  const r = parseInt(c.slice(0, 2), 16)
  const g = parseInt(c.slice(2, 4), 16)
  const b = parseInt(c.slice(4, 6), 16)
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.62 ? '#14151a' : '#ffffff'
}

// Tipos de sub-etiqueta libre que puede llevar un boton (equipo, resultado,
// nota...). El jugador y las dos zonas (campo / porteria) son de primera
// clase -- se activan con un interruptor propio en el boton, no como campo
// generico, porque tienen su propio selector visual y sus propios filtros.
export const TAG_FIELD_TYPES = [
  { id: 'team', label: 'Equipo', kind: 'select', defaultOptions: ['Mi equipo', 'Rival'] },
  { id: 'result', label: 'Resultado', kind: 'select', defaultOptions: ['Positivo', 'Neutro', 'Negativo'] },
  { id: 'text', label: 'Nota libre', kind: 'text', defaultOptions: [] },
]

export function createTagField(type = 'text') {
  const def = TAG_FIELD_TYPES.find((t) => t.id === type) || TAG_FIELD_TYPES[TAG_FIELD_TYPES.length - 1]
  return { id: uid(), type: def.id, kind: def.kind, label: def.label, options: [...def.defaultOptions] }
}

// Tipo de un grupo de etiquetas: 'select' (una opcion), 'multi' (varias) o 'text'.
// Color de una opcion de un grupo de subcategorias (opcional; lo elige el usuario)
export const optionColor = (field, option) => field?.colors?.[option] || null
export const fieldKind = (f) => f.kind || (f.type === 'text' ? 'text' : 'select')
// Grupos codificables (los que tienen opciones): son las SUBCATEGORIAS de un boton.
export const codedFields = (button) => (button?.fields || []).filter((f) => fieldKind(f) !== 'text')

// Grupo de subcategorias con nombre propio (p. ej. "Resultado": Gol / A puerta / Fuera...).
export function createGroupField(label, options, kind = 'select', id = uid()) {
  return { id, type: 'custom', kind, label, options: [...options] }
}

// Tipos de boton (como en LongoMatch):
//  - 'event'   marca un instante (con segundos antes / despues)
//  - 'period'  cronometro: una pulsacion abre el periodo, la siguiente lo cierra
//              y el corte dura todo el periodo (p. ej. 5x4, presion alta...)
export const BUTTON_TYPES = [
  { id: 'event', label: 'Fija: segundos antes y después' },
  { id: 'period', label: 'Manual: pulsar para empezar y pulsar para terminar' },
]

// Los dos equipos del partido. Un boton puede pertenecer a uno ('a' | 'b'); sus
// jugadas llevan ese equipo y sirven para filtrar y generar listas por equipo.
export const TEAM_KEYS = ['a', 'b']
export const DEFAULT_TEAMS = { a: 'Mi equipo', b: 'Rival' }
export const otherTeam = (t) => (t === 'a' ? 'b' : t === 'b' ? 'a' : null)
export const teamName = (teams, key) => (key ? (teams?.[key] || DEFAULT_TEAMS[key]) : '')

export function createButton({
  name = 'Nueva etiqueta', color, hotkey = '',
  preRoll = 5, postRoll = 3, zoneEnabled = false, goalZoneEnabled = false, playerEnabled = false,
  type = 'event', team = null, w = 1, h = 1,
} = {}) {
  return {
    id: uid(),
    name,
    color: color || TAG_COLORS[Math.floor(Math.random() * TAG_COLORS.length)],
    hotkey,
    type,
    team,
    // tamaño en el panel: columnas y filas que ocupa el boton
    w,
    h,
    preRoll,
    postRoll,
    zoneEnabled,
    goalZoneEnabled,
    playerEnabled,
    // codificacion rapida: al pulsar se crea la jugada y aparece la barra de subcategorias
    quick: false,
    fields: [],
    // botones CLON: al pulsar este boton se crean tambien jugadas de estos otros
    // botones, en el mismo instante. [{ buttonId, syncTags }]
    links: [],
  }
}

export function createPanel(name = 'Nuevo panel') {
  return { id: uid(), name, buttons: [] }
}

export function createPlayer(name = 'Jugador', number = '') {
  return { id: uid(), name, number: String(number) }
}

// Plantillas de partida: paneles tipicos de futsal para no arrancar en
// blanco. El usuario puede editarlos, borrarlos o crear los suyos.
// Un unico boton para todas las situaciones de tiro; lo que pasa con el tiro
// (gol, a puerta, al palo, fuera, bloqueado) son sus SUBCATEGORIAS, que se
// codifican al vuelo con la barra rapida o despues en la lista de jugadas.
export const SHOT_OPTIONS = ['Gol', 'A puerta', 'Al palo', 'Fuera', 'Bloqueado', 'Parada']
export function shotButton() {
  return {
    ...createButton({ name: 'Tiro', color: TAG_COLORS[2], hotkey: 't', preRoll: 6, postRoll: 4, goalZoneEnabled: true }),
    quick: true,
    fields: [createGroupField('Resultado', SHOT_OPTIONS, 'select', 'shot-resultado')],
  }
}

export function defaultPanels() {
  const ataque = createPanel('Ataque')
  ataque.buttons = [
    shotButton(),
    createButton({ name: 'Perdida', color: TAG_COLORS[0], hotkey: 'p' }),
    createButton({ name: '2x1 / superioridad', color: TAG_COLORS[3], hotkey: 'u' }),
  ].map((b) => ({ ...b, zoneEnabled: true, playerEnabled: true }))

  const defensa = createPanel('Defensa')
  defensa.buttons = [
    createButton({ name: 'Recuperacion', color: TAG_COLORS[4], hotkey: 'r' }),
    createButton({ name: 'Gol en contra', color: TAG_COLORS[0], hotkey: 'h' }),
    createButton({ name: 'Falta cometida', color: TAG_COLORS[9], hotkey: 'f' }),
    createButton({ name: 'Robo', color: TAG_COLORS[7], hotkey: 'b' }),
  ].map((b) => ({ ...b, zoneEnabled: true, playerEnabled: true }))

  const transiciones = createPanel('Transiciones')
  transiciones.buttons = [
    createButton({ name: 'Contraataque', color: TAG_COLORS[5], hotkey: 'c' }),
    createButton({ name: 'Repliegue', color: TAG_COLORS[6], hotkey: 'n' }),
    createButton({ name: 'Portero-jugador', color: TAG_COLORS[8], hotkey: 'j' }),
  ]

  const balonParado = createPanel('Balon parado')
  balonParado.buttons = [
    createButton({ name: 'Saque de banda', color: TAG_COLORS[10], hotkey: 'l' }),
    createButton({ name: 'Doble penalti', color: TAG_COLORS[0], hotkey: 'd', goalZoneEnabled: true }),
    createButton({ name: 'Corner', color: TAG_COLORS[2], hotkey: 'k' }),
  ].map((b) => ({ ...b, zoneEnabled: true, playerEnabled: true }))

  return [ataque, defensa, transiciones, balonParado]
}

export function createEvent({ panelId, button, time }) {
  return {
    id: uid(),
    panelId,
    buttonId: button.id,
    label: button.name,
    color: button.color,
    time,
    preRoll: button.preRoll,
    postRoll: button.postRoll,
    team: button.team || null,
    linkId: null, // comun a una jugada y sus clones
    cloneOf: null, // id de la jugada que genero este clon
    span: null, // duracion real, en segundos, si viene de un boton de periodo
    zone: null,
    goalZone: null,
    playerId: null,
    playerIds: [],
    tags: {},
    notes: '',
    annotationDataUrl: null,
    createdAt: Date.now(),
  }
}

export function createProject(name = 'Partido sin nombre') {
  return {
    id: uid(),
    name,
    createdAt: Date.now(),
    videoName: null,
    videoDuration: 0,
    panels: defaultPanels(),
    activePanelId: null,
    teams: { ...DEFAULT_TEAMS },
    players: [],
    events: [],
    annotations: [], // dibujos vectoriales de telestracion (ver annotations.js)
    boards3d: [], // pizarras tacticas 3D (ver board3d/boardModel.js)
    boards2d: [], // pizarras 2D: fichas y muñecos articulados (ver board2d/boardModel.js)
    boardsGk: [], // pizarras de porteros: plano de portería frontal/cenital con muñecos, goles y paradas (mismo formato que boards2d)
    npaSync: { halves: {} }, // inicio de cada parte en el video, para importar NPA STATS
    playlists: [],
  }
}

// Completa con valores por defecto los campos añadidos despues de crear un
// proyecto: abre sin perdida proyectos guardados con versiones anteriores.
export function normalizeProject(p) {
  return {
    players: [],
    annotations: [],
    npaSync: { halves: {} },
    playlists: [],
    ...p,
    ...splitBoards2d(p.boards2d, p.boardsGk),
    boards3d: normalizeBoards(p.boards3d), // acepta proyectos anteriores (sin pizarras) y descarta lo corrupto
    teams: { ...DEFAULT_TEAMS, ...(p.teams || {}) },
    events: (p.events || []).map((e) => {
      const ev = { goalZone: null, playerId: null, tags: {}, notes: '', team: null, linkId: null, cloneOf: null, span: null, ...e }
      return { ...ev, playerIds: eventPlayerIds(ev) }
    }),
    panels: (p.panels || []).map((pa) => ({
      ...pa,
      buttons: pa.buttons.map((b) => ({
        goalZoneEnabled: false, playerEnabled: false, quick: false, fields: [], type: 'event', team: null, links: [], w: 1, h: 1, ...b,
        // el boton Tiro de proyectos anteriores gana la subcategoria «Parada»
        fields: (b.fields || []).map((f) => (f.id === 'shot-resultado' && !f.options.includes('Parada') ? { ...f, options: [...f.options, 'Parada'] } : f)),
      })),
    })),
  }
}

export function fmtTime(seconds) {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
    : `${m}:${String(r).padStart(2, '0')}`
}

// Tiempo editable a mano: admite "1:23", "1:23.4" o solo segundos ("83.4").
export function fmtTimeInput(seconds) {
  const s = Math.max(0, seconds || 0)
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${r.toFixed(1).padStart(4, '0')}`
}

export function parseTimeInput(str) {
  const s = String(str).trim().replace(',', '.')
  if (!s) return null
  const parts = s.split(':').map((p) => parseFloat(p))
  if (parts.some((p) => Number.isNaN(p))) return null
  let seconds = 0
  for (const p of parts) seconds = seconds * 60 + p
  return Math.max(0, seconds)
}

// El campo se divide en 18 zonas: 6 franjas a lo largo (de la porteria propia a
// la rival) x 3 carriles (izquierda / centro / derecha). Cada par de franjas
// forma un "tercio" (Defensa / Medio / Ataque) -- las 9 zonas gruesas que usa
// NPA STATS, que por eso se importan como zona "gruesa" (ver zoneCoarse).
export const ZONE_COLS = 6
export const ZONE_LANES = 3
export const ZONE_COUNT = ZONE_COLS * ZONE_LANES
export const PITCH_SLICES = ['Defensa 1', 'Defensa 2', 'Medio 1', 'Medio 2', 'Ataque 1', 'Ataque 2']
export const PITCH_LANES = ['Izquierda', 'Centro', 'Derecha']
export const PITCH_THIRDS = ['Defensa', 'Medio', 'Ataque']

const clampIdx = (v, n) => Math.min(n - 1, Math.max(0, v))

// Zona (1..18) de un punto {x,y} en porcentaje: 1-3 = primera franja, 16-18 = ultima.
export function zoneId(zone) {
  if (!zone) return null
  const col = clampIdx(Math.floor((zone.x / 100) * ZONE_COLS), ZONE_COLS)
  const lane = clampIdx(Math.floor((zone.y / 100) * ZONE_LANES), ZONE_LANES)
  return col * ZONE_LANES + lane + 1
}

export function zoneIdLabel(id) {
  const col = Math.floor((id - 1) / ZONE_LANES)
  const lane = (id - 1) % ZONE_LANES
  return `Z${id} · ${PITCH_SLICES[col]} ${PITCH_LANES[lane]}`
}

// Zona gruesa (tercio x carril, 0..8) a la que pertenece una zona de 18.
export function zoneParent9(id) {
  const col = Math.floor((id - 1) / ZONE_LANES)
  const lane = (id - 1) % ZONE_LANES
  return Math.floor(col / 2) * ZONE_LANES + lane
}

export function coarseLabel(parent9) {
  return `${PITCH_THIRDS[Math.floor(parent9 / ZONE_LANES)]} ${PITCH_LANES[parent9 % ZONE_LANES].toLowerCase()}`
}

// Una jugada con zona gruesa (importada de NPA STATS) no sabe en cual de las dos
// franjas del tercio ocurrio: cuenta para las dos zonas de ese tercio.
// Celdas (1..18) de las zonas marcadas en la representacion tactica (ver tactics.js); [] si no hay.
const tacticCells = (ev) => (Array.isArray(ev.tactics?.zones) ? ev.tactics.zones.map((z) => z?.cell).filter(Number.isInteger) : [])

export function eventInZone(ev, id) {
  if (tacticCells(ev).includes(id)) return true // varias zonas marcadas: cuenta en todas
  if (!ev.zone) return false
  const own = zoneId(ev.zone)
  return ev.zoneCoarse ? zoneParent9(own) === zoneParent9(id) : own === id
}

export function eventZoneLabel(ev) {
  const cells = tacticCells(ev)
  if (cells.length > 1) return cells.map((c) => `Z${c}`).join(' + ')
  if (!ev.zone) return null
  const own = zoneId(ev.zone)
  return ev.zoneCoarse ? `${coarseLabel(zoneParent9(own))} (NPA)` : zoneIdLabel(own)
}

// Compatibilidad: etiqueta de una zona suelta
export function zoneRegionLabel(zone) {
  return zone ? zoneIdLabel(zoneId(zone)) : null
}

// Jugadores de una jugada (admite el campo antiguo `playerId` de un solo jugador).
export function eventPlayerIds(ev) {
  if (Array.isArray(ev.playerIds)) return ev.playerIds
  return ev.playerId ? [ev.playerId] : []
}

// Porteria para marcar el disparo. goalZone {x,y} va en porcentaje RELATIVO AL
// MARCO de la porteria: 0-100 dentro del marco; fuera de ese rango = el
// disparo salio fuera (a un lado, por arriba o por abajo). Los postes y el
// larguero son las bandas estrechas junto al marco (el suelo no cuenta como poste).
export const GOAL_ROWS = ['Arriba', 'Centro', 'Abajo']
export const GOAL_COLS = ['Izquierda', 'Centro', 'Derecha']
export const POST_BAND = 4 // % del marco

export function goalZoneKind(zone) {
  if (!zone) return null
  const { x, y } = zone
  const inside = x >= 0 && x <= 100 && y >= 0 && y <= 100
  if (inside) {
    const nearPost = x <= POST_BAND || x >= 100 - POST_BAND || y <= POST_BAND
    return nearPost ? 'palo' : 'dentro'
  }
  // justo fuera, pegado a poste/larguero (no al suelo): tambien es palo
  const nearOutside = x >= -POST_BAND && x <= 100 + POST_BAND && y >= -POST_BAND && y <= 100
  return nearOutside && !(y > 100) ? 'palo' : 'fuera'
}

export function goalZoneRegionLabel(zone) {
  if (!zone) return null
  const kind = goalZoneKind(zone)
  if (kind === 'fuera') return 'Fuera'
  if (kind === 'palo') return 'Palo'
  const col = Math.min(2, Math.max(0, Math.floor((zone.x / 100) * 3)))
  const row = Math.min(2, Math.max(0, Math.floor((zone.y / 100) * 3)))
  return row === 1 && col === 1 ? 'Centro' : `${GOAL_ROWS[row]} ${GOAL_COLS[col]}`
}

// Subcategoria de tiro que sugiere el punto marcado en la porteria.
export function suggestShotResult(zone) {
  const kind = goalZoneKind(zone)
  return kind === 'fuera' ? 'Fuera' : kind === 'palo' ? 'Al palo' : kind === 'dentro' ? 'A puerta' : null
}

export function sanitizeFileName(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\-_.]+/gi, '_').replace(/_+/g, '_').replace(/^_|_$/g, '')
}
