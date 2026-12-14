import { useEffect, useRef } from 'react'
import { Check, ClipboardList, X } from 'lucide-react'
import GoalZonePicker from './GoalZonePicker.jsx'
import { codedFields, fieldKind, fmtTime, optionColor, textColorFor } from '../model.js'

// Barra de codificacion rapida: al pulsar un boton con subcategorias se crea la
// jugada al instante (el video no se para) y aqui se elige su subcategoria con
// un toque o con las teclas 1-9 (opciones del grupo activo). En botones con
// varios grupos, al elegir uno pasa al siguiente. Esc o ✕ la cierra dejando la
// jugada sin codificar (se puede codificar luego desde la lista).
export default function QuickCodeBar({ event, button, onSet, onSetGoalZone, onOpenForm, onClose }) {
  const withGoal = !!button.goalZoneEnabled
  const fields = codedFields(button)
  const tags = event.tags || {}
  const isSet = (f) => (fieldKind(f) === 'multi' ? (tags[f.id] || []).length > 0 : !!tags[f.id])
  const active = fields.find((f) => !isSet(f)) || fields[fields.length - 1]
  const allDone = fields.every((f) => fieldKind(f) === 'multi' ? true : isSet(f)) && (!withGoal || !!event.goalZone)
  const latest = useRef({})
  latest.current = { active, onSet, onClose, event }

  function choose(f, option) {
    if (fieldKind(f) === 'multi') {
      const cur = tags[f.id] || []
      onSet(event.id, f.id, cur.includes(option) ? cur.filter((o) => o !== option) : [...cur, option])
    } else {
      onSet(event.id, f.id, tags[f.id] === option ? null : option)
    }
  }

  // teclas 1-9 sobre las opciones del grupo activo; Esc cierra
  useEffect(() => {
    function onKey(e) {
      const tag = document.activeElement?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'Escape') { latest.current.onClose(); return }
      if (/^[1-9]$/.test(e.key) && latest.current.active) {
        const opt = latest.current.active.options[Number(e.key) - 1]
        if (opt) { e.preventDefault(); e.stopPropagation(); choose(latest.current.active, opt) }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.id, tags])

  // una vez codificados todos los grupos de una sola opcion, se cierra sola
  useEffect(() => {
    if (!allDone || fields.some((f) => fieldKind(f) === 'multi')) return undefined
    // cada cambio reinicia la cuenta atras: da tiempo a corregir la sugerencia
    // de la porteria (p. ej. de A puerta a Gol) antes de que se cierre
    const id = setTimeout(() => latest.current.onClose(), withGoal ? 2600 : 1200)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allDone, event.id, tags, event.goalZone])

  return (
    <div className="lm-quick" style={{ '--tag-color': event.color, '--tag-text': textColorFor(event.color) }}>
      <div className="lm-quick-head">
        <span className="lm-quick-title">{event.label} · {fmtTime(event.time)}</span>
        {allDone && <span className="lm-quick-ok"><Check size={14} /> codificado</span>}
        <span className="lm-quick-spacer" />
        <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={onOpenForm} title="Zona, jugadores, notas, límites del corte…">
          <ClipboardList size={12} /> Ficha
        </button>
        <button className="lm-icon-btn" onClick={onClose} title="Cerrar (Esc)"><X size={14} /></button>
      </div>
      <div className="lm-quick-body">
      <div className="lm-quick-fields">
      {fields.map((f) => {
        const kind = fieldKind(f)
        const current = tags[f.id]
        const isActive = f === active && !allDone
        return (
          <div key={f.id} className={`lm-quick-row ${isActive ? 'lm-quick-row-active' : ''}`}>
            {fields.length > 1 && <span className="lm-quick-group">{f.label}</span>}
            {f.options.map((o, i) => {
              const on = kind === 'multi' ? (current || []).includes(o) : current === o
              return (
                <button key={o} className={`lm-quick-opt ${on ? 'lm-quick-opt-on' : ''} ${optionColor(f, o) ? 'lm-quick-opt-colored' : ''}`}
                  style={optionColor(f, o) ? { '--opt-color': optionColor(f, o), '--opt-text': textColorFor(optionColor(f, o)) } : undefined}
                  onClick={() => choose(f, o)}>
                  {isActive && i < 9 && <kbd>{i + 1}</kbd>}
                  {o}
                </button>
              )
            })}
          </div>
        )
      })}
      </div>
      {withGoal && (
        <div className="lm-quick-goal">
          <GoalZonePicker zone={event.goalZone} onChange={(z) => onSetGoalZone(event.id, z)} compact />
          <span className="lm-tele-hint">Dentro = a puerta · poste = al palo · fuera del marco = fuera</span>
        </div>
      )}
      </div>
    </div>
  )
}
