import { useState } from 'react'
import { Minus, PenLine, Plus, RotateCcw, Trash2, X, Check } from 'lucide-react'
import TacticsEditor from './TacticsBoard.jsx'
import PlayerAvatar from './PlayerAvatar.jsx'
import { applyTactics, tacticsOf } from '../tactics.js'
import { createPlayer, eventPlayerIds, fieldKind, fmtTime, fmtTimeInput, parseTimeInput, teamName } from '../model.js'

const fmtClock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export default function EventEditorModal({
  event, fields, zoneEnabled, goalZoneEnabled, playerEnabled, players, teams, linkedDrawings = 0, getVideoTime,
  onSave, onClose, onDelete, onDraw, categoryName = null, isCut = false, cutDialog = true, onCutDialog = null, onAddPlayer = null,
}) {
  const [newNum, setNewNum] = useState('')
  const [newName, setNewName] = useState('')
  const [draft, setDraft] = useState(event)
  const [timeText, setTimeText] = useState(fmtTimeInput(event.time))
  // representacion tactica: el campo completo es la vista inicial; la porteria se activa sola si la jugada ya tiene punto de porteria o el boton la pide
  const [tx, setTx] = useState(() => tacticsOf(event, { goalDefault: !!goalZoneEnabled }))
  const [txTouched, setTxTouched] = useState(false)

  function setTag(fieldId, value) {
    setDraft((d) => ({ ...d, tags: { ...d.tags, [fieldId]: value } }))
  }

  function togglePlayer(id) {
    setDraft((d) => {
      const cur = eventPlayerIds(d)
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
      return { ...d, playerIds: next, playerId: next[0] || null }
    })
  }

  // Añade un jugador al analisis desde aqui mismo y lo marca en este corte
  function addPlayerHere() {
    if (!onAddPlayer || !newName.trim()) return
    const p = createPlayer(newName.trim(), newNum.trim())
    onAddPlayer(p)
    setDraft((d) => ({ ...d, playerIds: [...eventPlayerIds(d), p.id], playerId: eventPlayerIds(d)[0] || p.id }))
    setNewName('')
    setNewNum('')
  }

  function nudgeTime(delta) {
    setDraft((d) => {
      const t = Math.max(0, d.time + delta)
      setTimeText(fmtTimeInput(t))
      return { ...d, time: t }
    })
  }

  function commitTimeText(str) {
    const parsed = parseTimeInput(str)
    if (parsed != null) {
      setDraft((d) => ({ ...d, time: parsed }))
      setTimeText(fmtTimeInput(parsed))
    } else {
      setTimeText(fmtTimeInput(draft.time))
    }
  }

  // Sin nombre, el corte vuelve al de su categoria; la categoria (el boton) no cambia nunca al renombrar
  const finalize = (d) => {
    const named = { ...d, label: d.label.trim() || categoryName || event.label }
    return txTouched ? applyTactics(named, tx) : named // sin tocar la representacion, zone y goalZone quedan tal cual
  }
  const save = () => onSave(finalize(draft))
  // un corte recien cerrado no se pierde al cerrar el dialogo: se guarda tal cual (para descartarlo esta «Descartar corte»)
  const close = () => (isCut ? save() : onClose())
  const renamed = categoryName != null && draft.label.trim() !== categoryName

  return (
    <div className="lm-modal-backdrop" onClick={close}>
      <div className="lm-modal" onClick={(e) => e.stopPropagation()}>
        <div className="lm-modal-header">
          <h2>
            <span className="lm-color-dot" style={{ background: draft.color }} />
            {isCut ? 'Corte nuevo' : draft.label}
            {draft.team && <span className={`lm-team-chip lm-team-${draft.team}`}>{teamName(teams, draft.team)}</span>}
            {draft.linkId && <span className="lm-team-chip" title={draft.cloneOf ? "Jugada clon generada por otro botón" : "Esta jugada generó clones en otras listas"}>{draft.cloneOf ? "clon" : "con clones"}</span>}
          </h2>
          <button className="lm-icon-btn" onClick={close} title={isCut ? 'Guardar el corte y cerrar' : 'Cerrar sin guardar'}><X size={18} /></button>
        </div>

        <div className="lm-event-form">
          <label className="lm-event-field lm-cut-name">
            <span className="lm-cut-name-title">Nombre del corte</span>
            <span className="lm-cut-name-row">
              <input className="lm-input" autoFocus={isCut} value={draft.label} placeholder={categoryName || ''} onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))} onFocus={(e) => isCut && e.target.select()} />
              {renamed && (
                <button type="button" className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => setDraft((d) => ({ ...d, label: categoryName }))} title="Volver al nombre del botón"><RotateCcw size={12} /> {categoryName}</button>
              )}
            </span>
            {categoryName != null && (
              <span className="lm-cut-name-cat">
                Categoría: <b className="lm-color-chip" style={{ background: draft.color }}>{categoryName}</b>
                <em>se mantiene aunque cambies el nombre (estadísticas, listas y filtros cuentan el corte en ella)</em>
              </span>
            )}
          </label>

          <div className="lm-event-field lm-cut-players">
            <span className="lm-cut-players-title">
              Jugadores
              {eventPlayerIds(draft).length > 0 && <em>{eventPlayerIds(draft).length} marcado{eventPlayerIds(draft).length === 1 ? '' : 's'}</em>}
            </span>
            {players.length === 0 ? (
              <span className="lm-time-editor-hint">Este análisis aún no tiene jugadores: añádelos aquí (o impórtalos de NPA STATS con su foto, o desde «Jugadores»).</span>
            ) : (
              <div className="lm-player-grid lm-player-grid-big">
                {[...players].sort((a, b) => (Number(a.number) || 99) - (Number(b.number) || 99)).map((p) => {
                  const on = eventPlayerIds(draft).includes(p.id)
                  return (
                    <button key={p.id} type="button" className={`lm-player-chip ${on ? 'lm-player-chip-on' : ''}`} aria-pressed={on} onClick={() => togglePlayer(p.id)} title={p.name}>
                      <PlayerAvatar player={p} size={30} />
                      <span className="lm-player-chip-name">{p.number ? `${p.number} ` : ''}{p.name}</span>
                      {on && draft.playerRoles?.[p.id] && <span className="lm-badge">{draft.playerRoles[p.id]}</span>}
                    </button>
                  )
                })}
              </div>
            )}
            {onAddPlayer && (
              <div className="lm-cut-players-add">
                <input className="lm-input lm-input-num" placeholder="Nº" value={newNum} onChange={(e) => setNewNum(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addPlayerHere()} />
                <input className="lm-input" placeholder="Añadir jugador (nombre)" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addPlayerHere()} />
                <button type="button" className="lm-btn lm-btn-sm" disabled={!newName.trim()} onClick={addPlayerHere}><Plus size={12} /> Añadir</button>
              </div>
            )}
          </div>

          <label className="lm-event-field">
            Tiempo (ajustable a mano)
            <div className="lm-time-editor">
              <button className="lm-icon-btn" onClick={() => nudgeTime(-1)} title="-1s"><Minus size={13} /></button>
              <input
                className="lm-input lm-input-time"
                value={timeText}
                onChange={(e) => setTimeText(e.target.value)}
                onBlur={(e) => commitTimeText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && commitTimeText(e.target.value)}
              />
              <button className="lm-icon-btn" onClick={() => nudgeTime(1)} title="+1s"><Plus size={13} /></button>
              <span className="lm-time-editor-hint">min:seg — {fmtTime(draft.time)}</span>
              {getVideoTime && (
                <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => { const t = getVideoTime(); setDraft((d) => ({ ...d, time: t })); setTimeText(fmtTimeInput(t)) }} title="Usa el instante actual del vídeo">= vídeo</button>
              )}
            </div>
          </label>

          <div className="lm-event-field">
            <span>Corte: segundos antes / después de la jugada</span>
            <div className="lm-time-editor">
              <input
                className="lm-input lm-input-num" type="number" min={0} step={0.5} value={draft.preRoll}
                onChange={(e) => setDraft((d) => ({ ...d, preRoll: Math.max(0, Number(e.target.value) || 0) }))}
              />
              <input
                className="lm-input lm-input-num" type="number" min={0} step={0.5} value={draft.postRoll}
                onChange={(e) => setDraft((d) => ({ ...d, postRoll: Math.max(0, Number(e.target.value) || 0) }))}
              />
              <span className="lm-time-editor-hint">
                {fmtTimeInput(Math.max(0, draft.time - draft.preRoll))} → {fmtTimeInput(draft.time + draft.postRoll)}
              </span>
              {getVideoTime && (
                <>
                  <button className="lm-btn lm-btn-sm lm-btn-ghost" title="El corte empieza en el instante actual del vídeo"
                    onClick={() => setDraft((d) => ({ ...d, preRoll: Math.max(0, Math.round((d.time - getVideoTime()) * 10) / 10) }))}>Inicio = vídeo</button>
                  <button className="lm-btn lm-btn-sm lm-btn-ghost" title="El corte termina en el instante actual del vídeo"
                    onClick={() => setDraft((d) => ({ ...d, postRoll: Math.max(0, Math.round((getVideoTime() - d.time) * 10) / 10) }))}>Fin = vídeo</button>
                </>
              )}
            </div>
          </div>

          {draft.source?.kind === 'npa-stats' && (
            <div className="lm-event-field">
              <span className="lm-time-editor-hint">
                NPA STATS: parte {draft.source.half} · reloj {fmtClock(draft.source.remaining)}
              </span>
              <label className="lm-editor-checkbox">
                <input type="checkbox" checked={!!draft.timeLocked} onChange={(e) => setDraft((d) => ({ ...d, timeLocked: e.target.checked }))} />
                Hora fijada a mano (sirve de ancla para sincronizar el resto)
              </label>
            </div>
          )}

          {fields.filter((f) => fieldKind(f) === 'multi').map((f) => (
            <div key={f.id} className="lm-event-field">
              <span>{f.label}</span>
              <div className="lm-multi">
                {f.options.map((o) => {
                  const cur = draft.tags[f.id] || []
                  const on = cur.includes(o)
                  return (
                    <button key={o} type="button" className={`lm-quick-opt ${on ? 'lm-quick-opt-on' : ''}`} onClick={() => setTag(f.id, on ? cur.filter((x) => x !== o) : [...cur, o])}>{o}</button>
                  )
                })}
              </div>
            </div>
          ))}

          {fields.filter((f) => fieldKind(f) !== 'multi').map((f) => (
            <label key={f.id} className="lm-event-field">
              {f.label}
              {fieldKind(f) === 'text' ? (
                <input
                  className="lm-input"
                  value={draft.tags[f.id] || ''}
                  onChange={(e) => setTag(f.id, e.target.value)}
                />
              ) : (
                <select
                  className="lm-select"
                  value={draft.tags[f.id] || ''}
                  onChange={(e) => setTag(f.id, e.target.value)}
                >
                  <option value="">—</option>
                  {f.options.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              )}
            </label>
          ))}

          <div className="lm-event-field lm-tx-field">
            <span>Representación táctica</span>
            <TacticsEditor value={tx} onChange={(next) => { setTx(next); setTxTouched(true) }} goalAvailable />
            {draft.zoneCoarse && !txTouched && <span className="lm-time-editor-hint">Zona importada de NPA STATS (solo distingue 9 zonas): márcala de nuevo en el campo para precisar.</span>}
          </div>

          <label className="lm-event-field">
            Notas
            <textarea
              className="lm-textarea"
              rows={2}
              value={draft.notes}
              onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
            />
          </label>

          <div className="lm-event-annotate">
            <button className="lm-btn lm-btn-ghost" onClick={() => onDraw(draft)}>
              <PenLine size={14} /> Dibujar en esta jugada
            </button>
            {linkedDrawings > 0 && <span className="lm-time-editor-hint">{linkedDrawings} dibujo{linkedDrawings === 1 ? '' : 's'} vinculado{linkedDrawings === 1 ? '' : 's'}</span>}
            {draft.annotationDataUrl && (
              <img className="lm-annotation-thumb" src={draft.annotationDataUrl} alt="Anotación (versión anterior)" />
            )}
          </div>
        </div>

        <div className="lm-modal-footer">
          {isCut && (
            <button className="lm-btn lm-btn-ghost" onClick={onClose} title="No guardar este corte"><Trash2 size={14} /> Descartar corte</button>
          )}
          {isCut && onCutDialog && (
            <label className="lm-editor-checkbox lm-cut-opt" title="Si lo desactivas, los cortes manuales se guardan al cerrarlos sin abrir este diálogo. Se puede volver a activar con el botón «Diálogo al cortar» de la botonera.">
              <input type="checkbox" checked={cutDialog} onChange={(e) => onCutDialog(e.target.checked)} />
              Abrir este diálogo al cerrar cada corte
            </label>
          )}
          {onDelete && (
            <button className="lm-btn lm-btn-danger" onClick={() => onDelete(draft.id)}>
              <Trash2 size={14} /> Borrar jugada
            </button>
          )}
          <button className="lm-btn lm-btn-primary" onClick={save}>
            <Check size={14} /> Guardar
          </button>
        </div>
      </div>
    </div>
  )
}
