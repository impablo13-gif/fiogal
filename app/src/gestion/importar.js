// Lee CSV o Excel (.xlsx) en el navegador y lo convierte en filas de jugador. El fichero no sale del equipo.
import JSZip from 'jszip'

const sinTildes = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()
const COLUMNAS = { nombre: ['nombre', 'nome'], apellidos: ['apellidos', 'apelidos'], nacimiento: ['nacimiento', 'fecha de nacimiento', 'fecha nacimiento', 'nacemento'],
  club: ['club', 'equipo'], localidad: ['localidad', 'territorio', 'municipio'], posicion: ['posicion', 'demarcacion', 'puesto'], dorsal: ['dorsal', 'numero'] }

export function leerCSV(texto) {
  const limpio = texto.replace(/^﻿/, ''), cab = limpio.split(/\r?\n/, 1)[0]
  const sep = [';', '\t', ','].find((s) => cab.includes(s)) || ';'
  const filas = [[]]; let celda = '', comillas = false
  for (let i = 0; i < limpio.length; i++) {
    const c = limpio[i]
    if (comillas) { if (c !== '"') celda += c; else if (limpio[i + 1] === '"') { celda += '"'; i++ } else comillas = false }
    else if (c === '"' && !celda) comillas = true
    else if (c === sep) { filas.at(-1).push(celda); celda = '' }
    else if (c === '\n') { filas.at(-1).push(celda); celda = ''; filas.push([]) }
    else if (c !== '\r') celda += c
  }
  filas.at(-1).push(celda)
  return filas
}

// shortcut: solo la primera hoja y valores (texto y números), leídos con expresiones regulares; si llegan libros raros, usar una librería de Excel.
export async function leerXLSX(datos) {
  const zip = await JSZip.loadAsync(datos)
  const xml = async (ruta) => (await zip.file(ruta)?.async('string')) || ''
  const des = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&')
  const textos = (s) => des([...s.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''))
  const compartidos = [...(await xml('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textos(m[1]))
  const hoja = Object.keys(zip.files).filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).sort()[0]
  if (!hoja) throw new Error('No parece un libro de Excel (.xlsx).')
  return [...(await xml(hoja)).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) => {
    const fila = []
    for (const [, atr, cuerpo = ''] of r[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const col = [...atr.match(/r="([A-Z]+)/)[1]].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1
      const v = cuerpo.match(/<v>([\s\S]*?)<\/v>/)?.[1]
      fila[col] = /t="s"/.test(atr) ? compartidos[+v] : /t="inlineStr"/.test(atr) ? textos(cuerpo) : des(v || '')
    }
    return [...fila].map((x) => x ?? '')
  })
}

// Admite 3/2/2015, 2015-02-03 y el número de serie de Excel. Devuelve AAAA-MM-DD o null.
export function fecha(v) {
  const s = String(v ?? '').trim()
  if (/^\d{5}$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000).toISOString().slice(0, 10)
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/) || s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (!m) return null
  const [a, me, d] = m[1].length === 4 ? [m[1], m[2], m[3]] : [m[3], m[2], m[1]]
  const iso = `${a}-${me.padStart(2, '0')}-${d.padStart(2, '0')}`, t = new Date(iso + 'T00:00:00Z')
  return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(iso) ? iso : null
}

// De la tabla (primera fila = cabeceras) a jugadores, con los errores de cada fila. Solo se leen las columnas conocidas: el resto se ignora.
export function aJugadores(tabla) {
  const cab = (tabla[0] || []).map(sinTildes)
  const col = Object.fromEntries(Object.entries(COLUMNAS).map(([k, nombres]) => [k, cab.findIndex((c) => nombres.includes(c))]))
  const faltan = ['nombre', 'apellidos', 'nacimiento'].filter((k) => col[k] < 0)
  if (faltan.length) throw new Error('Faltan columnas en la primera fila: ' + faltan.join(', '))
  const vistos = new Set()
  const filas = tabla.slice(1).filter((f) => f.some((x) => String(x).trim())).map((f) => {
    const v = (k) => String(col[k] < 0 ? '' : f[col[k]] ?? '').trim()
    const j = { nombre: v('nombre'), apellidos: v('apellidos'), nacimiento: fecha(v('nacimiento')), club: v('club'), localidad: v('localidad'), posicion: v('posicion'), dorsal: v('dorsal') }
    const errores = []
    if (!j.nombre || !j.apellidos) errores.push('falta nombre o apellidos')
    if (!j.nacimiento) errores.push('fecha de nacimiento no válida')
    if (j.dorsal && !/^\d{1,2}$/.test(j.dorsal)) errores.push('dorsal no válido')
    const clave = `${sinTildes(j.nombre)}|${sinTildes(j.apellidos)}|${j.nacimiento}`
    if (vistos.has(clave)) errores.push('repetido en el fichero')
    vistos.add(clave)
    return { ...j, errores }
  })
  if (filas.length > 200) throw new Error('Máximo 200 jugadores por fichero.')
  return filas
}

export async function leerFichero(fichero) {
  if (fichero.size > 2_000_000) throw new Error('Fichero demasiado grande (máximo 2 MB).')
  if (/\.xlsx$/i.test(fichero.name)) return aJugadores(await leerXLSX(await fichero.arrayBuffer()))
  const bytes = await fichero.arrayBuffer()
  let texto = new TextDecoder('utf-8').decode(bytes)
  if (texto.includes('�')) texto = new TextDecoder('windows-1252').decode(bytes)   // Excel en español suele guardar el CSV así
  return aJugadores(leerCSV(texto))
}
