// Importacion de PLANTILLAS de jugadores (sin eventos) desde NPA STATS u otro archivo.
//
// Formatos que lee este modulo:
//  - "npa-stats-copia" (copia de seguridad de NPA STATS) -- VERIFICADO contra copias
//    reales: datos.teams = [{ id, name, subtitle, crest }] y, por cada equipo,
//    datos["roster:<idEquipo>"] = [{ id, name, number, position, isGK, photo }]
//    (`name` es un unico texto: NPA STATS no separa nombre y apellidos, y aqui tampoco se inventa).
//  - Lista JSON de jugadores [{ name, number, position?, photo? }] (p. ej. un roster suelto).
//  - CSV / TSV con cabecera (Nº/dorsal, Nombre, Posición): formato generico de respaldo;
//    NO es una exportacion de NPA STATS.
// NPA STATS no ofrece integracion directa: se importa SIEMPRE desde un archivo que el usuario elige.
//
// El plan (`planRosterImport`) no toca el proyecto: se revisa antes y solo `applyRosterImport`
// escribe, respetando la decision de cada fila (nunca sobrescribe sin confirmacion).
import { FOTOS_PERMITIDAS } from './privacidad.js'

import { uid } from './model.js'

const asText = (v) => (v == null ? '' : String(v)).trim()
const norm = (s) => asText(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ')

const POSITIONS = { POR: 'Portero', CIE: 'Cierre', ALA: 'Ala', PIV: 'Pívot', PÍV: 'Pívot', UNIVERSAL: 'Universal' }
export const positionLabel = (code) => POSITIONS[asText(code).toUpperCase()] || asText(code)

// Jugador normalizado de cualquier origen
function toPlayer(raw, line) {
  const name = asText(raw.name ?? raw.nombre ?? raw.jugador)
  const numRaw = raw.number ?? raw.dorsal ?? raw.numero ?? raw['nº'] ?? raw['n°'] ?? raw.num
  const number = asText(numRaw)
  const position = asText(raw.position ?? raw.posicion ?? raw.posición ?? raw.pos)
  const isGK = typeof raw.isGK === 'boolean' ? raw.isGK : /^(por|portero|gk)/i.test(position)
  return {
    npaId: raw.id != null ? asText(raw.id) : null,
    name, number, position, isGK,
    photo: FOTOS_PERMITIDAS && typeof raw.photo === 'string' && raw.photo.startsWith('data:image') ? raw.photo : null,
    line, // linea/posicion en el archivo, para localizar errores
  }
}

// ---- CSV ----

function splitCsvLine(line, sep) {
  const out = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++ } else if (c === '"') quoted = false
      else cur += c
    } else if (c === '"') quoted = true
    else if (c === sep) { out.push(cur); cur = '' } else cur += c
  }
  out.push(cur)
  return out.map((x) => x.trim())
}

export function parseRosterCsv(text) {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim())
  if (lines.length < 2) throw new Error('El CSV necesita una fila de cabecera y al menos un jugador.')
  const sep = [';', '\t', ','].map((s) => [s, lines[0].split(s).length]).sort((a, b) => b[1] - a[1])[0][0]
  const head = splitCsvLine(lines[0], sep).map(norm)
  const col = (names) => head.findIndex((h) => names.includes(h))
  const iName = col(['nombre', 'name', 'jugador', 'nombre y apellidos', 'apellidos y nombre'])
  const iNum = col(['n', 'nº', 'n°', 'no', 'num', 'numero', 'dorsal', 'number'])
  const iPos = col(['posicion', 'pos', 'position', 'demarcacion'])
  if (iName < 0) throw new Error('No encuentro la columna del nombre (se espera «Nombre», «Jugador» o «Name»).')
  const players = lines.slice(1).map((l, i) => {
    const c = splitCsvLine(l, sep)
    return toPlayer({ name: c[iName], number: iNum >= 0 ? c[iNum] : '', position: iPos >= 0 ? c[iPos] : '' }, i + 2)
  })
  return { kind: 'csv', teams: [{ id: 'csv', name: 'Archivo CSV', subtitle: '', players }] }
}

// ---- Lectura del archivo ----

// Devuelve { kind, teams: [{ id, name, subtitle, players }] }. Lanza un Error con motivo claro si no sirve.
export function parseRosterFile(text, fileName = '') {
  const t = String(text).replace(/^﻿/, '')
  const trimmed = t.trim()
  if (!trimmed) throw new Error('El archivo está vacío.')
  if (!/^[[{]/.test(trimmed)) return parseRosterCsv(t) // no es JSON: se intenta como CSV/TSV
  let json
  try { json = JSON.parse(trimmed) } catch { throw new Error('El archivo no es un JSON válido.') }

  if (json?.formato === 'npa-stats-copia' && json.datos && typeof json.datos === 'object') {
    const read = (raw) => (typeof raw === 'string' ? JSON.parse(raw) : raw)
    let teamList = []
    try { teamList = read(json.datos.teams) || [] } catch { /* sin lista de equipos: se usan los ids */ }
    const names = Object.fromEntries((Array.isArray(teamList) ? teamList : []).map((x) => [x.id, x]))
    const teams = []
    for (const [key, raw] of Object.entries(json.datos)) {
      if (!key.startsWith('roster:')) continue
      let list
      try { list = read(raw) } catch { continue } // plantilla dañada: se ignora, no se inventa
      if (!Array.isArray(list)) continue
      const id = key.slice('roster:'.length)
      teams.push({
        id, name: names[id]?.name || id, subtitle: names[id]?.subtitle || '',
        players: list.filter((p) => p && typeof p === 'object').map((p, i) => toPlayer(p, i + 1)),
      })
    }
    if (!teams.length) throw new Error('La copia de seguridad no contiene ninguna plantilla de jugadores.')
    return { kind: 'npa-copia', teams }
  }
  if (json?.formato === 'npa-stats-partido') {
    throw new Error('Esta exportación es de UN partido y no incluye la plantilla. Usa la copia de seguridad completa de NPA STATS («npa-stats-copia»), que sí la lleva.')
  }
  const list = Array.isArray(json) ? json : Array.isArray(json?.players) ? json.players : Array.isArray(json?.jugadores) ? json.jugadores : null
  if (list) {
    return {
      kind: 'json',
      teams: [{ id: 'json', name: fileName.replace(/\.[^.]+$/, '') || 'Archivo JSON', subtitle: '', players: list.filter((p) => p && typeof p === 'object').map((p, i) => toPlayer(p, i + 1)) }],
    }
  }
  throw new Error('Formato no reconocido. Usa la copia de seguridad de NPA STATS (.json), una lista JSON de jugadores o un CSV con cabecera.')
}

// ---- Plan ----

// Campos que una fila puede aportar a un jugador ya existente
const FIELDS = FOTOS_PERMITIDAS ? ['name', 'number', 'position', 'photo'] : ['name', 'number', 'position']   // FíoGal: sin fotos

// Estado de cada jugador del archivo frente a la plantilla actual:
//  nuevo        no existe: se añade
//  igual        ya existe con los mismos datos: no hay nada que hacer
//  actualizar   es el mismo jugador (mismo id de NPA + dorsal/nombre, o dorsal + nombre) y trae datos distintos o nuevos
//  conflicto    el dorsal o el nombre ya estan en OTRO jugador distinto: no se mezcla sin decision
//  error        sin nombre o con dorsal no valido
//  repetido     aparece mas de una vez en el propio archivo
// `action` es lo que se hara por defecto; el usuario puede cambiarlo fila a fila:
//  'añadir' | 'completar' (rellena solo lo vacio) | 'sobrescribir' | 'omitir'
export function planRosterImport(existing, incoming) {
  const seen = new Set()
  return incoming.map((inc) => {
    const row = { inc, status: 'nuevo', match: null, action: 'añadir', problems: [], changes: [] }
    if (!inc.name) row.problems.push('Sin nombre')
    if (inc.number && !/^\d{1,3}$/.test(inc.number)) row.problems.push(`Dorsal no válido («${inc.number}»)`)
    if (row.problems.length) return { ...row, status: 'error', action: 'omitir' }

    const key = `${inc.number}|${norm(inc.name)}`
    if (seen.has(key)) return { ...row, status: 'repetido', action: 'omitir', problems: ['Aparece repetido en el archivo'] }
    seen.add(key)

    const sameName = (p) => norm(p.name) === norm(inc.name)
    const sameNum = (p) => !!inc.number && String(p.number) === inc.number
    const byId = inc.npaId ? existing.find((p) => p.npaId === inc.npaId && (sameName(p) || sameNum(p))) : null
    const exact = existing.find((p) => sameName(p) && sameNum(p))
    const match = byId || exact
    if (match) {
      const changes = FIELDS.filter((f) => {
        const a = f === 'number' ? asText(match.number) : asText(match[f])
        const b = asText(inc[f])
        return b && a !== b
      })
      const fillable = changes.filter((f) => !asText(match[f]))
      if (!changes.length) return { ...row, status: 'igual', match, action: 'omitir' }
      return { ...row, status: 'actualizar', match, changes, action: fillable.length === changes.length ? 'completar' : 'omitir', problems: changes.filter((f) => asText(match[f])).map((f) => `Ya tiene ${f === 'name' ? 'otro nombre' : f === 'number' ? 'otro dorsal' : f === 'photo' ? 'otra foto' : 'otra posición'}`) }
    }
    const numClash = inc.number ? existing.find(sameNum) : null
    const nameClash = existing.find(sameName)
    if (numClash || nameClash) {
      const other = numClash || nameClash
      return { ...row, status: 'conflicto', match: other, action: 'omitir', problems: [numClash ? `El dorsal ${inc.number} ya es de «${other.name}»` : `«${other.name}» ya está con el dorsal ${other.number || '—'}`] }
    }
    return row
  })
}

// Aplica el plan. Devuelve { players, stats } sin mutar la entrada.
export function applyRosterImport(players, rows) {
  const out = players.map((p) => ({ ...p }))
  const stats = { added: 0, completed: 0, overwritten: 0, skipped: 0 }
  for (const r of rows) {
    const { inc } = r
    if (r.action === 'omitir' || r.status === 'error' || r.status === 'repetido' || r.status === 'igual') { stats.skipped++; continue }
    if (r.action === 'añadir') { // nuevo (o conflicto que el usuario quiere añadir igualmente como jugador aparte)
      out.push({ id: uid(), name: inc.name, number: inc.number, photo: FOTOS_PERMITIDAS ? inc.photo : null, npaId: inc.npaId, position: inc.position || undefined, isGK: inc.isGK || undefined, fromNpa: true })
      stats.added++
      continue
    }
    const target = r.match && out.find((p) => p.id === r.match.id)
    if (!target) { stats.skipped++; continue }
    let todo
    if (r.action === 'completar') todo = r.changes.filter((f) => !asText(target[f])) // solo rellena lo vacio
    else todo = r.status === 'conflicto' ? FIELDS.filter((f) => asText(inc[f])) : r.changes // sobrescribir
    if (!todo.length) { stats.skipped++; continue }
    for (const f of todo) target[f] = inc[f]
    if (!target.npaId && inc.npaId) target.npaId = inc.npaId
    if (inc.isGK && target.isGK == null) target.isGK = true
    if (r.action === 'sobrescribir') stats.overwritten++
    else stats.completed++
  }
  return { players: out, stats }
}
