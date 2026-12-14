import { Link2, Trash2, X } from 'lucide-react'
import { fmtTime, teamName } from '../model.js'

// Se abre al borrar una jugada que tiene clones enlazados (p. ej. un córner y la
// «defensa de córner» del rival): pregunta si los clones se van con ella.
export default function DeleteEventModal({ event, clones, teams, onOnly, onAll, onCancel }) {
  const name = (e) => `${e.label}${e.team ? ` (${teamName(teams, e.team)})` : ''} · ${fmtTime(e.time)}`
  return (
    <div className="lm-modal-backdrop" onClick={onCancel}>
      <div className="lm-modal lm-del" onClick={(e) => e.stopPropagation()}>
        <div className="lm-modal-header">
          <h2><Trash2 size={18} /> Borrar jugada con clones</h2>
          <button className="lm-icon-btn" onClick={onCancel}><X size={18} /></button>
        </div>
        <p><strong>{name(event)}</strong> generó {clones.length === 1 ? 'una jugada clon' : `${clones.length} jugadas clon`} en otras listas:</p>
        <ul className="lm-del-list">
          {clones.map((c) => <li key={c.id}><Link2 size={12} /> {name(c)}</li>)}
        </ul>
        <p className="lm-xp-hint">Puedes deshacerlo después con Ctrl+Z.</p>
        <div className="lm-modal-footer lm-del-actions">
          <button className="lm-btn lm-btn-ghost" onClick={onCancel}>Cancelar</button>
          <button className="lm-btn" onClick={onOnly}>Borrar solo esta</button>
          <button className="lm-btn lm-btn-danger" onClick={onAll}>Borrar también {clones.length === 1 ? 'el clon' : 'los clones'}</button>
        </div>
      </div>
    </div>
  )
}
