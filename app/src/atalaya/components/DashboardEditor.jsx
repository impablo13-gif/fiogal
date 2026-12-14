import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Copy, Eye, EyeOff, Link2, Plus, Save, Timer, Trash2, Upload, X } from 'lucide-react'
import { BUTTON_TYPES, TEAM_KEYS, createButton, createGroupField, createPanel, fieldKind, teamName, TAG_COLORS, uid } from '../model.js'
import { LONGOMATCH_PRESETS, panelFromPreset, defaultPanelsPreset } from '../presets.js'
import { loadPanelTemplates, savePanelTemplate, deletePanelTemplate } from '../storage.js'
import {
  abpTwoTeamPanels, addLink, cloneButtonForOtherTeam, duplicateButton, duplicateHotkeys, hotkeyFromEvent, hotkeyLabel,
  nameOfButton, pruneLinks, setPanelManual, stripUsedHotkeys,
} from '../tagging.js'

const swap = (list, i, dir) => {
  const j = i + dir
  if (j < 0 || j >= list.length) return list
  const next = [...list]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

export default function DashboardEditor({ panels, teams, onTeams, onChange, onClose }) {
  const [activeId, setActiveId] = useState(panels[0]?.id || null)
  const [templates, setTemplates] = useState(loadPanelTemplates())
  const [notice, setNotice] = useState('')
  const [expandedMap, setExpandedMap] = useState({}) // botones desplegados / plegados a mano
  const [sel, setSel] = useState(() => new Set()) // botones marcados para borrar o mover en bloque
  const [manualPre, setManualPre] = useState(2) // margen (s) antes para «Todos manuales»
  const [twinNames, setTwinNames] = useState({}) // nombre del boton clon que se va a crear, por boton
  const activePanel = panels.find((p) => p.id === activeId)
  const dupKeys = duplicateHotkeys(panels)
  // con pocos botones se ven desplegados; con muchos, plegados (solo su fila principal)
  const isExpanded = (id) => expandedMap[id] ?? ((activePanel?.buttons.length || 0) <= 4)
  const toggleOpen = (id) => setExpandedMap((m) => ({ ...m, [id]: !isExpanded(id) }))
  const setAllOpen = (open) => setExpandedMap(Object.fromEntries((activePanel?.buttons || []).map((b) => [b.id, open])))
  const toggleSel = (id) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const selectedHere = (activePanel?.buttons || []).filter((b) => sel.has(b.id))
  const allSelected = !!activePanel && activePanel.buttons.length > 0 && selectedHere.length === activePanel.buttons.length
  const selectAllHere = () => setSel(allSelected ? new Set() : new Set(activePanel.buttons.map((b) => b.id)))
  function deleteSelected() {
    if (!selectedHere.length || !window.confirm(`¿Borrar ${selectedHere.length} botón(es) de «${activePanel.name}»? Sus jugadas ya etiquetadas se conservan.`)) return
    updatePanel(activePanel.id, { buttons: activePanel.buttons.filter((b) => !sel.has(b.id)) })
    setSel(new Set())
  }
  function moveSelected(targetId) {
    if (!targetId || !selectedHere.length) return
    const moving = activePanel.buttons.filter((b) => sel.has(b.id))
    commit(panels.map((p) => {
      if (p.id === activePanel.id) return { ...p, buttons: p.buttons.filter((b) => !sel.has(b.id)) }
      if (p.id === targetId) return { ...p, buttons: [...p.buttons, ...moving] }
      return p
    }))
    setSel(new Set())
  }
  // Al pasar a duracion manual, los segundos antes/despues pasan a 0 para que el corte sea
  // exactamente de pulsar a pulsar (se pueden volver a poner como margen); al volver a fija, se restauran.
  function changeType(panelId, btn, type) {
    const patch = { type }
    if (type === 'period' && btn.type !== 'period') { patch.preRoll = 0; patch.postRoll = 0 }
    if (type !== 'period' && btn.type === 'period' && !btn.preRoll && !btn.postRoll) { patch.preRoll = 5; patch.postRoll = 3 }
    updateButton(panelId, btn.id, patch)
  }

  // todo cambio pasa por aqui: los enlaces a botones borrados se limpian solos
  const commit = (next) => onChange(pruneLinks(next))

  function updatePanel(id, patch) {
    commit(panels.map((p) => (p.id === id ? { ...p, ...patch } : p)))
  }

  function updateButton(panelId, btnId, patch) {
    updatePanel(panelId, {
      buttons: panels.find((p) => p.id === panelId).buttons.map((b) => (b.id === btnId ? { ...b, ...patch } : b)),
    })
  }

  function addPanel() {
    const p = createPanel(`Panel ${panels.length + 1}`)
    commit([...panels, p])
    setActiveId(p.id)
  }

  function deletePanel(id) {
    const rest = panels.filter((p) => p.id !== id)
    commit(rest)
    if (activeId === id) setActiveId(rest[0]?.id || null)
  }

  function movePanel(id, dir) {
    commit(swap(panels, panels.findIndex((p) => p.id === id), dir))
  }

  // Copia de un panel con botones nuevos; los enlaces entre botones del propio panel se reenlazan a las copias.
  function duplicatePanel(id) {
    const src = panels.find((p) => p.id === id)
    const copy = { ...src, id: uid(), name: `${src.name} (copia)`, buttons: src.buttons.map((b) => duplicateButton(b, b.name)) }
    const idMap = Object.fromEntries(src.buttons.map((b, i) => [b.id, copy.buttons[i].id]))
    copy.buttons = copy.buttons.map((b) => ({ ...b, links: b.links.map((l) => ({ ...l, buttonId: idMap[l.buttonId] || l.buttonId })) }))
    const i = panels.findIndex((p) => p.id === id)
    commit([...panels.slice(0, i + 1), copy, ...panels.slice(i + 1)])
    setActiveId(copy.id)
  }

  function addButton(panelId) {
    updatePanel(panelId, { buttons: [...panels.find((p) => p.id === panelId).buttons, createButton()] })
  }

  function deleteButton(panelId, btnId) {
    updatePanel(panelId, { buttons: panels.find((p) => p.id === panelId).buttons.filter((b) => b.id !== btnId) })
  }

  function moveButton(panelId, btnId, dir) {
    const list = panels.find((p) => p.id === panelId).buttons
    updatePanel(panelId, { buttons: swap(list, list.findIndex((b) => b.id === btnId), dir) })
  }

  function duplicateButtonIn(panelId, btnId) {
    const list = panels.find((p) => p.id === panelId).buttons
    const i = list.findIndex((b) => b.id === btnId)
    updatePanel(panelId, { buttons: [...list.slice(0, i + 1), duplicateButton(list[i]), ...list.slice(i + 1)] })
  }

  function moveButtonToPanel(panelId, btnId, targetId) {
    if (!targetId || targetId === panelId) return
    const btn = panels.find((p) => p.id === panelId).buttons.find((b) => b.id === btnId)
    commit(panels.map((p) => {
      if (p.id === panelId) return { ...p, buttons: p.buttons.filter((b) => b.id !== btnId) }
      if (p.id === targetId) return { ...p, buttons: [...p.buttons, btn] }
      return p
    }))
  }

  function linkTo(panelId, btnId, targetId) {
    if (!targetId) return
    const btn = panels.find((p) => p.id === panelId).buttons.find((b) => b.id === btnId)
    updateButton(panelId, btnId, { links: addLink(btn, targetId).links })
  }

  function unlink(panelId, btnId, targetId) {
    const btn = panels.find((p) => p.id === panelId).buttons.find((b) => b.id === btnId)
    updateButton(panelId, btnId, { links: btn.links.filter((l) => l.buttonId !== targetId) })
  }

  function setLinkSync(panelId, btnId, targetId, syncTags) {
    const btn = panels.find((p) => p.id === panelId).buttons.find((b) => b.id === btnId)
    updateButton(panelId, btnId, { links: btn.links.map((l) => (l.buttonId === targetId ? { ...l, syncTags } : l)) })
  }

  // Crea el boton gemelo del OTRO equipo (p. ej. "Defensa de corner" para "Corner") y lo enlaza.
  function createTwin(panelId, btnId) {
    const panel = panels.find((p) => p.id === panelId)
    const btn = panel.buttons.find((b) => b.id === btnId)
    const name = (twinNames[btnId] || '').trim() || `Defensa de ${btn.name.toLowerCase()}`
    const twin = cloneButtonForOtherTeam(btn, name)
    commit(panels.map((p) => (p.id === panelId
      ? { ...p, buttons: [...p.buttons.map((b) => (b.id === btnId ? addLink(b, twin.id) : b)), twin] }
      : p)))
    setTwinNames((n) => ({ ...n, [btnId]: '' }))
  }

  function addField(panelId, btnId) {
    const btn = panels.find((p) => p.id === panelId).buttons.find((b) => b.id === btnId)
    updateButton(panelId, btnId, { fields: [...btn.fields, createGroupField('Nuevo grupo', ['Opción 1', 'Opción 2'])], quick: true })
  }

  function updateField(panelId, btnId, fieldId, patch) {
    const btn = panels.find((p) => p.id === panelId).buttons.find((b) => b.id === btnId)
    updateButton(panelId, btnId, {
      fields: btn.fields.map((f) => (f.id === fieldId ? { ...f, ...patch } : f)),
    })
  }

  function deleteField(panelId, btnId, fieldId) {
    const btn = panels.find((p) => p.id === panelId).buttons.find((b) => b.id === btnId)
    updateButton(panelId, btnId, { fields: btn.fields.filter((f) => f.id !== fieldId) })
  }

  function handleSaveTemplate() {
    if (!activePanel) return
    savePanelTemplate(activePanel)
    setTemplates(loadPanelTemplates())
  }

  function handleLoadTemplate(tpl) {
    const p = createPanel(tpl.name)
    p.buttons = tpl.buttons.map((b) => ({ type: 'event', team: null, links: [], ...b, id: createButton().id }))
    commit([...panels, p])
    setActiveId(p.id)
  }

  function addPreset(preset) {
    const p = panelFromPreset(preset)
    commit([...panels, p])
    setActiveId(p.id)
  }

  // Añade paneles de una plantilla sin pisar teclas que ya usa otro boton
  function addPanelsFrom(fresh) {
    const { panels: added, removed } = stripUsedHotkeys(fresh, panels)
    commit([...panels, ...added])
    setActiveId(added[0].id)
    setNotice(removed ? `${removed} teclas ya estaban en uso: esos botones nuevos quedan sin tecla (asígnasela en su ficha).` : '')
  }

  const addDefaultPanels = () => addPanelsFrom(defaultPanelsPreset())
  const addAbpPanels = () => addPanelsFrom(abpTwoTeamPanels(teams))

  function handleDeleteTemplate(id) {
    deletePanelTemplate(id)
    setTemplates(loadPanelTemplates())
  }

  const otherButtons = (btnId) => panels.flatMap((p) => p.buttons.filter((b) => b.id !== btnId).map((b) => ({ id: b.id, label: `${p.name} › ${b.name}${b.team ? ` (${teamName(teams, b.team)})` : ''}` })))

  return (
    <div className="lm-modal-backdrop" onClick={onClose}>
      <div className="lm-modal lm-modal-wide lm-modal-xl" onClick={(e) => e.stopPropagation()}>
        <div className="lm-modal-header">
          <h2>Paneles y botones</h2>
          <button className="lm-icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        <div className="lm-editor-teams">
          <span>Equipos del partido:</span>
          {TEAM_KEYS.map((k) => (
            <label key={k} className={`lm-editor-team lm-team-${k}`}>
              <b>{k.toUpperCase()}</b>
              <input className="lm-input" value={teams?.[k] ?? ''} onChange={(e) => onTeams({ ...teams, [k]: e.target.value })} placeholder={`Equipo ${k.toUpperCase()}`} />
            </label>
          ))}
          <small>Cada botón puede ser de un equipo; sus jugadas se filtran y se listan por equipo.</small>
        </div>

        {notice && <div className="lm-banner lm-banner-warn">{notice}</div>}

        <div className="lm-editor-layout">
          <div className="lm-editor-panels-list">
            {panels.map((p, i) => (
              <div key={p.id} className={`lm-editor-panel-row ${p.id === activeId ? 'lm-editor-panel-row-active' : ''}`}>
                <button className={`lm-editor-panel-select ${p.hidden ? 'lm-editor-panel-hidden' : ''}`} onClick={() => setActiveId(p.id)}>{p.name} <span className="lm-badge">{p.buttons.length}</span></button>
                <button className="lm-icon-btn" title={p.hidden ? 'Oculto en el panel de etiquetas: pulsa para mostrarlo' : 'Visible en el panel de etiquetas: pulsa para ocultarlo'} onClick={() => updatePanel(p.id, { hidden: !p.hidden })}>{p.hidden ? <EyeOff size={13} /> : <Eye size={13} />}</button>
                <button className="lm-icon-btn" disabled={i === 0} title="Subir panel" onClick={() => movePanel(p.id, -1)}><ArrowUp size={13} /></button>
                <button className="lm-icon-btn" disabled={i === panels.length - 1} title="Bajar panel" onClick={() => movePanel(p.id, 1)}><ArrowDown size={13} /></button>
                <button className="lm-icon-btn" title="Duplicar panel" onClick={() => duplicatePanel(p.id)}><Copy size={13} /></button>
                <button className="lm-icon-btn lm-icon-btn-danger" title="Borrar panel" onClick={() => deletePanel(p.id)}><Trash2 size={14} /></button>
              </div>
            ))}
            <button className="lm-btn lm-btn-ghost" onClick={addPanel}><Plus size={14} /> Nuevo panel</button>

            <div className="lm-editor-templates">
              <h3>Plantillas</h3>
              <div className="lm-editor-panel-row">
                <button className="lm-editor-panel-select" onClick={addAbpPanels} title="Un panel por equipo. El córner de un equipo crea a la vez la defensa de córner del otro (y lo mismo con banda, faltas y doble penalti).">
                  <Link2 size={12} /> ABP de dos equipos (con clones)
                </button>
              </div>
              <div className="lm-editor-panel-row">
                <button className="lm-editor-panel-select" onClick={addDefaultPanels} title="Ataque / Defensa / Transiciones / Balón parado, con el botón único Tiro">
                  <Upload size={12} /> Paneles por defecto
                </button>
              </div>
            </div>

            <div className="lm-editor-templates">
              <h3>Plantillas de tu LongoMatch</h3>
              {LONGOMATCH_PRESETS.map((pr) => (
                <div key={pr.name} className="lm-editor-panel-row">
                  <button className="lm-editor-panel-select" onClick={() => addPreset(pr)} title={`${pr.buttons.length} botones con sus grupos de etiquetas`}>
                    <Upload size={12} /> {pr.name} <span className="lm-badge">{pr.buttons.length}</span>
                  </button>
                </div>
              ))}
            </div>

            {templates.length > 0 && (
              <div className="lm-editor-templates">
                <h3>Plantillas guardadas</h3>
                {templates.map((t) => (
                  <div key={t.id} className="lm-editor-panel-row">
                    <button className="lm-editor-panel-select" onClick={() => handleLoadTemplate(t)}>
                      <Upload size={12} /> {t.name}
                    </button>
                    <button className="lm-icon-btn lm-icon-btn-danger" onClick={() => handleDeleteTemplate(t.id)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lm-editor-detail">
            {activePanel ? (
              <>
                <div className="lm-editor-detail-header">
                  <input
                    className="lm-input"
                    value={activePanel.name}
                    onChange={(e) => updatePanel(activePanel.id, { name: e.target.value })}
                  />
                  <button className="lm-btn lm-btn-ghost" onClick={handleSaveTemplate}>
                    <Save size={14} /> Guardar como plantilla
                  </button>
                </div>

                <div className="lm-editor-bulk">
                  <span><b>{activePanel.buttons.length}</b> botones</span>
                  <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={selectAllHere}>{allSelected ? 'Quitar selección' : 'Seleccionar todos'}</button>
                  <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => setAllOpen(true)}>Desplegar todo</button>
                  <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => setAllOpen(false)}>Plegar todo</button>
                  <span className="lm-editor-manual" title="Todos los botones de este panel pasan a Manual (pulsar para empezar y pulsar para terminar) con estos segundos de margen antes; después no se añade nada">
                    <button
                      className="lm-btn lm-btn-sm lm-btn-ghost"
                      disabled={!activePanel.buttons.length}
                      onClick={() => {
                        if (!window.confirm(`¿Pasar los ${activePanel.buttons.length} botones de «${activePanel.name}» a Manual con ${manualPre} s antes? Cambia sus segundos antes/después; las jugadas ya etiquetadas no se tocan.`)) return
                        commit(panels.map((p) => (p.id === activePanel.id ? setPanelManual(p, manualPre) : p)))
                      }}
                    ><Timer size={12} /> Todos manuales</button>
                    <input className="lm-input lm-input-num" type="number" min={0} max={30} step={0.5} value={manualPre} onChange={(e) => setManualPre(Math.max(0, Number(e.target.value) || 0))} aria-label="Segundos antes" /> s antes
                  </span>
                  {selectedHere.length > 0 && (
                    <>
                      <span className="lm-editor-bulk-sel">{selectedHere.length} seleccionados:</span>
                      <select className="lm-select" value="" onChange={(e) => moveSelected(e.target.value)}>
                        <option value="">Mover a panel…</option>
                        {panels.filter((p) => p.id !== activePanel.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                      <button className="lm-btn lm-btn-sm lm-btn-danger" onClick={deleteSelected}><Trash2 size={12} /> Borrar</button>
                    </>
                  )}
                </div>

                <div className="lm-editor-buttons">
                  {activePanel.buttons.map((btn, bi) => (
                    <div key={btn.id} className={`lm-editor-button-card ${sel.has(btn.id) ? 'lm-editor-button-card-sel' : ''}`}>
                      <div className="lm-editor-button-row">
                        <input type="checkbox" checked={sel.has(btn.id)} onChange={() => toggleSel(btn.id)} title="Seleccionar para mover o borrar en bloque" />
                        <button className="lm-icon-btn" onClick={() => toggleOpen(btn.id)} title="Mostrar / ocultar las opciones del botón">{isExpanded(btn.id) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button>
                        <input
                          className="lm-color-swatch"
                          type="color"
                          value={btn.color}
                          onChange={(e) => updateButton(activePanel.id, btn.id, { color: e.target.value })}
                          list="lm-tag-colors"
                        />
                        <input
                          className="lm-input"
                          value={btn.name}
                          onChange={(e) => updateButton(activePanel.id, btn.id, { name: e.target.value })}
                        />
                        <HotkeyInput value={btn.hotkey} duplicate={!!dupKeys[(btn.hotkey || '').toLowerCase()]} onChange={(hotkey) => updateButton(activePanel.id, btn.id, { hotkey })} />
                        {!isExpanded(btn.id) && (
                          <span className="lm-editor-summary">
                            {btn.type === 'period' && <span title="Corte manual"><Timer size={11} /> manual</span>}
                            {btn.team && <span>{teamName(teams, btn.team)}</span>}
                            {btn.fields.length > 0 && <span>{btn.fields.length} grupo(s)</span>}
                            {btn.links.length > 0 && <span><Link2 size={11} /> {btn.links.length}</span>}
                          </span>
                        )}
                        <button className="lm-icon-btn" disabled={bi === 0} title="Subir botón" onClick={() => moveButton(activePanel.id, btn.id, -1)}><ArrowUp size={13} /></button>
                        <button className="lm-icon-btn" disabled={bi === activePanel.buttons.length - 1} title="Bajar botón" onClick={() => moveButton(activePanel.id, btn.id, 1)}><ArrowDown size={13} /></button>
                        <button className="lm-icon-btn" title="Duplicar botón" onClick={() => duplicateButtonIn(activePanel.id, btn.id)}><Copy size={13} /></button>
                        <button className="lm-icon-btn lm-icon-btn-danger" title="Borrar botón" onClick={() => deleteButton(activePanel.id, btn.id)}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                      {isExpanded(btn.id) && (<>
                      <div className="lm-editor-button-row lm-editor-button-row-secondary">
                        <label>
                          Duración del corte
                          <select className="lm-select" value={btn.type || 'event'} onChange={(e) => changeType(activePanel.id, btn, e.target.value)}>
                            {BUTTON_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                          </select>
                        </label>
                        <label>
                          Equipo
                          <select className="lm-select" value={btn.team || ''} onChange={(e) => updateButton(activePanel.id, btn.id, { team: e.target.value || null })}>
                            <option value="">Sin equipo</option>
                            {TEAM_KEYS.map((k) => <option key={k} value={k}>{teamName(teams, k)}</option>)}
                          </select>
                        </label>
                        <label>
                          {btn.type === 'period' ? 'Margen antes (s)' : 'Segundos antes'}
                          <input
                            className="lm-input lm-input-num"
                            type="number"
                            min={0}
                            value={btn.preRoll}
                            onChange={(e) => updateButton(activePanel.id, btn.id, { preRoll: Number(e.target.value) })}
                          />
                        </label>
                        <label>
                          {btn.type === 'period' ? 'Margen después (s)' : 'Segundos después'}
                          <input
                            className="lm-input lm-input-num"
                            type="number"
                            min={0}
                            value={btn.postRoll}
                            onChange={(e) => updateButton(activePanel.id, btn.id, { postRoll: Number(e.target.value) })}
                          />
                        </label>
                      </div>
                      <div className="lm-editor-button-row lm-editor-button-row-secondary">
                        <label className="lm-editor-checkbox" title="Al pulsar el botón se crea la jugada y aparece la barra de subcategorías, sin pausar el vídeo (teclas 1-9)">
                          <input
                            type="checkbox"
                            checked={!!btn.quick}
                            onChange={(e) => updateButton(activePanel.id, btn.id, { quick: e.target.checked })}
                          />
                          Codificación rápida
                        </label>
                        <label className="lm-editor-checkbox">
                          <input
                            type="checkbox"
                            checked={btn.zoneEnabled}
                            onChange={(e) => updateButton(activePanel.id, btn.id, { zoneEnabled: e.target.checked })}
                          />
                          Zona del campo
                        </label>
                        <label className="lm-editor-checkbox">
                          <input
                            type="checkbox"
                            checked={btn.goalZoneEnabled}
                            onChange={(e) => updateButton(activePanel.id, btn.id, { goalZoneEnabled: e.target.checked })}
                          />
                          Zona de portería (tiro/gol)
                        </label>
                        <label className="lm-editor-checkbox">
                          <input
                            type="checkbox"
                            checked={btn.playerEnabled}
                            onChange={(e) => updateButton(activePanel.id, btn.id, { playerEnabled: e.target.checked })}
                          />
                          Pedir jugador
                        </label>
                        <label className="lm-editor-move">
                          Mover a
                          <select className="lm-select" value="" onChange={(e) => moveButtonToPanel(activePanel.id, btn.id, e.target.value)}>
                            <option value="">panel…</option>
                            {panels.filter((p) => p.id !== activePanel.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                        </label>
                      </div>

                      <div className="lm-editor-fields">
                        {btn.fields.map((f) => (
                          <GroupRow
                            key={f.id}
                            field={f}
                            onChange={(patch) => updateField(activePanel.id, btn.id, f.id, patch)}
                            onDelete={() => deleteField(activePanel.id, btn.id, f.id)}
                          />
                        ))}
                        <button className="lm-btn lm-btn-ghost lm-btn-sm" onClick={() => addField(activePanel.id, btn.id)}>
                          <Plus size={12} /> Añadir grupo de subcategorías
                        </button>
                      </div>

                      <div className="lm-editor-links">
                        <div className="lm-editor-links-head"><Link2 size={12} /> Botones clon <small>— al pulsar este botón se crean también estas jugadas, en su propia lista de reproducción</small></div>
                        {btn.links.map((l) => (
                          <div key={l.buttonId} className="lm-editor-link-row">
                            <span className="lm-editor-link-name">{nameOfButton(panels, l.buttonId)}</span>
                            <label className="lm-editor-checkbox" title="Copia al clon las subcategorías con el mismo nombre de grupo y opción">
                              <input type="checkbox" checked={l.syncTags !== false} onChange={(e) => setLinkSync(activePanel.id, btn.id, l.buttonId, e.target.checked)} />
                              Copiar subcategorías
                            </label>
                            <button className="lm-icon-btn lm-icon-btn-danger" title="Quitar clon" onClick={() => unlink(activePanel.id, btn.id, l.buttonId)}><X size={12} /></button>
                          </div>
                        ))}
                        <div className="lm-editor-link-add">
                          <select className="lm-select" value="" onChange={(e) => linkTo(activePanel.id, btn.id, e.target.value)}>
                            <option value="">Añadir clon de un botón existente…</option>
                            {otherButtons(btn.id).filter((o) => !btn.links.some((l) => l.buttonId === o.id)).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                          </select>
                          <input
                            className="lm-input"
                            placeholder={`o nuevo botón del otro equipo (Defensa de ${btn.name.toLowerCase()})`}
                            value={twinNames[btn.id] || ''}
                            onChange={(e) => setTwinNames((n) => ({ ...n, [btn.id]: e.target.value }))}
                          />
                          <button className="lm-btn lm-btn-sm" onClick={() => createTwin(activePanel.id, btn.id)} title="Crea un botón gemelo del otro equipo (mismos grupos de subcategorías) y lo enlaza">
                            <Plus size={12} /> Crear
                          </button>
                        </div>
                      </div>
                      </>)}
                    </div>
                  ))}
                  <button className="lm-btn lm-btn-ghost" onClick={() => addButton(activePanel.id)}>
                    <Plus size={14} /> Nuevo botón
                  </button>
                </div>
              </>
            ) : (
              <div className="lm-dashboard-empty">Crea un panel para empezar.</div>
            )}
          </div>
        </div>
        <datalist id="lm-tag-colors">
          {TAG_COLORS.map((c) => <option key={c} value={c} />)}
        </datalist>
      </div>
    </div>
  )
}

// Tecla rapida de un boton: se pulsa la tecla (o Mayus/Alt + tecla) sobre el campo. Retroceso la borra.
function HotkeyInput({ value, onChange, duplicate }) {
  return (
    <input
      className={`lm-input lm-input-hotkey ${duplicate ? 'lm-input-warn' : ''}`}
      readOnly
      value={hotkeyLabel(value)}
      placeholder="tecla"
      title={duplicate ? 'Otro botón usa la misma tecla (se dispara el del panel activo)' : 'Pulsa la tecla o una combinación con Mayús / Alt. Retroceso la borra.'}
      onKeyDown={(e) => {
        if (e.key === 'Tab') return
        e.preventDefault()
        if (e.key === 'Backspace' || e.key === 'Delete') { onChange(''); return }
        const hk = hotkeyFromEvent(e)
        if (hk) onChange(hk)
      }}
    />
  )
}

const KIND_LABEL = { select: 'Una opción', multi: 'Varias opciones', text: 'Texto libre' }

// Grupo de subcategorias de un boton: nombre, tipo y opciones. Las opciones se
// editan como texto separado por comas y se aplican al salir del campo (asi se
// puede escribir la coma sin que se "coma").
function GroupRow({ field, onChange, onDelete }) {
  const kind = fieldKind(field)
  return (
    <div className="lm-editor-field-row lm-editor-group-row">
      <input
        className="lm-input lm-editor-group-name"
        defaultValue={field.label}
        placeholder="Grupo (p. ej. Resultado)"
        onBlur={(e) => onChange({ label: e.target.value.trim() || field.label })}
      />
      <select className="lm-select" value={kind} onChange={(e) => onChange({ kind: e.target.value })}>
        {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      {kind !== 'text' && (
        <input
          className="lm-input"
          placeholder="Opciones separadas por coma: Gol, A puerta, Fuera…"
          defaultValue={field.options.join(', ')}
          onBlur={(e) => {
            const options = e.target.value.split(',').map((s) => s.trim()).filter(Boolean)
            const colors = Object.fromEntries(Object.entries(field.colors || {}).filter(([o]) => options.includes(o)))
            onChange({ options, colors })
          }}
        />
      )}
      <button className="lm-icon-btn lm-icon-btn-danger" onClick={onDelete}><Trash2 size={12} /></button>
      {kind !== 'text' && field.options.length > 0 && (
        <div className="lm-opt-colors" title="Color de cada opción (opcional): se ve en la barra rápida, en la lista de jugadas y en las listas de reproducción">
          <span>Colores:</span>
          {field.options.map((o) => (
            <span key={o} className="lm-opt-color">
              <input
                type="color"
                value={field.colors?.[o] || '#7f8c8d'}
                onChange={(e) => onChange({ colors: { ...(field.colors || {}), [o]: e.target.value } })}
              />
              {o}
              {field.colors?.[o] && (
                <i role="button" title="Quitar color" onClick={() => { const c = { ...field.colors }; delete c[o]; onChange({ colors: c }) }}><X size={10} /></i>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
