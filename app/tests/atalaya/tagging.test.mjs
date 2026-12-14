import test from 'node:test'
import assert from 'node:assert/strict'
import {
  abpTwoTeamPanels, addLink, cloneButtonForOtherTeam, duplicateHotkeys, findButton, hotkeyFromEvent, hotkeyLabel,
  matchHotkey, moveButtonTo, periodEvent, propagateEdit, propagateTag, pruneLinks, resolveHotkey, setButtonSize, isPanelManual, setPanelManual, stripUsedHotkeys, syncTags, withClones,
} from '../../src/atalaya/tagging.js'
import { SHOT_OPTIONS, createEvent, normalizeProject, createProject, optionColor } from '../../src/atalaya/model.js'
import { codesOf, eventsFor, groupsFor, playlistName } from '../../src/atalaya/playlists.js'

const key = (code, mods = {}) => ({ code, key: code.replace(/^(Key|Digit)/, '').toLowerCase(), ctrlKey: false, altKey: false, shiftKey: false, ...mods })
const teams = { a: 'Noia', b: 'Rival' }

test('teclas rapidas: con y sin modificadores, y no se confunden entre si', () => {
  assert.equal(hotkeyFromEvent(key('KeyK')), 'k')
  assert.equal(hotkeyFromEvent(key('KeyK', { shiftKey: true })), 'shift+k')
  assert.equal(hotkeyFromEvent(key('Digit1', { altKey: true })), 'alt+1')
  assert.equal(hotkeyFromEvent(key('Space', { key: ' ' })), null)
  assert.equal(hotkeyFromEvent({ code: 'ArrowLeft', key: 'ArrowLeft' }), null)
  assert.ok(matchHotkey('k', key('KeyK')))
  assert.ok(!matchHotkey('k', key('KeyK', { shiftKey: true })))
  assert.ok(matchHotkey('shift+k', key('KeyK', { shiftKey: true })))
  assert.ok(!matchHotkey('shift+k', key('KeyK')))
  assert.ok(matchHotkey('alt+1', key('Digit1', { altKey: true })))
  assert.ok(!matchHotkey('', key('KeyK')))
  assert.equal(hotkeyLabel('shift+k'), 'Mayús+K')
})

test('una tecla dispara el boton del panel activo primero y, si no, el de otro panel', () => {
  const [pa, pb] = abpTwoTeamPanels(teams)
  const panels = [pa, pb]
  assert.equal(resolveHotkey(panels, pa.id, key('KeyK'))?.button.name, 'Córner')
  assert.equal(resolveHotkey(panels, pa.id, key('KeyK'))?.panel.id, pa.id)
  assert.equal(resolveHotkey(panels, pa.id, key('KeyK', { shiftKey: true }))?.panel.id, pb.id, 'Mayús+K es del equipo B aunque este activo el A')
  assert.equal(resolveHotkey(panels, pa.id, key('KeyZ')), null)
  assert.deepEqual(duplicateHotkeys(panels), {})
})

test('ABP de dos equipos: el ataque de cada equipo enlaza con la defensa del otro', () => {
  const [pa, pb] = abpTwoTeamPanels(teams)
  const cornerA = pa.buttons.find((b) => b.name === 'Córner')
  const defB = pb.buttons.find((b) => b.name === 'Defensa de córner')
  assert.equal(cornerA.team, 'a')
  assert.equal(defB.team, 'b')
  assert.deepEqual(cornerA.links.map((l) => l.buttonId), [defB.id])
  const cornerB = pb.buttons.find((b) => b.name === 'Córner')
  const defA = pa.buttons.find((b) => b.name === 'Defensa de córner')
  assert.deepEqual(cornerB.links.map((l) => l.buttonId), [defA.id])
  assert.equal(pa.name, 'ABP · Noia')
})

test('boton clon: un corte del corner del equipo A crea tambien la defensa de corner del equipo B', () => {
  const panels = abpTwoTeamPanels(teams)
  const cornerA = panels[0].buttons.find((b) => b.name === 'Córner')
  const ev = { ...createEvent({ panelId: panels[0].id, button: cornerA, time: 120 }), zone: { x: 90, y: 5 } }
  const { primary, clones } = withClones(ev, panels)
  assert.equal(clones.length, 1)
  const [c] = clones
  assert.equal(c.label, 'Defensa de córner')
  assert.equal(c.team, 'b')
  assert.equal(c.panelId, panels[1].id)
  assert.equal(c.time, 120)
  assert.deepEqual(c.zone, { x: 90, y: 5 })
  assert.equal(c.cloneOf, ev.id)
  assert.ok(primary.linkId && primary.linkId === c.linkId)
  assert.equal(primary.team, 'a')
})

test('los clones no generan mas clones (sin bucles aunque A->B y B->A)', () => {
  const panels = abpTwoTeamPanels(teams)
  const cornerA = panels[0].buttons.find((b) => b.name === 'Córner')
  const { clones } = withClones(createEvent({ panelId: 'x', button: cornerA, time: 5 }), panels)
  assert.equal(clones.length, 1)
  assert.equal(withClones(clones[0], panels).clones.length, 0, 'la defensa no enlaza con nada')
})

test('subcategorias: se trasladan al clon por nombre de grupo y solo si la opcion existe alli', () => {
  const panels = abpTwoTeamPanels(teams)
  const cornerA = panels[0].buttons.find((b) => b.name === 'Córner')
  const defB = panels[1].buttons.find((b) => b.name === 'Defensa de córner')
  const resA = cornerA.fields[0].id
  const resB = defB.fields[0].id
  assert.deepEqual(syncTags({ [resA]: 'Gol' }, cornerA, defB), { [resB]: 'Gol' })
  const ev = { ...createEvent({ panelId: panels[0].id, button: cornerA, time: 1 }), tags: { [resA]: 'Tiro' } }
  assert.deepEqual(withClones(ev, panels).clones[0].tags, { [resB]: 'Tiro' })
  // opcion que el clon no tiene -> no se traslada
  const odd = { ...defB, fields: [{ ...defB.fields[0], options: ['Otra'] }] }
  assert.deepEqual(syncTags({ [resA]: 'Gol' }, cornerA, odd), {})
})

test('syncTags desactivado en el enlace: el clon nace sin subcategorias', () => {
  const panels = abpTwoTeamPanels(teams)
  const cornerA = panels[0].buttons.find((b) => b.name === 'Córner')
  cornerA.links[0].syncTags = false
  const ev = { ...createEvent({ panelId: panels[0].id, button: cornerA, time: 1 }), tags: { [cornerA.fields[0].id]: 'Gol' } }
  assert.deepEqual(withClones(ev, panels).clones[0].tags, {})
})

test('codificar la jugada original despues actualiza el clon; borrar la subcategoria tambien', () => {
  const panels = abpTwoTeamPanels(teams)
  const cornerA = panels[0].buttons.find((b) => b.name === 'Córner')
  const defB = panels[1].buttons.find((b) => b.name === 'Defensa de córner')
  const { primary, clones } = withClones(createEvent({ panelId: panels[0].id, button: cornerA, time: 1 }), panels)
  let events = [primary, ...clones]
  events = propagateTag(events, panels, primary.id, cornerA.fields[0].id, 'Gol')
  assert.equal(events[1].tags[defB.fields[0].id], 'Gol')
  events = propagateTag(events, panels, primary.id, cornerA.fields[0].id, null)
  assert.equal(events[1].tags[defB.fields[0].id], undefined)
})

test('mover la jugada original mueve su clon, salvo que el clon se haya corregido aparte', () => {
  const panels = abpTwoTeamPanels(teams)
  const cornerA = panels[0].buttons.find((b) => b.name === 'Córner')
  const { primary, clones } = withClones(createEvent({ panelId: panels[0].id, button: cornerA, time: 10 }), panels)
  const moved = { ...primary, time: 12, goalZone: { x: 50, y: 50 } }
  const out = propagateEdit([primary, ...clones], primary, moved)
  assert.equal(out[1].time, 12)
  assert.deepEqual(out[1].goalZone, { x: 50, y: 50 })
  const fixed = { ...clones[0], time: 11 } // el clon se ajusto a mano
  assert.equal(propagateEdit([primary, fixed], primary, moved)[1].time, 11)
})

test('listas de reproduccion: el corner del equipo A y la defensa del B quedan en listas distintas', () => {
  const panels = abpTwoTeamPanels(teams)
  const cornerA = panels[0].buttons.find((b) => b.name === 'Córner')
  const cornerB = panels[1].buttons.find((b) => b.name === 'Córner')
  const events = []
  for (const [button, panel, time] of [[cornerA, panels[0], 10], [cornerB, panels[1], 50], [cornerA, panels[0], 90]]) {
    const { primary, clones } = withClones(createEvent({ panelId: panel.id, button, time }), panels)
    events.push(primary, ...clones)
  }
  const ctx = { panels, teams }
  const groups = groupsFor('action', events, ctx)
  const byLabel = Object.fromEntries(groups.map((g) => [g.label, g.count]))
  assert.deepEqual(byLabel, {
    'Córner · Noia': 2, 'Defensa de córner · Rival': 2, 'Córner · Rival': 1, 'Defensa de córner · Noia': 1,
  })
  const g = groups.find((x) => x.label === 'Defensa de córner · Rival')
  assert.deepEqual(eventsFor({ dim: 'action', value: g.value }, events, ctx).map((e) => e.time), [10, 90])
  assert.equal(playlistName({ dim: 'action', value: g.value }, ctx), 'Acción: Defensa de córner · Rival')
  assert.equal(eventsFor({ dim: 'team', value: 'a' }, events, ctx).length, 3, 'equipo A: 2 corners suyos + 1 defensa')
  assert.equal(playlistName({ dim: 'team', value: 'b' }, ctx), 'Equipo: Rival')
  // una accion sin equipo sigue funcionando con el valor antiguo (listas guardadas antes)
  assert.equal(eventsFor({ dim: 'action', value: 'Córner' }, events, ctx).length, 3)
})

test('boton de periodo: el corte dura todo el periodo', () => {
  const button = { ...abpTwoTeamPanels(teams)[0].buttons[0], postRoll: 3, preRoll: 5 }
  const ev = periodEvent({ panelId: 'p', button, a: 100, b: 145 })
  assert.equal(ev.time, 100)
  assert.equal(ev.span, 45)
  assert.equal(ev.postRoll, 48)
  const rewound = periodEvent({ panelId: 'p', button, a: 100, b: 90 }) // cerrado antes de donde empezo
  assert.equal(rewound.time, 90)
  assert.equal(rewound.span, 10)
  assert.equal(periodEvent({ panelId: 'p', button, a: 5, b: 5 }).span, 0.5)
})

test('un clon de periodo hereda el mismo tramo', () => {
  const panels = abpTwoTeamPanels(teams)
  const btn = panels[0].buttons.find((b) => b.name === 'Córner')
  const ev = periodEvent({ panelId: panels[0].id, button: btn, a: 10, b: 40 })
  const { clones } = withClones(ev, panels)
  assert.equal(clones[0].span, 30)
  assert.equal(clones[0].postRoll, ev.postRoll)
})

test('crear un boton clon para el otro equipo y enlazarlo; borrar el destino limpia el enlace', () => {
  const [pa] = abpTwoTeamPanels(teams)
  const original = pa.buttons.find((b) => b.name === 'Córner')
  const clone = cloneButtonForOtherTeam(original, 'Defensa de córner (rival)')
  assert.equal(clone.team, 'b')
  assert.notEqual(clone.id, original.id)
  assert.notEqual(clone.fields[0].id, original.fields[0].id)
  assert.deepEqual(clone.fields[0].options, original.fields[0].options)
  assert.equal(clone.hotkey, '')
  const linked = addLink({ ...original, links: [] }, clone.id)
  assert.equal(addLink(linked, clone.id).links.length, 1, 'no se duplica el enlace')
  assert.equal(addLink(linked, linked.id).links.length, 1, 'un boton no se enlaza consigo mismo')
  const panels = [{ ...pa, buttons: [linked] }]
  assert.equal(pruneLinks(panels)[0].buttons[0].links.length, 0, 'el destino no existe en los paneles')
  assert.equal(findButton([{ ...pa, buttons: [linked, clone] }], clone.id).button.id, clone.id)
})

test('proyectos antiguos se abren con equipos, tipo de boton y clones por defecto', () => {
  const old = { id: 'x', name: 'viejo', panels: [{ id: 'p', name: 'P', buttons: [{ id: 'b', name: 'Tiro', color: '#fff', hotkey: 't', preRoll: 5, postRoll: 3, zoneEnabled: false, fields: [] }] }], events: [{ id: 'e', label: 'Tiro', time: 3, tags: {} }] }
  const p = normalizeProject(old)
  assert.deepEqual(p.teams, { a: 'Mi equipo', b: 'Rival' })
  assert.deepEqual([p.panels[0].buttons[0].type, p.panels[0].buttons[0].team, p.panels[0].buttons[0].links], ['event', null, []])
  assert.deepEqual([p.events[0].team, p.events[0].linkId, p.events[0].span], [null, null, null])
  assert.deepEqual(createProject('n').teams, { a: 'Mi equipo', b: 'Rival' })
})

test('añadir una plantilla no pisa las teclas ya en uso: las nuevas quedan en blanco', () => {
  const existing = [{ id: 'p', name: 'P', buttons: [{ id: 'b', name: 'Corner', hotkey: 'k' }, { id: 'c', name: 'X', hotkey: '' }] }]
  const { panels, removed } = stripUsedHotkeys(abpTwoTeamPanels(teams), existing)
  assert.equal(removed, 1)
  assert.equal(panels[0].buttons.find((b) => b.name === 'Córner').hotkey, '')
  assert.equal(panels[0].buttons.find((b) => b.name === 'Saque de banda').hotkey, 'l')
  assert.equal(panels[1].buttons.find((b) => b.name === 'Córner').hotkey, 'shift+k', 'Mayús+K es otra tecla distinta')
  assert.deepEqual(duplicateHotkeys([...existing, ...panels]), {})
})

test('el boton Tiro tiene «Parada» y los proyectos antiguos la ganan al abrirse', () => {
  assert.ok(SHOT_OPTIONS.includes('Parada'))
  const old = { id: 'x', name: 'v', panels: [{ id: 'p', name: 'P', buttons: [{ id: 'b', name: 'Tiro', color: '#fff', hotkey: 't', preRoll: 6, postRoll: 4, zoneEnabled: false, fields: [{ id: 'shot-resultado', label: 'Resultado', kind: 'select', options: ['Gol', 'A puerta', 'Al palo', 'Fuera', 'Bloqueado'] }] }] }], events: [] }
  const f = normalizeProject(old).panels[0].buttons[0].fields[0]
  assert.deepEqual(f.options, ['Gol', 'A puerta', 'Al palo', 'Fuera', 'Bloqueado', 'Parada'])
  assert.deepEqual(normalizeProject(normalizeProject(old)).panels[0].buttons[0].fields[0].options, f.options, 'no se duplica al reabrir')
})

test('organizar paneles: mover un boton entre paneles y dentro del mismo, y su tamaño', () => {
  const [pa, pb] = abpTwoTeamPanels(teams)
  const panels = [pa, pb]
  const [b0, b1, b2] = pa.buttons
  const same = moveButtonTo(panels, b2.id, pa.id, b0.id)
  assert.deepEqual(same[0].buttons.slice(0, 3).map((b) => b.id), [b2.id, b0.id, b1.id])
  assert.equal(same[0].buttons.length, pa.buttons.length)
  const moved = moveButtonTo(panels, b1.id, pb.id)
  assert.equal(moved[0].buttons.some((b) => b.id === b1.id), false)
  assert.equal(moved[1].buttons.at(-1).id, b1.id)
  assert.equal(moveButtonTo(panels, b1.id, 'no-existe'), panels)
  assert.equal(moveButtonTo(panels, b1.id, pa.id, b1.id), panels)
  assert.equal(findButton(moved, b0.id).button.links.length, 1, 'los enlaces son por id: moverlo no los rompe')
  const big = setButtonSize(panels, b0.id, { w: 3, h: 2 })
  assert.deepEqual([big[0].buttons[0].w, big[0].buttons[0].h], [3, 2])
  const capped = setButtonSize(big, b0.id, { w: 99, h: 0 })
  assert.deepEqual([capped[0].buttons[0].w, capped[0].buttons[0].h], [4, 1])
})

test('color por opcion: llega a los codigos de las jugadas y a los grupos de las listas', () => {
  const panels = abpTwoTeamPanels(teams)
  const btn = panels[0].buttons.find((b) => b.name === 'Córner')
  btn.fields[0].colors = { Gol: '#00ff00' }
  const ev = { ...createEvent({ panelId: panels[0].id, button: btn, time: 1 }), tags: { [btn.fields[0].id]: 'Gol' } }
  assert.equal(codesOf(ev, panels)[0].color, '#00ff00')
  assert.equal(optionColor(btn.fields[0], 'Gol'), '#00ff00')
  assert.equal(optionColor(btn.fields[0], 'Tiro'), null)
  assert.equal(groupsFor('code', [ev], { panels, teams })[0].color, '#00ff00')
})

test('los paneles ocultos no responden a sus teclas', () => {
  const [pa, pb] = abpTwoTeamPanels(teams)
  assert.equal(resolveHotkey([pa, { ...pb, hidden: true }], pa.id, key('KeyK', { shiftKey: true })), null)
  assert.equal(resolveHotkey([pa, pb], pa.id, key('KeyK', { shiftKey: true }))?.panel.id, pb.id)
})

test('setPanelManual: todos los botones pasan a Manual con el margen antes y sin segundos despues, conservando lo demas', async () => {
  const { createButton, createGroupField, createPanel } = await import('../../src/atalaya/model.js')
  const { eventRange } = await import('../../src/atalaya/clipRanges.js')
  const panel = createPanel('LongoMatch · PABLO#')
  panel.buttons = [
    { ...createButton({ name: 'AP', color: '#6619ff', preRoll: 2, postRoll: 10 }), quick: true, fields: [createGroupField('Resultado', ['Correcto', 'Fallo'])], hotkey: 'a' },
    createButton({ name: 'GOL FAVOR', preRoll: 3, postRoll: 10 }),
  ]
  assert.equal(isPanelManual(panel), false)
  const out = setPanelManual(panel, 2)
  assert.equal(isPanelManual(out, 2), true)
  assert.deepEqual(out.buttons.map((b) => [b.type, b.preRoll, b.postRoll]), [['period', 2, 0], ['period', 2, 0]])
  // lo demas del boton y del panel no cambia, y el original queda intacto
  assert.equal(out.name, panel.name)
  assert.equal(out.buttons[0].quick, true)
  assert.equal(out.buttons[0].fields[0].options.length, 2)
  assert.equal(out.buttons[0].hotkey, 'a')
  assert.equal(out.buttons[0].id, panel.buttons[0].id)
  assert.equal(panel.buttons[0].type, 'event')
  // el corte resultante: empieza 2 s antes de la primera pulsacion y acaba exactamente en la segunda
  const ev = periodEvent({ panelId: out.id, button: out.buttons[0], a: 100, b: 107.5 })
  const r = eventRange(ev)
  assert.equal(r.start, 98)
  assert.equal(r.end, 107.5)
  // al principio del video el margen se acota a 0; valores raros caen a 0
  assert.equal(eventRange(periodEvent({ panelId: 'p', button: out.buttons[0], a: 1, b: 4 })).start, 0)
  assert.equal(setPanelManual(panel, 'x').buttons[0].preRoll, 0)
  assert.equal(setPanelManual(panel, -3).buttons[0].preRoll, 0)
  assert.equal(isPanelManual({ buttons: [] }), false)
})
