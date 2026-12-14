import { ArrowDown, ArrowUp, Download, Play, X } from 'lucide-react'
import { codedFields, fieldKind, fmtTime, optionColor, textColorFor } from '../model.js'
import { buttonOf } from '../playlists.js'
import { useState } from 'react'
import PlaylistGenerator from './PlaylistGenerator.jsx'

export default function PlaylistPanel({
  selectedEvents,
  onReorder,
  onRemove,
  onPlaySequential,
  onExport,
  generator,
  panels = [],
  onSetTag,
}) {
  const [bulkKey, setBulkKey] = useState('')
  const [bulkOpt, setBulkOpt] = useState('')
  function move(index, dir) {
    const next = [...selectedEvents]
    const target = index + dir
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    onReorder(next.map((e) => e.id))
  }
  const none = !selectedEvents.length

  // grupos de subcategorias disponibles entre las jugadas de la lista (para codificar en bloque)
  const bulkGroups = []
  for (const ev of selectedEvents) {
    const b = buttonOf(ev, panels)
    if (!b) continue
    for (const f of codedFields(b)) {
      const key = `${b.id}|${f.id}`
      if (!bulkGroups.some((g) => g.key === key)) bulkGroups.push({ key, button: b, field: f })
    }
  }
  const bulk = bulkGroups.find((g) => g.key === bulkKey)
  function applyBulk() {
    if (!bulk || !bulkOpt) return
    for (const ev of selectedEvents) {
      if (ev.buttonId === bulk.button.id) onSetTag(ev.id, bulk.field.id, fieldKind(bulk.field) === 'multi' ? [bulkOpt] : bulkOpt)
    }
  }

  return (
    <div className="lm-playlist">
      <PlaylistGenerator {...generator} />
      {bulkGroups.length > 0 && (
        <div className="lm-bulk">
          <span>Codificar toda la lista:</span>
          <select className="lm-select" value={bulkKey} onChange={(e) => { setBulkKey(e.target.value); setBulkOpt('') }}>
            <option value="">Elegir grupo…</option>
            {bulkGroups.map((g) => <option key={g.key} value={g.key}>{g.button.name} › {g.field.label}</option>)}
          </select>
          {bulk && (
            <select className="lm-select" value={bulkOpt} onChange={(e) => setBulkOpt(e.target.value)}>
              <option value="">Opción…</option>
              {bulk.field.options.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          )}
          <button className="lm-btn lm-btn-sm" disabled={!bulk || !bulkOpt} onClick={applyBulk}>Aplicar</button>
        </div>
      )}
      <div className="lm-playlist-list">
        {selectedEvents.length === 0 && (
          <div className="lm-dashboard-empty">
            Marca la casilla de las jugadas en la lista para añadirlas aqui.
          </div>
        )}
        {selectedEvents.map((ev, i) => (
          <div key={ev.id} className="lm-playlist-item">
          <div className="lm-playlist-row">
            <span className="lm-playlist-index">{i + 1}</span>
            <span className="lm-color-dot" style={{ background: ev.color }} />
            <span className="lm-event-row-label">{ev.label}</span>
            <span className="lm-event-row-time">{fmtTime(ev.time)}</span>
            <button className="lm-icon-btn" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={13} /></button>
            <button className="lm-icon-btn" disabled={i === selectedEvents.length - 1} onClick={() => move(i, 1)}><ArrowDown size={13} /></button>
            <button className="lm-icon-btn lm-icon-btn-danger" onClick={() => onRemove(ev.id)}><X size={13} /></button>
          </div>
          <CodeSelectors ev={ev} button={buttonOf(ev, panels)} onSetTag={onSetTag} />
          </div>
        ))}
      </div>

      <div className="lm-playlist-actions">
        <button className="lm-btn lm-btn-ghost" disabled={none} onClick={onPlaySequential}>
          <Play size={14} /> Reproducir playlist
        </button>
        <button className="lm-btn lm-btn-primary" disabled={none} onClick={onExport}
          title="Clips separados, un vídeo común, índice CSV… en .zip, en una carpeta o en descargas sueltas">
          <Download size={14} /> Exportar{none ? '' : ` (${selectedEvents.length})`}…
        </button>
      </div>
    </div>
  )
}

// Subcategorias de un corte, editables sin salir de la lista de reproduccion
function CodeSelectors({ ev, button, onSetTag }) {
  const fields = codedFields(button)
  if (!fields.length) return null
  return (
    <div className="lm-playcode">
      {fields.map((f) => {
        const value = ev.tags?.[f.id]
        if (fieldKind(f) === 'multi') {
          const cur = value || []
          return f.options.map((o) => (
            <button key={f.id + o} className={`lm-code-chip ${cur.includes(o) ? 'lm-code-chip-on' : ''}`}
              style={cur.includes(o) && optionColor(f, o) ? { background: optionColor(f, o), color: textColorFor(optionColor(f, o)) } : undefined}
              onClick={() => onSetTag(ev.id, f.id, cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o])}>{o}</button>
          ))
        }
        return (
          <select key={f.id} className={`lm-select ${value ? '' : 'lm-code-chip-empty'}`} value={value || ''} title={f.label}
            onChange={(e) => onSetTag(ev.id, f.id, e.target.value || null)}>
            <option value="">{f.label}…</option>
            {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        )
      })}
    </div>
  )
}
