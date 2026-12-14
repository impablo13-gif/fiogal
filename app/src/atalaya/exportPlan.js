// Plan de exportacion: que archivos se van a generar y como se llaman.
//
// Es logica pura (sin navegador ni ffmpeg) para poder enseñarle al usuario la
// lista exacta de archivos ANTES de exportar y para poder probarla.
//
// Un "trabajo" (job) es una lista de jugadas con nombre: la playlist actual,
// una lista generada (p. ej. "Acción: Tiro"), una sola jugada...
//   job = { name: string, events: [evento...] }  (las jugadas en el orden a exportar)
//
// Cada trabajo puede producir:
//   - clips      un archivo por jugada (archivos separados)
//   - joined     un unico video comun con todas las jugadas del trabajo
//   - index      un CSV con la tabla de jugadas (abre bien en Excel en español)
//   - frames     el fotograma PNG con los dibujos de las jugadas que los tengan

import { eventRange, planSegments } from './clipRanges.js'
import { codesOf, phaseOf } from './playlists.js'
import { eventPlayerIds, eventZoneLabel, fmtTime, goalZoneRegionLabel, teamName } from './model.js'

const asText = (v) => String(v ?? '')

// ---- CSV ----

function csvCell(v, sep) {
  let s = asText(v).replace(/\r?\n/g, ' ')
  if (/^[=+@\t\r]/.test(s)) s = `'${s}` // evita que Excel lo interprete como formula
  return /["\n\r]/.test(s) || s.includes(sep) ? `"${s.replace(/"/g, '""')}"` : s
}

// Separador ';' + BOM: asi lo abre bien el Excel en español (con ',' lo deja todo en una columna).
export function toCsv(rows, sep = ';') {
  return '﻿' + rows.map((r) => r.map((c) => csvCell(c, sep)).join(sep)).join('\r\n') + '\r\n'
}

export const INDEX_HEADER = ['Nº', 'Acción', 'Equipo', 'Subcategorías', 'Fase', 'Tiempo', 'Inicio del clip', 'Fin del clip', 'Zona', 'Portería', 'Jugadores', 'Notas', 'Archivo']

export function indexRows(events, { panels = [], players = [], teams, duration = 0, clipNames = {} } = {}) {
  const byId = Object.fromEntries(players.map((p) => [p.id, p]))
  return events.map((ev, i) => {
    const r = eventRange(ev, duration)
    const codes = codesOf(ev, panels).filter((c) => c.option).map((c) => (c.group ? `${c.group}: ${c.option}` : c.option))
    const who = eventPlayerIds(ev).map((id) => byId[id]).filter(Boolean).map((p) => `${p.number || ''} ${p.name}`.trim())
    return [
      i + 1, ev.label, teamName(teams, ev.team), codes.join(' | '), phaseOf(ev, panels), fmtTime(ev.time), fmtTime(r.start), fmtTime(r.end),
      eventZoneLabel(ev) || '', goalZoneRegionLabel(ev.goalZone) || '', who.join(' | '), ev.notes || '', clipNames[ev.id] || '',
    ]
  })
}

export function buildIndexCsv(events, ctx) {
  return toCsv([INDEX_HEADER, ...indexRows(events, ctx)])
}

// ---- Nombres ----

// El archivo de un corte se llama EXACTAMENTE como el nombre que el usuario le puso
// al corte (`ev.label`): sin numero de orden, categoria, equipo, minuto, fecha ni
// identificadores. Solo se corrige lo que el sistema operativo no admite en un
// nombre de archivo, y el plan lo avisa (`fileNameIssue`). El nombre interno del
// corte, su categoria y sus metadatos no se tocan.
// eslint-disable-next-line no-control-regex
const FORBIDDEN_CHARS = /[<>:"/\\|?*\u0000-\u001f]+/g
const RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i
export const MAX_NAME_LENGTH = 120

// Nombre de archivo valido en Windows/macOS/Linux que conserva acentos, espacios y
// mayusculas. Devuelve '' si no queda nada utilizable.
export function fileSafeName(s, max = MAX_NAME_LENGTH) {
  let n = asText(s).normalize('NFC').replace(FORBIDDEN_CHARS, '-').replace(/\s+/g, ' ').trim()
  n = n.slice(0, max).replace(/[. ]+$/, '').replace(/^[. ]+/, '')
  if (RESERVED_NAMES.test(n)) n = `${n}-`
  return n
}

// Motivo por el que el archivo no se llamara exactamente como lo escribio el usuario (o null).
export function fileNameIssue(raw) {
  const wanted = asText(raw).normalize('NFC').trim()
  if (!wanted) return 'sin nombre'
  const safe = fileSafeName(wanted)
  if (safe === wanted) return null
  if (!safe) return 'sin caracteres válidos'
  if (wanted.length > MAX_NAME_LENGTH) return 'nombre demasiado largo'
  if (RESERVED_NAMES.test(wanted)) return 'nombre reservado del sistema'
  return 'caracteres no permitidos'
}

export const safeName = (s, fallback = 'archivo') => fileSafeName(s) || fallback

// Nombre del archivo de un corte: solo su nombre + la extension.
export function clipName(ev, ext, override) {
  return `${fileSafeName(override ?? ev.label) || 'Corte'}.${ext}`
}

// Si `path` ya existe en `used` (sin distinguir mayusculas: Windows y macOS no las
// distinguen), le añade « (2)», « (3)»… antes de la extension. Nunca sobrescribe.
export function uniquePath(used, path) {
  const key = (p) => p.toLowerCase()
  if (!used.has(key(path))) { used.add(key(path)); return path }
  const slash = path.lastIndexOf('/')
  const dot = path.lastIndexOf('.')
  const stem = dot > slash ? path.slice(0, dot) : path
  const ext = dot > slash ? path.slice(dot) : ''
  for (let n = 2; ; n++) {
    const candidate = `${stem} (${n})${ext}`
    if (!used.has(key(candidate))) { used.add(key(candidate)); return candidate }
  }
}

export const rangeKey = (r) => `${r.start.toFixed(3)}-${r.end.toFixed(3)}`

// ---- Plan ----

// opts:
//   jobs        [{ name, events }]
//   ext         extension del video original ('mp4', 'mov'...)
//   clips       un archivo por jugada
//   joined      un video comun por trabajo
//   merge       el video comun une los tramos que se solapan (en orden temporal)
//   annotated   el video comun lleva los dibujos integrados (se graba: WebM, o MP4 si `mp4`)
//   mp4         (solo con annotated) convertir el WebM a MP4
//   index       añadir el CSV de jugadas por trabajo
//   frames      añadir PNG con dibujos de las jugadas que los tengan (`hasDrawing(ev)`)
//   withVideo   false = no hay video cargado: solo se puede exportar el indice
// Devuelve [{ path, kind, jobIndex, event?, range?, segments?, data?, ext? }]
//   names       {eventId: nombre} renombra un archivo SOLO en esta exportacion (no cambia el corte)
// Cada entrada de clip/fotograma lleva `wanted` (el nombre que se pidio), `issue` (motivo por el
// que el archivo no se llama igual, p. ej. caracteres no permitidos) y `renamed` (true si se tuvo
// que numerar « (2)» para no pisar otro archivo): el modal los enseña antes de exportar.
export function planExport({
  jobs, ext = 'mp4', clips = true, joined = false, merge = false, annotated = false, mp4 = false,
  index = true, frames = false, hasDrawing = () => false, withVideo = true,
  panels = [], players = [], teams, duration = 0, names = {},
}) {
  const entries = []
  const used = new Set()
  const nested = jobs.length > 1
  const dirs = new Set()
  jobs.forEach((job, jobIndex) => {
    if (!job.events.length) return
    let dir = ''
    if (nested) {
      dir = safeName(job.name, `lista ${jobIndex + 1}`)
      for (let n = 2; dirs.has(dir.toLowerCase()); n++) dir = `${safeName(job.name, 'lista')} (${n})`
      dirs.add(dir.toLowerCase())
    }
    const at = (file) => (dir ? `${dir}/${file}` : file)
    const clipNames = {}
    const nameEntry = (ev, kind, fileExt, extra) => {
      const wanted = names[ev.id] ?? ev.label
      const wantedPath = at(clipName(ev, fileExt, names[ev.id]))
      const path = uniquePath(used, wantedPath)
      return { path, kind, jobIndex, event: ev, wanted: asText(wanted), issue: fileNameIssue(wanted), renamed: path !== wantedPath, ...extra }
    }
    if (clips && withVideo) {
      job.events.forEach((ev) => {
        const entry = nameEntry(ev, 'clip', ext, { range: eventRange(ev, duration) })
        clipNames[ev.id] = entry.path.split('/').pop()
        entries.push(entry)
      })
    }
    if (joined && withVideo) {
      const jext = annotated ? (mp4 ? 'mp4' : 'webm') : ext
      const segments = planSegments(job.events, { merge, duration })
      const path = uniquePath(used, at(`${safeName(job.name, 'lista')}${annotated ? ' (con dibujos)' : ''}.${jext}`))
      entries.push({ path, kind: 'joined', jobIndex, segments, annotated, ext: jext })
    }
    if (frames && withVideo) {
      job.events.forEach((ev) => {
        if (!hasDrawing(ev)) return
        entries.push(nameEntry(ev, 'frame', 'png'))
      })
    }
    if (index) {
      entries.push({
        path: uniquePath(used, at(`${safeName(job.name, 'lista')}.csv`)),
        kind: 'index', jobIndex, data: buildIndexCsv(job.events, { panels, players, teams, duration, clipNames }),
      })
    }
  })
  return entries
}

// Avisos del plan para enseñarlos antes de exportar: nombres numerados por repetirse y nombres corregidos.
export function planWarnings(entries) {
  const named = entries.filter((e) => e.kind === 'clip' || e.kind === 'frame')
  return {
    renamed: named.filter((e) => e.renamed),
    adjusted: named.filter((e) => e.issue),
  }
}

const KIND_LABEL = {
  clip: ['clip', 'clips'], joined: ['vídeo común', 'vídeos comunes'], frame: ['fotograma con dibujos', 'fotogramas con dibujos'], index: ['índice CSV', 'índices CSV'],
}
export const kindLabel = (kind, n) => KIND_LABEL[kind][n === 1 ? 0 : 1]

export function summarizePlan(entries) {
  const count = {}
  for (const e of entries) count[e.kind] = (count[e.kind] || 0) + 1
  return { total: entries.length, count }
}

// Nombre por defecto del .zip / de la carpeta de salida
export function defaultRootName(projectName, jobs) {
  const base = safeName(projectName, 'analisis')
  if (jobs.length === 1) return `${base} - ${safeName(jobs[0].name, 'lista')}`.slice(0, 120)
  return `${base} - listas`
}
