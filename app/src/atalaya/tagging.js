// Logica de etiquetado de los botones (sin interfaz, para poder probarla):
// teclas rapidas con modificadores, botones CLON (un boton que genera a la vez
// jugadas de otros botones, p. ej. "Corner" del equipo A + "Defensa de corner"
// del equipo B), botones de PERIODO (inicio / fin) y paneles de ejemplo.

import {
  TAG_COLORS, codedFields, createButton, createEvent, createGroupField, createPanel, fieldKind, otherTeam, uid,
} from './model.js'

// ---------- Teclas rapidas ----------
// Una tecla rapida es un texto como "k", "shift+k" o "alt+1".

const NOT_ALLOWED = new Set([' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'escape', 'backspace', 'delete', 'tab', 'enter', 'shift', 'control', 'alt', 'meta', 'dead', 'unidentified'])

export function keyOf(e) {
  const c = e.code || ''
  if (c.startsWith('Key')) return c.slice(3).toLowerCase()
  if (c.startsWith('Digit')) return c.slice(5)
  return (e.key || '').toLowerCase()
}

// Tecla rapida a partir de lo que pulsa el usuario (null si no sirve: flechas, espacio...)
export function hotkeyFromEvent(e) {
  const key = keyOf(e)
  if (!key || NOT_ALLOWED.has(key)) return null
  const mods = []
  if (e.ctrlKey || e.metaKey) mods.push('ctrl')
  if (e.altKey) mods.push('alt')
  if (e.shiftKey) mods.push('shift')
  return [...mods, key].join('+')
}

export function matchHotkey(hotkey, e) {
  if (!hotkey) return false
  const parts = hotkey.toLowerCase().split('+')
  const key = hotkey === '+' || hotkey.endsWith('++') ? '+' : parts.pop()
  const want = { ctrl: parts.includes('ctrl'), alt: parts.includes('alt'), shift: parts.includes('shift') }
  return keyOf(e) === key
    && want.ctrl === !!(e.ctrlKey || e.metaKey) && want.alt === !!e.altKey && want.shift === !!e.shiftKey
}

export function hotkeyLabel(hotkey) {
  if (!hotkey) return ''
  return hotkey.split('+').map((p) => ({ ctrl: 'Ctrl', alt: 'Alt', shift: 'Mayús' }[p] || p.toUpperCase())).join('+')
}

// Boton que dispara una tecla: primero el del panel activo, luego el de los demas paneles.
export function resolveHotkey(panels, activePanelId, e) {
  const ordered = panels.filter((p) => !p.hidden).sort((a, b) => (a.id === activePanelId ? -1 : b.id === activePanelId ? 1 : 0))
  for (const panel of ordered) {
    const button = panel.buttons.find((b) => matchHotkey(b.hotkey, e))
    if (button) return { panel, button }
  }
  return null
}

// Teclas repetidas entre botones: { tecla: [nombres] }
export function duplicateHotkeys(panels) {
  const seen = {}
  for (const p of panels) for (const b of p.buttons) {
    if (!b.hotkey) continue
    const k = b.hotkey.toLowerCase()
    ;(seen[k] = seen[k] || []).push(b.name)
  }
  return Object.fromEntries(Object.entries(seen).filter(([, v]) => v.length > 1))
}

// Al añadir paneles nuevos: las teclas que ya usa otro boton se dejan en blanco en los nuevos
// (asi nunca se pisa lo que ya funcionaba). Devuelve los paneles y cuantas teclas se quitaron.
export function stripUsedHotkeys(newPanels, existingPanels) {
  const used = new Set(existingPanels.flatMap((p) => p.buttons.map((b) => (b.hotkey || '').toLowerCase())).filter(Boolean))
  let removed = 0
  const panels = newPanels.map((p) => ({
    ...p,
    buttons: p.buttons.map((b) => {
      const k = (b.hotkey || '').toLowerCase()
      if (!k) return b
      if (used.has(k)) { removed += 1; return { ...b, hotkey: '' } }
      used.add(k)
      return b
    }),
  }))
  return { panels, removed }
}

// ---------- Botones ----------

export function findButton(panels, id) {
  for (const panel of panels) {
    const button = panel.buttons.find((b) => b.id === id)
    if (button) return { panel, button }
  }
  return null
}

export function nameOfButton(panels, id) {
  const f = findButton(panels, id)
  return f ? `${f.panel.name} › ${f.button.name}` : '(botón borrado)'
}

// Quita de todos los botones los enlaces a botones que ya no existen
export function pruneLinks(panels) {
  const ids = new Set(panels.flatMap((p) => p.buttons.map((b) => b.id)))
  return panels.map((p) => ({
    ...p,
    buttons: p.buttons.map((b) => (b.links?.some((l) => !ids.has(l.buttonId)) ? { ...b, links: b.links.filter((l) => ids.has(l.buttonId)) } : b)),
  }))
}

export function addLink(button, targetId, syncTags = true) {
  const links = button.links || []
  if (targetId === button.id || links.some((l) => l.buttonId === targetId)) return button
  return { ...button, links: [...links, { buttonId: targetId, syncTags }] }
}

function nextColor(hex) {
  const i = TAG_COLORS.indexOf(hex)
  return TAG_COLORS[(i + 4 + TAG_COLORS.length) % TAG_COLORS.length] || TAG_COLORS[0]
}

// Copia de un boton (mismos grupos de subcategorias, ids nuevos) para duplicarlo.
export function duplicateButton(button, name = `${button.name} (copia)`) {
  return {
    ...button,
    id: uid(),
    name,
    hotkey: '', // dos botones no deben compartir tecla
    links: (button.links || []).map((l) => ({ ...l })),
    fields: button.fields.map((f) => ({ ...f, options: [...f.options], id: uid() })),
  }
}

// Boton clon para el OTRO equipo (p. ej. "Defensa de corner" a partir de "Corner").
export function cloneButtonForOtherTeam(button, name) {
  const b = duplicateButton(button, name)
  b.color = nextColor(button.color)
  b.team = otherTeam(button.team) || 'b'
  b.links = []
  return b
}

// Mueve un boton a otro panel (o dentro del mismo) y lo deja justo antes de `beforeId`
// (al final si es null). Devuelve los mismos paneles si no hay cambio posible.
export function moveButtonTo(panels, buttonId, targetPanelId, beforeId = null) {
  const found = findButton(panels, buttonId)
  if (!found || buttonId === beforeId || !panels.some((p) => p.id === targetPanelId)) return panels
  const without = panels.map((p) => ({ ...p, buttons: p.buttons.filter((b) => b.id !== buttonId) }))
  return without.map((p) => {
    if (p.id !== targetPanelId) return p
    const at = beforeId ? p.buttons.findIndex((b) => b.id === beforeId) : -1
    const buttons = [...p.buttons]
    buttons.splice(at < 0 ? buttons.length : at, 0, found.button)
    return { ...p, buttons }
  })
}

// Tamaño de un boton en el panel (columnas 1-4, filas 1-3)
export function setButtonSize(panels, buttonId, { w, h }) {
  const clamp = (v, max, cur) => Math.min(max, Math.max(1, Math.round(v ?? cur ?? 1)))
  return panels.map((p) => ({
    ...p,
    buttons: p.buttons.map((b) => (b.id === buttonId ? { ...b, w: clamp(w, 4, b.w), h: clamp(h, 3, b.h) } : b)),
  }))
}

// ---------- Periodos ----------

// Jugada de un boton de periodo: empieza en `a` y acaba en `b` (segundos de video, en cualquier orden).
export function periodEvent({ panelId, button, a, b }) {
  const start = Math.max(0, Math.min(a, b))
  const span = Math.max(0.5, Math.abs(b - a))
  const ev = createEvent({ panelId, button, time: start })
  return { ...ev, span, postRoll: span + button.postRoll }
}

// ---------- Clones ----------

const norm = (s) => String(s ?? '').trim().toLowerCase()

// Valor de una subcategoria llevado al grupo equivalente del boton clon (mismo nombre de grupo
// y opciones que existan alli). undefined = no se puede trasladar.
export function mapTagValue(value, dstField) {
  const vals = (Array.isArray(value) ? value : [value]).map((v) => dstField.options.find((o) => norm(o) === norm(v))).filter(Boolean)
  if (!vals.length) return undefined
  return fieldKind(dstField) === 'multi' ? vals : vals[0]
}

export function syncTags(tags, srcButton, dstButton) {
  const out = {}
  for (const f of codedFields(srcButton)) {
    const v = tags?.[f.id]
    if (v == null || (Array.isArray(v) && !v.length)) continue
    const d = codedFields(dstButton).find((x) => norm(x.label) === norm(f.label))
    const m = d && mapTagValue(v, d)
    if (m !== undefined) out[d.id] = m
  }
  return out
}

// La jugada `primary` y los clones que le corresponden segun los enlaces de su boton.
// Los clones nacen en el mismo instante, con la misma zona y porteria, y las
// subcategorias que coincidan; son jugadas independientes de OTRO boton (otra
// lista de reproduccion). Los clones no generan a su vez mas clones.
export function withClones(primary, panels) {
  const src = findButton(panels, primary.buttonId)?.button
  const clones = []
  for (const link of src?.links || []) {
    const dst = findButton(panels, link.buttonId)
    if (!dst || dst.button.id === primary.buttonId || clones.some((c) => c.buttonId === dst.button.id)) continue
    const c = createEvent({ panelId: dst.panel.id, button: dst.button, time: primary.time })
    const copySpan = primary.span != null
    clones.push({
      ...c,
      cloneOf: primary.id,
      zone: primary.zone || null,
      zoneCoarse: primary.zoneCoarse,
      goalZone: primary.goalZone || null,
      ...(primary.tactics ? { tactics: primary.tactics } : {}),
      span: copySpan ? primary.span : null,
      preRoll: copySpan ? primary.preRoll : c.preRoll,
      postRoll: copySpan ? primary.postRoll : c.postRoll,
      tags: link.syncTags === false ? {} : syncTags(primary.tags, src, dst.button),
    })
  }
  if (!clones.length) return { primary, clones }
  const linkId = primary.linkId || uid()
  return { primary: { ...primary, linkId }, clones: clones.map((c) => ({ ...c, linkId })) }
}

// Lista de jugadas tras cambiar una subcategoria de `eventId`: se traslada a sus clones.
export function propagateTag(events, panels, eventId, fieldId, value) {
  const src = events.find((e) => e.id === eventId)
  const srcButton = src && findButton(panels, src.buttonId)?.button
  if (!srcButton?.links?.length) return events
  const srcField = srcButton.fields.find((f) => f.id === fieldId)
  if (!srcField) return events
  return events.map((x) => {
    if (x.cloneOf !== eventId) return x
    const link = srcButton.links.find((l) => l.buttonId === x.buttonId)
    const dstButton = findButton(panels, x.buttonId)?.button
    if (!link || link.syncTags === false || !dstButton) return x
    const d = codedFields(dstButton).find((f) => norm(f.label) === norm(srcField.label))
    if (!d) return x
    const mapped = value == null || (Array.isArray(value) && !value.length) ? undefined : mapTagValue(value, d)
    const tags = { ...x.tags }
    if (mapped === undefined) delete tags[d.id]
    else tags[d.id] = mapped
    return { ...x, tags }
  })
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

// Tras editar `next` (antes `prev`): el instante, la zona y la porteria cambian tambien en sus
// clones, salvo que el clon ya se hubiera corregido por separado.
export function propagateEdit(events, prev, next) {
  if (!prev || !events.some((x) => x.cloneOf === next.id)) return events
  return events.map((x) => {
    if (x.cloneOf !== next.id) return x
    const patch = {}
    for (const k of ['time', 'zone', 'zoneCoarse', 'goalZone', 'tactics']) if (!same(prev[k], next[k]) && same(x[k], prev[k])) patch[k] = next[k] ?? null
    return Object.keys(patch).length ? { ...x, ...patch } : x
  })
}

// ---------- Panel de ejemplo: ABP de dos equipos ----------

export const ABP_PAIRS = [
  { attack: 'Córner', defense: 'Defensa de córner', key: 'k' },
  { attack: 'Saque de banda', defense: 'Defensa de saque de banda', key: 'l' },
  { attack: 'Falta frontal', defense: 'Defensa de falta frontal', key: 'f' },
  { attack: 'Falta lateral', defense: 'Defensa de falta lateral', key: 'g' },
  { attack: 'Doble penalti', defense: 'Defensa de doble penalti', key: 'd' },
]
const ABP_RESULT = ['Gol', 'Tiro', 'Sin remate']

// Dos paneles (uno por equipo). Cada boton de ataque lleva su CLON de defensa en el
// panel del otro equipo: si el equipo A saca un córner se crea su "Córner" y, a la
// vez, la "Defensa de córner" del equipo B (cada una en su lista de reproducción).
// Teclas: equipo A = la tecla; equipo B = Mayús + la tecla.
export function abpTwoTeamPanels(teams) {
  const build = (team) => {
    const panel = createPanel(`ABP · ${teams[team]}`)
    const attack = ABP_PAIRS.map((p) => ({
      ...createButton({ name: p.attack, color: team === 'a' ? TAG_COLORS[2] : TAG_COLORS[0], hotkey: team === 'a' ? p.key : `shift+${p.key}`, preRoll: 6, postRoll: 8, zoneEnabled: true, team }),
      quick: true,
      fields: [createGroupField('Resultado', ABP_RESULT)],
    }))
    const defense = ABP_PAIRS.map((p) => ({
      ...createButton({ name: p.defense, color: TAG_COLORS[8], preRoll: 6, postRoll: 8, zoneEnabled: true, team }),
      quick: true,
      fields: [createGroupField('Resultado', ABP_RESULT)],
    }))
    panel.buttons = [...attack, ...defense]
    return { panel, attack, defense }
  }
  const A = build('a')
  const B = build('b')
  // ataque de uno -> defensa del otro
  A.attack.forEach((b, i) => { b.links = [{ buttonId: B.defense[i].id, syncTags: true }] })
  B.attack.forEach((b, i) => { b.links = [{ buttonId: A.defense[i].id, syncTags: true }] })
  return [A.panel, B.panel]
}

// ---------- Borrado con clones ----------

// Clones que generó la jugada `id` (jugadas de otros botones enlazados).
export function clonesOf(events, id) {
  return events.filter((e) => e.cloneOf === id)
}

// ---------- Periodos abiertos guardados ----------

// Periodos que quedaron abiertos al cerrar o recargar: solo se conservan los de botones
// de periodo que siguen existiendo, con un inicio numerico valido.
export function restoreOpenPeriods(raw, panels) {
  const out = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [buttonId, v] of Object.entries(raw)) {
    const found = findButton(panels, buttonId)
    if (!found || found.button.type !== 'period') continue
    if (!v || typeof v.start !== 'number' || !Number.isFinite(v.start) || v.start < 0) continue
    out[buttonId] = { start: v.start, panelId: found.panel.id }
  }
  return out
}

// ---------- Paneles manuales ----------

// Todos los botones del panel pasan a «Manual» (pulsar para empezar y pulsar para terminar), con `preRoll` segundos de margen
// antes del inicio. Despues no se añade nada: el corte acaba exactamente en la segunda pulsacion. Es pura: devuelve un panel nuevo.
export function setPanelManual(panel, preRoll = 2) {
  const pre = Math.max(0, Number(preRoll) || 0)
  return { ...panel, buttons: panel.buttons.map((b) => ({ ...b, type: 'period', preRoll: pre, postRoll: 0 })) }
}

export const isPanelManual = (panel, preRoll = null) =>
  panel.buttons.length > 0 && panel.buttons.every((b) => b.type === 'period' && b.postRoll === 0 && (preRoll == null || b.preRoll === preRoll))
