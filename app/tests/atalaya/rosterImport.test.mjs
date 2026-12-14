import test from 'node:test'
import assert from 'node:assert/strict'
import { applyRosterImport, parseRosterCsv, parseRosterFile, planRosterImport, positionLabel } from '../../src/atalaya/rosterImport.js'

// Datos SINTETICOS con la misma estructura que las copias reales de NPA STATS
// (datos.teams + datos["roster:<id>"] = [{ id, name, number, position, isGK, photo }]).
const IMG = 'data:image/jpeg;base64,AAAA'
const roster = [
  { id: 'p1', name: 'Portero Uno', number: 1, position: 'POR', isGK: true, photo: null },
  { id: 'p2', name: 'Cierre Dos', number: 4, position: 'CIE', isGK: false, photo: IMG },
  { id: 'p3', name: 'Ala Tres', number: 7, position: 'ALA', isGK: false, photo: null },
]
const copia = (extra = {}) => JSON.stringify({
  formato: 'npa-stats-copia', version: 1, app: 'npa-stats', creada: '2026-08-14',
  datos: {
    teams: JSON.stringify([{ id: 't1', name: 'EQUIPO A', subtitle: '1º EQUIPO', crest: null }, { id: 't2', name: 'EQUIPO B' }]),
    'roster:t1': JSON.stringify(roster),
    'roster:t2': JSON.stringify([{ id: 'p1', name: 'Otro Jugador', number: 9, position: 'PIV', isGK: false, photo: null }]),
    'matches:t1:2026-01-01': JSON.stringify({ date: '2026-01-01' }),
    ...extra,
  },
})

test('copia de NPA STATS: una plantilla por equipo, con nombre del equipo, dorsal, posicion (sin foto: privacidad de menores)', () => {
  const r = parseRosterFile(copia())
  assert.equal(r.kind, 'npa-copia')
  assert.deepEqual(r.teams.map((t) => [t.id, t.name, t.subtitle, t.players.length]), [['t1', 'EQUIPO A', '1º EQUIPO', 3], ['t2', 'EQUIPO B', '', 1]])
  const [gk, , ala] = r.teams[0].players
  assert.deepEqual([gk.npaId, gk.name, gk.number, gk.position, gk.isGK, gk.photo], ['p1', 'Portero Uno', '1', 'POR', true, null])
  assert.equal(r.teams[0].players[1].photo, null)   // la foto del archivo se descarta
  assert.equal(ala.number, '7')
  assert.equal(positionLabel('POR'), 'Portero')
  assert.equal(positionLabel('XYZ'), 'XYZ')
})

test('una copia sin plantillas o una plantilla dañada no se inventan', () => {
  assert.throws(() => parseRosterFile(JSON.stringify({ formato: 'npa-stats-copia', datos: { 'matches:x:1': '{}' } })), /ninguna plantilla/)
  const r = parseRosterFile(copia({ 'roster:t3': '{rota' }))
  assert.equal(r.teams.length, 2) // t3 se ignora
})

test('la exportacion de un solo partido no trae plantilla y se explica', () => {
  assert.throws(() => parseRosterFile(JSON.stringify({ formato: 'npa-stats-partido', partido: { date: 'x' } })), /UN partido/)
})

test('formatos no reconocidos dan un error claro', () => {
  assert.throws(() => parseRosterFile('{"a":1}'), /Formato no reconocido/)
  assert.throws(() => parseRosterFile('{rota'), /JSON válido/)
  assert.throws(() => parseRosterFile('   '), /vacío/)
})

test('lista JSON suelta y CSV con cabecera (separador ; , o tabulador)', () => {
  const j = parseRosterFile(JSON.stringify([{ name: 'Ana', number: 3 }, { nombre: 'Luis', dorsal: '10', posicion: 'Portero' }]), 'mi plantilla.json')
  assert.equal(j.kind, 'json')
  assert.equal(j.teams[0].name, 'mi plantilla')
  assert.deepEqual(j.teams[0].players.map((p) => [p.name, p.number, p.isGK]), [['Ana', '3', false], ['Luis', '10', true]])
  const csv = parseRosterCsv('Nº;Nombre;Posición\r\n7;"Pérez, Ana";ALA\r\n1;Luis;POR\r\n')
  assert.deepEqual(csv.teams[0].players.map((p) => [p.number, p.name, p.position]), [['7', 'Pérez, Ana', 'ALA'], ['1', 'Luis', 'POR']])
  assert.equal(parseRosterFile('dorsal,name\n5,Eva').teams[0].players[0].name, 'Eva')
  assert.throws(() => parseRosterCsv('a;b\n1;2'), /columna del nombre/)
})

const incoming = () => parseRosterFile(copia()).teams[0].players

test('plan: plantilla vacia -> todos nuevos', () => {
  const rows = planRosterImport([], incoming())
  assert.deepEqual(rows.map((r) => r.status), ['nuevo', 'nuevo', 'nuevo'])
  assert.ok(rows.every((r) => r.action === 'añadir'))
})

test('plan: detecta iguales, datos nuevos que completar, conflictos de dorsal y errores', () => {
  const existing = [
    { id: 'a', name: 'Portero Uno', number: '1', photo: null }, // igual salvo posicion nueva -> completar
    { id: 'b', name: 'Cierre Dos', number: '4', photo: IMG, position: 'CIE', npaId: 'p2' }, // igual del todo
    { id: 'c', name: 'Otra Persona', number: '7' }, // dorsal 7 ocupado por otro -> conflicto
  ]
  const rows = planRosterImport(existing, [...incoming(), { name: '', number: '', line: 9 }, { name: 'X', number: 'abc', line: 10 }])
  assert.deepEqual(rows.map((r) => r.status), ['actualizar', 'igual', 'conflicto', 'error', 'error'])
  assert.equal(rows[0].action, 'completar')
  assert.deepEqual(rows[0].changes, ['position'])
  assert.equal(rows[2].action, 'omitir')
  assert.match(rows[2].problems[0], /dorsal 7 ya es de «Otra Persona»/)
})

test('plan: repetidos dentro del propio archivo', () => {
  const inc = incoming()
  const rows = planRosterImport([], [...inc, inc[0]])
  assert.equal(rows[3].status, 'repetido')
})

test('aplicar: añade nuevos sin tocar a los existentes ni cambiar sus ids', () => {
  const existing = [{ id: 'a', name: 'Portero Uno', number: '1', photo: null, notes: 'x' }]
  const rows = planRosterImport(existing, incoming())
  const { players, stats } = applyRosterImport(existing, rows)
  assert.equal(stats.added, 2)
  assert.equal(stats.completed, 1)
  assert.equal(players.length, 3)
  assert.equal(players[0].id, 'a')
  assert.equal(players[0].position, 'POR') // se completa lo vacio
  assert.equal(players[0].npaId, 'p1')
  assert.equal(players[0].notes, 'x') // lo demas se conserva
  assert.deepEqual(players.slice(1).map((p) => [p.name, p.number, p.position, p.fromNpa]), [['Cierre Dos', '4', 'CIE', true], ['Ala Tres', '7', 'ALA', true]])
  assert.equal(players[1].photo, null)
  assert.equal(existing.length, 1) // la entrada no se muta
  assert.equal(existing[0].position, undefined)
})

test('aplicar: nunca sobrescribe sin que el usuario lo elija; «omitir» no cambia nada', () => {
  const existing = [{ id: 'c', name: 'Otra Persona', number: '7', photo: IMG }]
  let rows = planRosterImport(existing, [{ npaId: 'p3', name: 'Ala Tres', number: '7', position: 'ALA', photo: null, line: 1 }])
  assert.equal(rows[0].status, 'conflicto')
  assert.deepEqual(applyRosterImport(existing, rows).players, existing) // omitir por defecto
  rows = rows.map((r) => ({ ...r, action: 'sobrescribir' }))
  const over = applyRosterImport(existing, rows)
  assert.equal(over.players[0].name, 'Ala Tres')
  assert.equal(over.players[0].photo, IMG) // sin foto en el archivo: no se borra la que habia
  assert.equal(over.stats.overwritten, 1)
  rows = rows.map((r) => ({ ...r, action: 'añadir' })) // añadir como jugador aparte
  assert.equal(applyRosterImport(existing, rows).players.length, 2)
})

test('aplicar: «completar» no pisa datos existentes distintos', () => {
  const existing = [{ id: 'a', name: 'Portero Uno', number: '1', photo: IMG, position: 'Portero', npaId: 'p1' }]
  const rows = planRosterImport(existing, [{ npaId: 'p1', name: 'Portero Uno', number: '1', position: 'POR', photo: 'data:image/jpeg;base64,BBBB', line: 1 }])
  assert.equal(rows[0].status, 'actualizar')
  assert.equal(rows[0].action, 'omitir') // hay datos distintos: se decide a mano
  const done = applyRosterImport(existing, rows.map((r) => ({ ...r, action: 'completar' })))
  assert.equal(done.players[0].position, 'Portero')
  assert.equal(done.players[0].photo, IMG)
})

test('privacidad: ninguna importación guarda fotos de jugadores aunque el archivo las traiga', async () => {
  const { FOTOS_PERMITIDAS } = await import('../../src/atalaya/privacidad.js')
  assert.equal(FOTOS_PERMITIDAS, false)
  const r = planRosterImport([], [{ npaId: 'x', name: 'Nueve', number: '9', position: 'ALA', photo: IMG, line: 1 }])
  const done = applyRosterImport([], r)
  assert.equal(done.players.length, 1)
  assert.ok(done.players.every((p) => !p.photo))
})
