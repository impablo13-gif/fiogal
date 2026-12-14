import test from 'node:test'
import assert from 'node:assert/strict'
import { DIMENSIONS, eventsFor, groupsFor, phaseOf, playlistName } from '../../src/atalaya/playlists.js'
import { zoneId, zoneIdLabel, zoneParent9, eventInZone, eventZoneLabel, ZONE_COUNT, eventPlayerIds } from '../../src/atalaya/model.js'

const panels = [{ id: 'pa', name: 'Ataque' }, { id: 'pd', name: 'Defensa' }]
const players = [{ id: 'p9', name: 'Nueve', number: '9' }, { id: 'p4', name: 'Cuatro', number: '4' }]
const E = (id, o) => ({ id, label: 'Gol', color: '#fff', panelId: 'pa', time: 0, tags: {}, zone: null, playerIds: [], ...o })
const events = [
  E('e1', { time: 30, zone: { x: 90, y: 50 }, playerIds: ['p9'] }),
  E('e2', { time: 10, label: 'Recuperación', panelId: 'pd', zone: { x: 5, y: 10 }, playerIds: ['p4', 'p9'] }),
  E('e3', { time: 20, label: 'Gol', tags: { 'npa-fase': 'ABP' }, zone: { x: 83, y: 50 }, zoneCoarse: true, playerIds: ['p9'] }),
  E('e4', { time: 40, label: 'Pérdida', panelId: 'pd' }),
]
const ctx = { panels, players }

test('el campo tiene 18 zonas, numeradas de la porteria propia a la rival', () => {
  assert.equal(ZONE_COUNT, 18)
  assert.equal(zoneId({ x: 0, y: 0 }), 1)
  assert.equal(zoneId({ x: 100, y: 100 }), 18)
  assert.equal(zoneId({ x: 90, y: 50 }), 17) // ataque 2 centro
  const ids = new Set()
  for (let x = 2; x < 100; x += 4) for (let y = 5; y < 100; y += 10) ids.add(zoneId({ x, y }))
  assert.equal(ids.size, 18)
  assert.equal(zoneIdLabel(1), 'Z1 · Defensa 1 Izquierda')
})

test('zona gruesa (NPA STATS) cuenta para las dos zonas de su tercio, no para otras', () => {
  const coarse = E('c', { zone: { x: 83, y: 50 }, zoneCoarse: true }) // tercio ataque, carril centro
  assert.equal(eventInZone(coarse, 14), true) // Ataque 1 centro
  assert.equal(eventInZone(coarse, 17), true) // Ataque 2 centro
  assert.equal(eventInZone(coarse, 8), false)
  assert.equal(eventInZone(coarse, 16), false) // otro carril
  assert.equal(zoneParent9(14), zoneParent9(17))
  assert.equal(eventZoneLabel(coarse), 'Ataque centro (NPA)')
})

test('lista por accion: ordenada por tiempo', () => {
  assert.deepEqual(eventsFor({ dim: 'action', value: 'Gol' }, events, ctx).map((e) => e.id), ['e3', 'e1'])
})

test('fase: usa la fase de NPA STATS si la hay y si no el panel', () => {
  assert.equal(phaseOf(events[2], panels), 'ABP')
  assert.equal(phaseOf(events[0], panels), 'Ataque')
  assert.deepEqual(eventsFor({ dim: 'phase', value: 'Defensa' }, events, ctx).map((e) => e.id), ['e2', 'e4'])
})

test('jugador: una jugada con varios jugadores aparece en la lista de cada uno', () => {
  assert.deepEqual(eventsFor({ dim: 'player', value: 'p9' }, events, ctx).map((e) => e.id), ['e2', 'e3', 'e1'])
  assert.deepEqual(eventsFor({ dim: 'player', value: 'p4' }, events, ctx).map((e) => e.id), ['e2'])
})

test('zona: la lista de una zona exacta y la de una zona con jugadas gruesas', () => {
  assert.deepEqual(eventsFor({ dim: 'zone', value: '17' }, events, ctx).map((e) => e.id), ['e3', 'e1'])
  assert.deepEqual(eventsFor({ dim: 'zone', value: '1' }, events, ctx).map((e) => e.id), ['e2'])
})

test('groupsFor: solo grupos con jugadas y con su recuento', () => {
  const a = groupsFor('action', events, ctx)
  assert.deepEqual(a.map((g) => [g.value, g.count]), [['Gol', 2], ['Recuperación', 1], ['Pérdida', 1]])
  const p = groupsFor('player', events, ctx)
  assert.deepEqual(p.map((g) => [g.label, g.count]), [['4 · Cuatro', 1], ['9 · Nueve', 3]])
  const z = groupsFor('zone', events, ctx)
  assert.ok(z.every((g) => g.count > 0))
  assert.deepEqual(z.map((g) => g.value), ['1', '14', '17'])
  assert.equal(DIMENSIONS.length, 7)
})

test('playlistName y compatibilidad con el campo antiguo playerId', () => {
  assert.equal(playlistName({ dim: 'zone', value: '8' }, ctx), 'Zona (18): Z8 · Medio 1 Centro')
  assert.deepEqual(eventPlayerIds({ playerId: 'x' }), ['x'])
  assert.deepEqual(eventPlayerIds({ playerId: null }), [])
})

// ---- Subcategorias (grupos de etiquetas) ----
import { codesOf } from '../../src/atalaya/playlists.js'
import { shotButton, createButton, createGroupField, defaultPanels } from '../../src/atalaya/model.js'

const shotPanels = () => {
  const b = shotButton()
  const other = { ...createButton({ name: 'Esquina', color: '#111' }), fields: [createGroupField('Destino', ['1er palo', '2º palo']), createGroupField('Acción', ['Gol', 'Despeje'])] }
  return { panels: [{ id: 'pa', name: 'Ataque', buttons: [b, other] }], shot: b, corner: other }
}
const T = (id, buttonId, label, tags, time = 0) => ({ id, buttonId, label, color: '#00f', panelId: 'pa', time, tags, zone: null, playerIds: [] })

test('el boton Tiro es unico y trae sus subcategorias por defecto', () => {
  const shots = defaultPanels().flatMap((p) => p.buttons).filter((b) => /^Tiro/.test(b.name))
  assert.equal(shots.length, 1)
  assert.equal(shots[0].name, 'Tiro')
  assert.equal(shots[0].quick, true)
  assert.deepEqual(shots[0].fields[0].options, ['Gol', 'A puerta', 'Al palo', 'Fuera', 'Bloqueado', 'Parada'])
})

test('codesOf: una subcategoria elegida; sin elegir -> "sin codificar"; boton con varios grupos usa Grupo: Opcion', () => {
  const { panels, shot, corner } = shotPanels()
  const f = shot.fields[0].id
  assert.deepEqual(codesOf(T('a', shot.id, 'Tiro', { [f]: 'Fuera' }), panels).map((c) => c.label), ['Tiro › Fuera'])
  assert.deepEqual(codesOf(T('b', shot.id, 'Tiro', {}), panels).map((c) => c.label), ['Tiro › sin codificar'])
  const c = codesOf(T('c', corner.id, 'Esquina', { [corner.fields[0].id]: '1er palo', [corner.fields[1].id]: 'Gol' }), panels)
  assert.deepEqual(c.map((x) => x.label), ['Esquina › Destino: 1er palo', 'Esquina › Acción: Gol'])
  assert.deepEqual(codesOf(T('d', 'borrado', 'X', {}), panels), []) // boton ya inexistente: no rompe
})

test('grupos y listas por subcategoria: orden del usuario, recuentos y "sin codificar"', () => {
  const { panels, shot } = shotPanels()
  const f = shot.fields[0].id
  const evs = [
    T('1', shot.id, 'Tiro', { [f]: 'Fuera' }, 10),
    T('2', shot.id, 'Tiro', { [f]: 'Gol' }, 5),
    T('3', shot.id, 'Tiro', { [f]: 'Fuera' }, 30),
    T('4', shot.id, 'Tiro', {}, 40),
  ]
  const ctx = { panels, players: [] }
  const g = groupsFor('code', evs, ctx)
  assert.deepEqual(g.map((x) => [x.label, x.count]), [['Tiro › Gol', 1], ['Tiro › Fuera', 2], ['Tiro › sin codificar', 1]])
  assert.deepEqual(eventsFor({ dim: 'code', value: g[1].value }, evs, ctx).map((e) => e.id), ['1', '3'])
  assert.equal(playlistName({ dim: 'code', value: g[1].value, label: g[1].label }, ctx), 'Subcategoría: Tiro › Fuera')
})

test('multi-seleccion: una jugada aparece en la lista de cada opcion marcada', () => {
  const b = { ...createButton({ name: 'Ataque', color: '#111' }), fields: [createGroupField('Medios', ['Cortina', 'Bloqueo'], 'multi')] }
  const panels = [{ id: 'pa', name: 'X', buttons: [b] }]
  const ev = T('m', b.id, 'Ataque', { [b.fields[0].id]: ['Cortina', 'Bloqueo'] })
  assert.deepEqual(codesOf(ev, panels).map((c) => c.option), ['Cortina', 'Bloqueo'])
})

// ---- Porteria: disparo visual ----
import { goalZoneKind, goalZoneRegionLabel, suggestShotResult } from '../../src/atalaya/model.js'

test('porteria: dentro = a puerta, poste/larguero = al palo, fuera del marco = fuera (el suelo no es poste)', () => {
  assert.equal(suggestShotResult({ x: 50, y: 50 }), 'A puerta')
  assert.equal(suggestShotResult({ x: 99, y: 60 }), 'Al palo') // poste derecho
  assert.equal(suggestShotResult({ x: 40, y: 1 }), 'Al palo') // larguero
  assert.equal(suggestShotResult({ x: 101, y: 60 }), 'Al palo') // pegado por fuera al poste
  assert.equal(suggestShotResult({ x: -30, y: 50 }), 'Fuera')
  assert.equal(suggestShotResult({ x: 50, y: -40 }), 'Fuera') // por encima del larguero
  assert.equal(suggestShotResult({ x: 50, y: 108 }), 'Fuera') // bajo el suelo
  assert.equal(suggestShotResult({ x: 50, y: 99 }), 'A puerta') // raso, junto al suelo: dentro
  assert.equal(suggestShotResult(null), null)
  assert.equal(goalZoneKind({ x: 50, y: 50 }), 'dentro')
})

test('porteria: etiqueta 3x3 dentro del marco y lista por zona de porteria', () => {
  assert.equal(goalZoneRegionLabel({ x: 20, y: 15 }), 'Arriba Izquierda')
  assert.equal(goalZoneRegionLabel({ x: 80, y: 80 }), 'Abajo Derecha')
  assert.equal(goalZoneRegionLabel({ x: -50, y: 20 }), 'Fuera')
  const evs = [
    { id: 'a', label: 'Tiro', goalZone: { x: 20, y: 15 }, time: 2, tags: {}, panelId: 'x' },
    { id: 'b', label: 'Tiro', goalZone: { x: 25, y: 20 }, time: 1, tags: {}, panelId: 'x' },
    { id: 'c', label: 'Tiro', goalZone: { x: -50, y: 20 }, time: 3, tags: {}, panelId: 'x' },
    { id: 'd', label: 'Tiro', goalZone: null, time: 4, tags: {}, panelId: 'x' },
  ]
  const g = groupsFor('goal', evs, { panels: [] })
  assert.deepEqual(g.map((x) => [x.value, x.count]), [['Arriba Izquierda', 2], ['Fuera', 1]])
  assert.deepEqual(eventsFor({ dim: 'goal', value: 'Arriba Izquierda' }, evs, {}).map((e) => e.id), ['b', 'a'])
})

test('un corte renombrado conserva la categoria de su boton en listas por accion y grupos', async () => {
  const { categoryOf, eventsFor, groupsFor } = await import('../../src/atalaya/playlists.js')
  const { createButton, createEvent, createPanel } = await import('../../src/atalaya/model.js')
  const panel = createPanel('LongoMatch · PABLO#')
  panel.buttons = [createButton({ name: 'AP' }), createButton({ name: 'DP' })]
  const [ap, dp] = panel.buttons
  const a = { ...createEvent({ panelId: panel.id, button: ap, time: 10 }), label: 'AP' }
  const b = { ...createEvent({ panelId: panel.id, button: ap, time: 20 }), label: 'Salida 3-1 buena' } // renombrado
  const c = { ...createEvent({ panelId: panel.id, button: dp, time: 30 }), label: 'DP' }
  const ctx = { panels: [panel], teams: {} }
  assert.equal(categoryOf(b, ctx.panels), 'AP')
  assert.deepEqual(eventsFor({ dim: 'action', value: 'AP' }, [a, b, c], ctx).map((e) => e.time), [10, 20])
  const groups = groupsFor('action', [a, b, c], ctx)
  assert.deepEqual(groups.map((g) => [g.label, g.count]), [['AP', 2], ['DP', 1]])
  // sin boton (borrado) vale su propio nombre
  assert.equal(categoryOf({ ...b, buttonId: 'x' }, ctx.panels), 'Salida 3-1 buena')
  // si cambia el nombre del boton, la categoria sigue al boton
  const renamedPanel = { ...panel, buttons: [{ ...ap, name: 'Apoyo' }, dp] }
  assert.equal(categoryOf(b, [renamedPanel]), 'Apoyo')
})
