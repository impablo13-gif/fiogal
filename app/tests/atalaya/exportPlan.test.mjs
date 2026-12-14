import test from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { buildIndexCsv, clipName, fileNameIssue, fileSafeName, planExport, planWarnings, safeName, summarizePlan, toCsv, uniquePath, defaultRootName } from '../../src/atalaya/exportPlan.js'
import { runPlan } from '../../src/atalaya/exportRun.js'
import { createDownloadsSink, createFolderSink, createZipSink } from '../../src/atalaya/exportSinks.js'

// Datos SINTETICOS de prueba (no son de ningun partido real)
const shotButton = { id: 'b-tiro', name: 'Tiro', fields: [{ id: 'res', label: 'Resultado', kind: 'select', options: ['Gol', 'A puerta', 'Fuera'] }] }
const lossButton = { id: 'b-perd', name: 'Pérdida', fields: [] }
const panels = [{ id: 'pa', name: 'Ataque', buttons: [shotButton, lossButton] }]
const players = [{ id: 'p9', name: 'Nueve', number: '9' }]
const E = (id, o) => ({
  id, panelId: 'pa', buttonId: 'b-tiro', label: 'Tiro', color: '#fff', time: 100, preRoll: 6, postRoll: 4,
  tags: {}, zone: null, goalZone: null, playerIds: [], notes: '', ...o,
})
const e1 = E('e1', { time: 100, tags: { res: 'Fuera' }, playerIds: ['p9'], notes: 'palo; y "fuera"' })
const e2 = E('e2', { time: 400, tags: { res: 'Gol' } })
const e3 = E('e3', { time: 402, buttonId: 'b-perd', label: 'Pérdida' })
const base = { panels, players, ext: 'mp4', duration: 3000 }

test('el archivo se llama EXACTAMENTE como el corte: conserva tildes, espacios y mayusculas', () => {
  const named = E('n1', { label: 'Salida de presión' })
  assert.equal(clipName(named, 'mp4'), 'Salida de presión.mp4')
  assert.equal(clipName(e1, 'mp4'), 'Tiro.mp4') // sin nº de orden, subcategoria, equipo ni minuto
  assert.equal(clipName(e3, 'mov'), 'Pérdida.mov')
  assert.equal(clipName(named, 'mp4', 'Otro nombre'), 'Otro nombre.mp4') // renombrado solo para la exportacion
})

test('caracteres que el sistema no admite se sustituyen y se avisa; lo demas no se toca', () => {
  assert.equal(fileSafeName('Acción: Pérdida'), 'Acción- Pérdida')
  assert.equal(fileSafeName(`a/b${String.fromCharCode(92)}c|d?e*f"g<h>i`), "a-b-c-d-e-f-g-h-i")
  assert.equal(fileSafeName('  Salida  de   presión. '), 'Salida de presión')
  assert.equal(fileSafeName('CON'), 'CON-') // nombre reservado de Windows
  assert.equal(fileSafeName(''), '')
  assert.equal(safeName('', 'x'), 'x')
  assert.equal(fileNameIssue('Salida de presión'), null)
  assert.equal(fileNameIssue('1/2 pista'), 'caracteres no permitidos')
  assert.equal(fileNameIssue('   '), 'sin nombre')
  assert.equal(fileNameIssue('nul'), 'nombre reservado del sistema')
  assert.equal(fileSafeName('x'.repeat(300)).length, 120)
})

test('uniquePath evita pisar archivos con el mismo nombre (sin distinguir mayusculas)', () => {
  const used = new Set()
  assert.equal(uniquePath(used, 'a/x.mp4'), 'a/x.mp4')
  assert.equal(uniquePath(used, 'a/x.mp4'), 'a/x (2).mp4')
  assert.equal(uniquePath(used, 'a/X.MP4'), 'a/X (3).MP4')
  assert.equal(uniquePath(used, 'a/x.png'), 'a/x.png') // otra extension: no choca
})

test('un solo clip: un archivo (mas el indice si se pide)', () => {
  const one = planExport({ ...base, jobs: [{ name: 'Tiro', events: [e1] }], index: false })
  assert.equal(one.length, 1)
  assert.equal(one[0].kind, 'clip')
  assert.deepEqual(one[0].range, { start: 94, end: 104, eventIds: ['e1'] })
  assert.equal(planExport({ ...base, jobs: [{ name: 'Tiro', events: [e1] }], index: true }).length, 2)
})

test('varios clips separados: un archivo por jugada, sin carpeta si es una sola lista', () => {
  const p = planExport({ ...base, jobs: [{ name: 'Playlist', events: [e1, e2, e3] }], index: false })
  // e1 y e2 se llaman igual («Tiro»): el segundo se numera para no sobrescribir al primero
  assert.deepEqual(p.map((e) => e.path), ['Tiro.mp4', 'Tiro (2).mp4', 'Pérdida.mp4'])
  assert.deepEqual(p.map((e) => e.renamed), [false, true, false])
  assert.ok(p.every((e) => !e.path.includes('/')))
  assert.equal(planWarnings(p).renamed.length, 1)
})

test('cortes con nombre propio: el archivo usa solo ese nombre; los repetidos se avisan; se puede renombrar en la exportacion', () => {
  const a = E('a', { label: 'Salida de presión' })
  const b = E('b', { label: 'Salida de presión' })
  const c = E('c', { label: '1/2 pista: robo' })
  const p = planExport({ ...base, jobs: [{ name: 'L', events: [a, b, c] }], index: false })
  assert.deepEqual(p.map((e) => e.path), ['Salida de presión.mp4', 'Salida de presión (2).mp4', '1-2 pista- robo.mp4'])
  assert.deepEqual(planWarnings(p).adjusted.map((e) => e.event.id), ['c'])
  const fixed = planExport({ ...base, jobs: [{ name: 'L', events: [a, b] }], index: false, names: { b: 'Salida de presión 2' } })
  assert.deepEqual(fixed.map((e) => e.path), ['Salida de presión.mp4', 'Salida de presión 2.mp4'])
  assert.equal(planWarnings(fixed).renamed.length, 0)
  assert.equal(a.label, 'Salida de presión') // el corte no se modifica
})

test('video comun: un archivo con todos los tramos (y los solapados se unen si se pide)', () => {
  const j = [{ name: 'Mi lista', events: [e2, e3] }] // 400 y 402: sus tramos se solapan
  const sep = planExport({ ...base, jobs: j, clips: false, joined: true, index: false })
  assert.equal(sep.length, 1)
  assert.equal(sep[0].kind, 'joined')
  assert.equal(sep[0].path, 'Mi lista.mp4')
  assert.equal(sep[0].segments.length, 2)
  const merged = planExport({ ...base, jobs: j, clips: false, joined: true, merge: true, index: false })
  assert.equal(merged[0].segments.length, 1)
})

test('clips + video comun a la vez', () => {
  const p = planExport({ ...base, jobs: [{ name: 'L', events: [e1, e2] }], clips: true, joined: true, index: true })
  assert.deepEqual(summarizePlan(p).count, { clip: 2, joined: 1, index: 1 })
})

test('video comun con dibujos: WebM, o MP4 si se convierte', () => {
  const j = [{ name: 'L', events: [e1] }]
  assert.equal(planExport({ ...base, jobs: j, clips: false, joined: true, annotated: true, index: false })[0].path, 'L (con dibujos).webm')
  assert.equal(planExport({ ...base, jobs: j, clips: false, joined: true, annotated: true, mp4: true, index: false })[0].path, 'L (con dibujos).mp4')
})

test('varias listas: una carpeta por lista, con nombres unicos aunque se repitan', () => {
  const jobs = [
    { name: 'Acción: Tiro', events: [e1, e2] },
    { name: 'Acción: Pérdida', events: [e3] },
    { name: 'Acción: Tiro', events: [e1] }, // mismo nombre
    { name: 'Vacía', events: [] }, // se ignora
  ]
  const p = planExport({ ...base, jobs, joined: true, index: true })
  const dirs = [...new Set(p.map((e) => e.path.split('/')[0]))]
  assert.deepEqual(dirs, ['Acción- Tiro', 'Acción- Pérdida', 'Acción- Tiro (2)'])
  assert.equal(new Set(p.map((e) => e.path)).size, p.length)
  assert.ok(p.some((e) => e.path === 'Acción- Tiro/Acción- Tiro.mp4' && e.kind === 'joined'))
})

test('sin video cargado solo se puede exportar el indice', () => {
  const p = planExport({ ...base, jobs: [{ name: 'L', events: [e1] }], joined: true, withVideo: false })
  assert.deepEqual(p.map((e) => e.kind), ['index'])
})

test('fotogramas: solo de las jugadas con dibujos', () => {
  const p = planExport({ ...base, jobs: [{ name: 'L', events: [e1, e2] }], clips: false, frames: true, index: false, hasDrawing: (ev) => ev.id === 'e2' })
  assert.equal(p.length, 1)
  assert.equal(p[0].path, 'Tiro.png') // mismo nombre del corte, extension de imagen
})

test('CSV en español: separador ;, BOM, comillas y proteccion de formulas', () => {
  const csv = toCsv([['a', 'b;c', 'd"e', '=SUMA(1)']])
  assert.equal(csv, '﻿a;"b;c";"d""e";\'=SUMA(1)\r\n')
  const idx = buildIndexCsv([e1, e3], { panels, players, duration: 3000, clipNames: { e1: 'x.mp4' } })
  const lines = idx.replace('﻿', '').trim().split('\r\n')
  assert.equal(lines[0], 'Nº;Acción;Equipo;Subcategorías;Fase;Tiempo;Inicio del clip;Fin del clip;Zona;Portería;Jugadores;Notas;Archivo')
  assert.equal(lines[1], '1;Tiro;;Resultado: Fuera;Ataque;1:40;1:34;1:44;;;9 Nueve;"palo; y ""fuera""";x.mp4')
  assert.equal(lines[2].split(';')[1], 'Pérdida')
})

test('nombre por defecto del zip / carpeta', () => {
  assert.equal(defaultRootName('Noia vs Rival', [{ name: 'Acción: Tiro' }]), 'Noia vs Rival - Acción- Tiro')
  assert.equal(defaultRootName('Noia vs Rival', [{ name: 'A' }, { name: 'B' }]), 'Noia vs Rival - listas')
})

// ---- ejecucion con cortador y destinos simulados ----

function fakeCutter() {
  const files = new Map()
  let n = 0
  const log = { cuts: [], removed: [], concats: [], closed: false }
  return {
    log,
    async cut(start, end) { const name = `c${n++}`; files.set(name, new TextEncoder().encode(`[${start}-${end}]`)); log.cuts.push([start, end]); return name },
    async read(name) { return files.get(name) },
    async concat(names) { log.concats.push(names.length); return new TextEncoder().encode(names.map((x) => new TextDecoder().decode(files.get(x))).join('+')) },
    async remove(name) { log.removed.push(name); files.delete(name) },
    async close() { log.closed = true },
  }
}
const fakeSink = () => {
  const out = new Map()
  return { out, state: {}, async add(p, d) { out.set(p, d) }, async finish() { this.state.finished = true; return 'aqui' }, async abort() { this.state.aborted = true } }
}

test('ejecutar: corta cada tramo una sola vez aunque salga en varios archivos y en varias listas', async () => {
  const jobs = [{ name: 'A', events: [e1, e2] }, { name: 'B', events: [e2] }]
  const entries = planExport({ ...base, jobs, joined: true, index: true })
  const cutter = fakeCutter()
  const sink = fakeSink()
  const res = await runPlan({ entries, getCutter: async () => cutter, sink })
  assert.equal(res.failed.length, 0)
  assert.equal(res.written, entries.length)
  assert.deepEqual(cutter.log.cuts.length, 2, 'e1 y e2 se cortan una vez cada uno')
  assert.equal(cutter.log.removed.length, 2, 'se liberan al terminar de usarse')
  assert.equal(cutter.log.closed, true)
  assert.equal(sink.state.finished, true)
  assert.equal(new TextDecoder().decode(sink.out.get('A/A.mp4')), '[94-104]+[394-404]')
  assert.equal(new TextDecoder().decode(sink.out.get('B/B.mp4')), '[394-404]', 'un solo tramo: sin concatenar')
  assert.equal(cutter.log.concats.length, 1)
})

test('ejecutar: un clip que falla no tumba el resto y se informa', async () => {
  const entries = planExport({ ...base, jobs: [{ name: 'L', events: [e1, e2, e3] }], index: true })
  const cutter = fakeCutter()
  const realCut = cutter.cut
  cutter.cut = async (s, e) => { if (s === 394) throw new Error('corte roto'); return realCut(s, e) }
  const sink = fakeSink()
  const res = await runPlan({ entries, getCutter: async () => cutter, sink })
  assert.equal(res.failed.length, 1)
  assert.equal(res.failed[0].path, "Tiro (2).mp4")
  assert.equal(res.failed[0].error, 'corte roto')
  assert.equal(res.written, entries.length - 1)
  assert.equal(sink.state.finished, true)
})

test('ejecutar: cancelar descarta y no cierra el destino como terminado', async () => {
  const entries = planExport({ ...base, jobs: [{ name: 'L', events: [e1, e2, e3] }], index: false })
  const sink = fakeSink()
  let calls = 0
  const res = await runPlan({ entries, getCutter: async () => fakeCutter(), sink, shouldCancel: () => ++calls > 2 })
  assert.equal(res.cancelled, true)
  assert.equal(sink.state.aborted, true)
  assert.equal(sink.state.finished, undefined)
})

test('ejecutar: solo indice no necesita ni abre el video', async () => {
  const entries = planExport({ ...base, jobs: [{ name: 'L', events: [e1] }], withVideo: false })
  const sink = fakeSink()
  let opened = false
  const res = await runPlan({ entries, getCutter: async () => { opened = true; return fakeCutter() }, sink })
  assert.equal(res.written, 1)
  assert.equal(opened, false)
})

test('ejecutar: video comun con dibujos usa el grabador y no el cortador', async () => {
  const entries = planExport({ ...base, jobs: [{ name: 'L', events: [e1] }], clips: false, joined: true, annotated: true, index: false })
  const sink = fakeSink()
  const res = await runPlan({
    entries, sink, getCutter: async () => { throw new Error('no debe abrirse') },
    record: async ({ segments, mp4 }) => new Blob([`rec ${segments.length} ${mp4}`]),
  })
  assert.equal(res.written, 1)
  assert.equal(await sink.out.get('L (con dibujos).webm').text(), 'rec 1 false')
})

test('destino zip: un .zip con las carpetas por lista', async () => {
  const jobs = [{ name: 'A', events: [e1] }, { name: 'B', events: [e2] }]
  const entries = planExport({ ...base, jobs, index: true })
  let saved
  const sink = createZipSink({ JSZip, zipName: 'x.zip', download: (blob, name) => { saved = { blob, name } } })
  const res = await runPlan({ entries, getCutter: async () => fakeCutter(), sink })
  assert.equal(res.written, 4)
  assert.equal(saved.name, 'x.zip')
  const zip = await JSZip.loadAsync(await saved.blob.arrayBuffer())
  assert.deepEqual(Object.keys(zip.files).filter((n) => !zip.files[n].dir).sort(), ['A/A.csv', 'A/Tiro.mp4', 'B/B.csv', 'B/Tiro.mp4'])
  assert.equal(await zip.file('A/Tiro.mp4').async('string'), '[94-104]')
})

test('destino carpeta: archivos sueltos en subcarpetas, sin zip', async () => {
  const written = {}
  const dir = (path) => ({
    async getDirectoryHandle(name) { return dir(`${path}${name}/`) },
    async getFileHandle(name) {
      return { async createWritable() { return { async write(d) { written[`${path}${name}`] = d }, async close() {}, async abort() {} } } }
    },
  })
  const sink = createFolderSink({ rootHandle: dir(''), folderName: 'Partido' })
  const entries = planExport({ ...base, jobs: [{ name: 'A', events: [e1, e2] }, { name: 'B', events: [e3] }], index: false })
  const res = await runPlan({ entries, getCutter: async () => fakeCutter(), sink })
  assert.equal(res.written, 3)
  assert.deepEqual(Object.keys(written).sort(), ['Partido/A/Tiro (2).mp4', 'Partido/A/Tiro.mp4', 'Partido/B/Pérdida.mp4'])
})

test('destino descargas sueltas: nombres planos, uno a uno', async () => {
  const names = []
  const sink = createDownloadsSink({ download: (_b, n) => names.push(n), sleep: async () => {} })
  const entries = planExport({ ...base, jobs: [{ name: 'A', events: [e1] }, { name: 'B', events: [e3] }], index: false })
  await runPlan({ entries, getCutter: async () => fakeCutter(), sink })
  assert.deepEqual(names, ['A - Tiro.mp4', 'B - Pérdida.mp4'])
})
