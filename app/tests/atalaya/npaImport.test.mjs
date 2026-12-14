import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import {
  parseNpaFile, extractEvents, mapToVideoTime, planImport, applyImport, resyncImported,
  npaZoneToXY, NPA_CATEGORIES, rosterForMatch,
} from '../../src/atalaya/npaImport.js'
import { createProject, normalizeProject } from '../../src/atalaya/model.js'

// ---- DATOS SINTETICOS (claramente identificados; no son un partido real) ----
// Estructura identica a la que genera npa-stats (campos verificados en su codigo).
const SYNTH_MATCH = {
  date: '2099-01-01T10:00:00.000Z', rivalName: 'RIVAL SINTETICO', teamGoals: 1, rivalScore: 0, halfLength: 20,
  goalEvents: [
    { id: 'g1', type: 'for', authorId: 'p2', authorName: 'Jugador 2', phase: 'ABP', half: 1, remaining: 1197, zone: 'ataque-centro' },
    { id: 'g2', type: 'against', authorId: null, authorName: null, phase: '5x4', half: 2, remaining: 600 },
  ],
  disciplineEvents: [
    { id: 'd1', type: 'fouls', playerId: 'p3', playerName: 'Jugador 3', playerNumber: 3, half: 1, remaining: 900, zone: 'medio-izq' },
    { id: 'd2', type: 'yellow', playerId: 'p3', playerName: 'Jugador 3', playerNumber: 3, half: 1, remaining: 899, zone: null },
  ],
  zonedEvents: [
    { id: 'z1', key: 'shotsOn', playerId: 'p2', playerName: 'Jugador 2', playerNumber: 2, zone: 'ataque-der', half: 1, remaining: 1000 },
    { id: 'z2', key: 'turnovers', playerId: 'p4', playerName: 'Jugador 4', playerNumber: 4, zone: 'def-centro', half: 2, remaining: 300 },
  ],
}
const wrapCopia = (m) => JSON.stringify({ formato: 'npa-stats-copia', version: 1, datos: { 'matches:team-x:2099-01-01': JSON.stringify(m), 'roster:team-x': '[]' } })

const baseProject = () => normalizeProject(createProject('Test'))
const allCats = () => new Set(Object.keys(NPA_CATEGORIES))

test('parseNpaFile: copia de seguridad y partido; rechaza formatos desconocidos', () => {
  const c = parseNpaFile(wrapCopia(SYNTH_MATCH))
  assert.equal(c.kind, 'copia')
  assert.equal(c.matches.length, 1)
  const p = parseNpaFile(JSON.stringify({ formato: 'npa-stats-partido', version: 1, equipo: 'X', partido: SYNTH_MATCH }))
  assert.equal(p.kind, 'partido')
  assert.throws(() => parseNpaFile('no es json'), /JSON válido/)
  assert.throws(() => parseNpaFile(JSON.stringify({ formato: 'otra-cosa' })), /Formato no reconocido/)
  assert.throws(() => parseNpaFile(JSON.stringify({ formato: 'npa-stats-copia', datos: { 'roster:x': '[]' } })), /no contiene partidos/)
})

test('extractEvents: tiempo transcurrido = duracion de la parte - reloj restante', () => {
  const { events, issues } = extractEvents(SYNTH_MATCH, 'k')
  assert.equal(issues.length, 0)
  assert.equal(events.length, 6)
  const g1 = events.find((e) => e.srcId === 'g1')
  assert.equal(g1.elapsed, 3) // 1200 - 1197
  assert.equal(g1.category, 'goalFor')
  assert.equal(events.find((e) => e.srcId === 'g2').category, 'goalAgainst')
})

test('el dorsal del autor de un gol se toma de la plantilla del partido (por id o por nombre)', () => {
  const m = { halfLength: 20, players: [{ id: 'p2', name: 'Jugador 2', number: 2 }, { name: 'Sin Id', number: 9 }],
    goalEvents: [{ id: 'a', type: 'for', authorId: 'p2', authorName: 'Jugador 2', half: 1, remaining: 10 }, { id: 'b', type: 'for', authorId: null, authorName: 'Sin Id', half: 1, remaining: 20 }] }
  const { events } = extractEvents(m, 'k')
  assert.deepEqual(events.map((e) => e.playerNumber), [2, 9])
})

test('extractEvents: descarta eventos incompletos o fuera de rango y lo informa', () => {
  const bad = {
    halfLength: 20,
    goalEvents: [{ id: 'a', type: 'for', half: 1 }, { id: 'b', type: 'for', half: 1, remaining: 5000 }, { id: 'c', type: 'for', remaining: 10 }],
    zonedEvents: [{ id: 'd', key: 'inventado', half: 1, remaining: 10 }],
  }
  const { events, issues } = extractEvents(bad, 'k')
  assert.equal(events.length, 0)
  assert.equal(issues.length, 4)
})

test('prorroga: la parte 3 dura 3 minutos', () => {
  const { events } = extractEvents({ halfLength: 20, goalEvents: [{ id: 'o', type: 'for', half: 3, remaining: 170 }] }, 'k')
  assert.equal(events[0].elapsed, 10) // 180 - 170
})

test('npaZoneToXY: la zona NPA cae en la misma region que la etiqueta de Atalaya', () => {
  assert.deepEqual(npaZoneToXY('ataque-centro'), { x: 83, y: 50 })
  assert.deepEqual(npaZoneToXY('def-izq'), { x: 17, y: 17 })
  assert.equal(npaZoneToXY('x-y'), null)
  assert.equal(npaZoneToXY(null), null)
})

test('mapToVideoTime: sin inicio de parte no se calcula nada', () => {
  assert.equal(mapToVideoTime(10, 1, { halves: {} }), null)
  assert.equal(mapToVideoTime(10, 2, { halves: { 1: { start: 5 } } }), null)
})

test('mapToVideoTime: desfase simple y anclas que corrigen la deriva', () => {
  const sync = { halves: { 1: { start: 100 } } }
  assert.equal(mapToVideoTime(60, 1, sync), 160)
  // una parada de 20s ocurrida antes del segundo 300 del reloj: ancla = (reloj 300 -> video 420)
  const anchors = [{ half: 1, elapsed: 300, videoTime: 420 }]
  assert.equal(mapToVideoTime(0, 1, sync, anchors), 100)
  assert.equal(mapToVideoTime(150, 1, sync, anchors), 100 + (420 - 100) * 0.5) // interpolacion
  assert.equal(mapToVideoTime(400, 1, sync, anchors), 520) // extrapola con pendiente 1 tras la ultima ancla
})

test('planImport/applyImport: crea jugadas con jugador, zona, fase y vinculo al evento original', () => {
  const { events } = extractEvents(SYNTH_MATCH, 'k')
  let p = baseProject()
  p.npaSync = { halves: { 1: { start: 100 }, 2: { start: 1500 } } }
  const rows = planImport(p, 'k', events, { categories: allCats(), preRoll: 8, postRoll: 6, duration: 4000 })
  assert.ok(rows.every((r) => r.status === 'nuevo'))
  const { project, stats } = applyImport(p, 'k', rows)
  assert.equal(stats.added, 6)
  const g1 = project.events.find((e) => e.source.srcId === 'g1')
  assert.equal(g1.time, 103) // 100 + 3
  assert.equal(g1.preRoll, 8)
  assert.equal(g1.postRoll, 6)
  assert.equal(g1.tags['npa-fase'], 'ABP')
  assert.deepEqual(g1.zone, { x: 83, y: 50 })
  const player = project.players.find((pl) => pl.id === project.events.find((e) => e.source.srcId === 'd1').playerId)
  assert.equal(player.number, '3')
  assert.ok(project.panels.some((pa) => pa.npa))
})

test('reimportar el mismo archivo no duplica jugadas ni jugadores', () => {
  const { events } = extractEvents(SYNTH_MATCH, 'k')
  let p = baseProject()
  p.npaSync = { halves: { 1: { start: 100 }, 2: { start: 1500 } } }
  const opts = { categories: allCats(), preRoll: 8, postRoll: 6, duration: 4000 }
  let res = applyImport(p, 'k', planImport(p, 'k', events, opts))
  const n = res.project.events.length
  const nPlayers = res.project.players.length
  res = applyImport(res.project, 'k', planImport(res.project, 'k', events, opts))
  assert.equal(res.project.events.length, n)
  assert.equal(res.project.players.length, nPlayers)
  assert.equal(res.stats.added, 0)
  assert.equal(res.stats.unchanged, n)
})

test('corregir el desfase y regenerar actualiza las jugadas no fijadas, pero respeta las fijadas a mano', () => {
  const { events } = extractEvents(SYNTH_MATCH, 'k')
  let p = baseProject()
  p.npaSync = { halves: { 1: { start: 100 }, 2: { start: 1500 } } }
  const opts = { categories: allCats(), preRoll: 8, postRoll: 6, duration: 4000 }
  p = applyImport(p, 'k', planImport(p, 'k', events, opts)).project
  // el usuario fija a mano el gol g1 (sale en el video en 111)
  p = { ...p, events: p.events.map((e) => (e.source.srcId === 'g1' ? { ...e, time: 111, timeLocked: true } : e)) }
  // y corrige el inicio de la parte 1 a 90
  p.npaSync = { halves: { ...p.npaSync.halves, 1: { start: 90 } } }
  const { project, changed } = resyncImported(p, 'k', 4000)
  assert.ok(changed > 0)
  assert.equal(project.events.find((e) => e.source.srcId === 'g1').time, 111) // fijado: intacto
  // d1 (elapsed 300): ancla g1 (elapsed 3 -> 111) fija la deriva; extrapola con pendiente 1
  const d1 = project.events.find((e) => e.source.srcId === 'd1')
  assert.equal(d1.time, 111 + (300 - 3))
})

test('sin sincronizacion no se importa nada y se avisa por fila', () => {
  const { events } = extractEvents(SYNTH_MATCH, 'k')
  const p = baseProject()
  const rows = planImport(p, 'k', events, { categories: allCats(), preRoll: 8, postRoll: 6 })
  assert.ok(rows.every((r) => r.status === 'sin-sync'))
  const { project, stats } = applyImport(p, 'k', rows)
  assert.equal(stats.added, 0)
  assert.equal(project.events.length, 0)
})

test('eventos fuera de la duracion del video se marcan y no se importan', () => {
  const { events } = extractEvents(SYNTH_MATCH, 'k')
  const p = baseProject()
  p.npaSync = { halves: { 1: { start: 100 }, 2: { start: 1500 } } }
  const rows = planImport(p, 'k', events, { categories: allCats(), preRoll: 8, postRoll: 6, duration: 1000 })
  assert.ok(rows.some((r) => r.status === 'fuera'))
  assert.ok(rows.filter((r) => r.status === 'fuera').every((r) => r.time > 1000))
})

test('filtrar categorias: solo se importan las seleccionadas', () => {
  const { events } = extractEvents(SYNTH_MATCH, 'k')
  const p = baseProject()
  p.npaSync = { halves: { 1: { start: 100 }, 2: { start: 1500 } } }
  const rows = planImport(p, 'k', events, { categories: new Set(['goalFor']), preRoll: 8, postRoll: 6, duration: 4000 })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].ev.srcId, 'g1')
})

test('casi duplicados (misma categoria y jugador en pocos segundos) se marcan', () => {
  const m = { halfLength: 20, zonedEvents: [
    { id: 'a', key: 'turnovers', playerNumber: 4, playerName: 'J4', zone: 'def-izq', half: 1, remaining: 1000 },
    { id: 'b', key: 'turnovers', playerNumber: 4, playerName: 'J4', zone: 'def-izq', half: 1, remaining: 998 },
    { id: 'c', key: 'turnovers', playerNumber: 5, playerName: 'J5', zone: 'def-izq', half: 1, remaining: 998 },
  ] }
  const { events } = extractEvents(m, 'k')
  const p = baseProject()
  p.npaSync = { halves: { 1: { start: 0 } } }
  const rows = planImport(p, 'k', events, { categories: allCats(), preRoll: 8, postRoll: 6, dedupeNear: 3 })
  assert.deepEqual(rows.map((r) => r.status), ['nuevo', 'duplicado', 'nuevo'])
})

// ---- Datos REALES de NPA STATS (solo si el archivo existe en esta maquina) ----
const REAL = process.env.NPA_COPIA || ''
test('archivo real de copia de seguridad de NPA STATS: se lee y sus goles se convierten en eventos', { skip: !existsSync(REAL) }, () => {
  const parsed = parseNpaFile(readFileSync(REAL, 'utf8'))
  assert.equal(parsed.kind, 'copia')
  const withGoals = parsed.matches.find((m) => (m.match.goalEvents || []).length > 0)
  assert.ok(withGoals, 'se esperaba al menos un partido con goles')
  const { events, issues } = extractEvents(withGoals.match, withGoals.key)
  assert.equal(issues.length, 0)
  assert.equal(events.length, withGoals.match.goalEvents.length)
  assert.ok(events.every((e) => e.elapsed >= 0 && e.elapsed <= 1200))
})

// ---- Fotos y jugadores enlazados a NPA STATS (plantilla de la copia de seguridad) ----
test('la plantilla de la copia NO aporta fotos (privacidad: menores); autor y asistente quedan como jugadores del corte con su rol', () => {
  const roster = [
    { id: 'p2', name: 'Jugador 2', number: 2, photo: 'data:image/jpeg;base64,AAAA' },
    { id: 'p7', name: 'Jugador 7', number: 7, photo: 'data:image/jpeg;base64,BBBB' },
  ]
  const raw = JSON.stringify({ formato: 'npa-stats-copia', datos: {
    'matches:team-x:2099': JSON.stringify({ date: '2099-01-01', halfLength: 20, goalEvents: [
      { id: 'g', type: 'for', authorId: 'p2', authorName: 'Jugador 2', assistId: 'p7', assistName: 'Jugador 7', phase: 'ABP', half: 1, remaining: 1100, zone: 'ataque-izq' },
    ] }),
    'roster:team-x': JSON.stringify(roster),
  } })
  const parsed = parseNpaFile(raw)
  assert.equal(parsed.rosters['team-x'].length, 2)
  const { events } = extractEvents(parsed.matches[0].match, parsed.matches[0].key, rosterForMatch(parsed, parsed.matches[0].key))
  const p = baseProject()
  p.npaSync = { halves: { 1: { start: 0 } } }
  const { project } = applyImport(p, 'k', planImport(p, 'k', events, { categories: allCats(), preRoll: 8, postRoll: 6 }))
  const ev = project.events[0]
  assert.equal(ev.playerIds.length, 2)
  assert.equal(ev.playerId, ev.playerIds[0])
  const author = project.players.find((pl) => pl.id === ev.playerIds[0])
  const assist = project.players.find((pl) => pl.id === ev.playerIds[1])
  assert.equal(author.photo, null)   // FíoGal: las fotos están desactivadas
  assert.equal(assist.photo, null)
  assert.equal(ev.playerRoles[author.id], 'Autor')
  assert.equal(ev.playerRoles[assist.id], 'Asistencia')
  assert.equal(ev.zoneCoarse, true)
  assert.equal(ev.zoneKey, 'ataque-izq')
})

test('un jugador ya existente sin foto NO la recibe: las fotos están desactivadas; no se duplica', () => {
  const m = { halfLength: 20, zonedEvents: [{ id: 'z', key: 'recoveries', playerId: 'p4', playerName: 'Cuatro', playerNumber: 4, zone: 'def-izq', half: 1, remaining: 1000 }] }
  const roster = [{ id: 'p4', name: 'Cuatro', number: 4, photo: 'data:image/jpeg;base64,CCCC' }]
  const { events } = extractEvents(m, 'k', roster)
  const p = baseProject()
  p.players = [{ id: 'mine', name: 'Cuatro', number: '4', photo: null }]
  p.npaSync = { halves: { 1: { start: 0 } } }
  const { project } = applyImport(p, 'k', planImport(p, 'k', events, { categories: allCats(), preRoll: 8, postRoll: 6 }))
  assert.equal(project.players.length, 1)
  assert.equal(project.players[0].photo, null)
  assert.equal(project.players[0].npaId, 'p4')
  assert.deepEqual(project.events[0].playerIds, ['mine'])
})

// ---- Boton unico "Tiro" con subcategorias ----
import { migrateNpaEvents, NPA_BUTTONS } from '../../src/atalaya/npaImport.js'
import { codesOf } from '../../src/atalaya/playlists.js'

test('tiros y goles de NPA STATS se importan como UN boton "Tiro" con su subcategoria', () => {
  const m = {
    halfLength: 20,
    goalEvents: [{ id: 'g', type: 'for', authorName: 'Nueve', half: 1, remaining: 1190 }],
    zonedEvents: [
      { id: 'a', key: 'shotsOn', playerNumber: 9, playerName: 'Nueve', zone: 'ataque-centro', half: 1, remaining: 1100 },
      { id: 'b', key: 'shotsOff', playerNumber: 9, playerName: 'Nueve', zone: 'ataque-der', half: 1, remaining: 1000 },
      { id: 'c', key: 'shotsPost', playerNumber: 10, playerName: 'Diez', zone: 'ataque-izq', half: 1, remaining: 900 },
    ],
    disciplineEvents: [{ id: 'f', type: 'foulsReceived', playerNumber: 5, playerName: 'Cinco', half: 1, remaining: 800 }],
  }
  const { events } = extractEvents(m, 'k')
  const p = baseProject()
  p.npaSync = { halves: { 1: { start: 0 } } }
  const { project } = applyImport(p, 'k', planImport(p, 'k', events, { categories: allCats(), preRoll: 8, postRoll: 6 }))
  const tiros = project.events.filter((e) => e.label === 'Tiro')
  assert.equal(tiros.length, 4)
  assert.equal(new Set(tiros.map((e) => e.buttonId)).size, 1)
  const subs = tiros.map((e) => codesOf(e, project.panels)[0].option).sort()
  assert.deepEqual(subs, ['A puerta', 'Al palo', 'Fuera', 'Gol'])
  const falta = project.events.find((e) => e.label === 'Falta')
  assert.equal(codesOf(falta, project.panels)[0].label, 'Falta › Recibida')
  assert.ok(Object.keys(NPA_BUTTONS).includes('Tiro'))
})

test('migrateNpaEvents: importaciones antiguas (Gol a favor / Tiro a puerta) pasan al boton Tiro sin pisar lo codificado a mano', () => {
  const p = baseProject()
  p.panels = [...p.panels, { id: 'old', name: 'NPA STATS', npa: true, buttons: [{ id: 'npa-goalFor', name: 'Gol a favor', fields: [], npaKey: 'goalFor' }] }]
  const legacy = (id, label, raw, tags = {}) => ({
    id, panelId: 'old', buttonId: 'npa-' + raw, label, color: '#000', time: 5, preRoll: 8, postRoll: 6, tags, playerIds: [],
    source: { kind: 'npa-stats', matchKey: 'k', srcKey: 'k|' + id, rawCategory: raw, half: 1, elapsed: 3, remaining: 1197 },
  })
  p.events = [legacy('e1', 'Gol a favor', 'goalFor'), legacy('e2', 'Tiro a puerta', 'shotsOn'), legacy('e3', 'Tiro a puerta', 'shotsOn', { 'npa-tiro-resultado': 'Al palo' })]
  const migrated = migrateNpaEvents(p)
  const [a, b, c] = migrated.events
  assert.equal(a.label, 'Tiro')
  assert.equal(codesOf(a, migrated.panels)[0].option, 'Gol')
  assert.equal(codesOf(b, migrated.panels)[0].option, 'A puerta')
  assert.equal(codesOf(c, migrated.panels)[0].option, 'Al palo') // lo que ya estaba codificado se respeta
  assert.equal(migrateNpaEvents(migrated).events[0], migrated.events[0]) // idempotente
})
