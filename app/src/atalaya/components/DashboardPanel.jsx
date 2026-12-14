import { useState } from 'react'
import { ClipboardList, Eye, EyeOff, LayoutGrid, Link2, Minus, Move, Plus, Rows3, Settings, Timer, X } from 'lucide-react'
import { fmtTime, teamName, textColorFor } from '../model.js'
import { hotkeyLabel, moveButtonTo, setButtonSize } from '../tagging.js'

const LS_VIEW = 'atalaya.dashboard.view'
const LS_SIZE = 'atalaya.dashboard.size'
const SIZES = [{ id: 's', label: 'S', title: 'Botones pequeños' }, { id: 'm', label: 'M', title: 'Botones medianos' }, { id: 'l', label: 'L', title: 'Botones grandes' }]

function stored(key, allowed, fallback) {
  try {
    const v = localStorage.getItem(key)
    return allowed.includes(v) ? v : fallback
  } catch { return fallback }
}
function store(key, value) {
  try { localStorage.setItem(key, value) } catch { /* sin almacenamiento: no se recuerda */ }
}

// Panel de etiquetado. Por defecto muestra TODOS los paneles a la vez (cada uno como
// una seccion con todos sus botones) para no tener que cambiar de pestaña mientras
// se etiqueta; la vista por pestañas sigue disponible.
export default function DashboardPanel({ panels, activePanelId, onSelectPanel, onTag, onEditPanels, teams, openPeriods = {}, onCancelPeriod, currentTime = 0, onChangePanels, scale = 1, onScale, cutDialog, onCutDialog }) {
  const [organize, setOrganize] = useState(false) // arrastrar botones y cambiar su tamaño
  const [dragId, setDragId] = useState(null)
  const [view, setViewState] = useState(() => stored(LS_VIEW, ['all', 'tabs'], 'all'))
  const [size, setSizeState] = useState(() => stored(LS_SIZE, ['s', 'm', 'l'], 'm'))
  const setView = (v) => { setViewState(v); store(LS_VIEW, v) }
  const setSize = (v) => { setSizeState(v); store(LS_SIZE, v) }
  const visible = panels.filter((p) => !p.hidden)
  const activePanel = visible.find((p) => p.id === activePanelId) || visible[0]
  const togglePanel = (id) => onChangePanels?.(panels.map((p) => (p.id === id ? { ...p, hidden: !p.hidden } : p)))
  const openCount = (panel) => panel.buttons.filter((b) => openPeriods[b.id]).length
  const shown = view === 'all' ? visible : activePanel ? [activePanel] : []
  const total = visible.reduce((n, p) => n + p.buttons.length, 0)

  // funcion (no componente): asi los botones no se vuelven a montar con cada fotograma del video
  const drop = (panelId, beforeId) => {
    if (dragId && onChangePanels) onChangePanels(moveButtonTo(panels, dragId, panelId, beforeId))
    setDragId(null)
  }
  const resize = (btn, dw, dh) => onChangePanels?.(setButtonSize(panels, btn.id, { w: (btn.w || 1) + dw, h: (btn.h || 1) + dh }))

  function renderButton(panel, btn) {
    const open = openPeriods[btn.id]
    const links = btn.links?.length || 0
    return (
      <button
        key={btn.id}
        className={`lm-tag-btn ${open ? 'lm-tag-btn-open' : ''}`}
        style={{ '--tag-color': btn.color, '--tag-text': textColorFor(btn.color), gridColumn: `span ${btn.w || 1}`, gridRow: `span ${btn.h || 1}` }}
        draggable={organize}
        onDragStart={organize ? (e) => { setDragId(btn.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', btn.id) } : undefined}
        onDragOver={organize ? (e) => e.preventDefault() : undefined}
        onDrop={organize ? (e) => { e.preventDefault(); e.stopPropagation(); drop(panel.id, btn.id) } : undefined}
        onDragEnd={organize ? () => setDragId(null) : undefined}
        onClick={() => { if (!organize) onTag(panel, btn) }}
        title={btn.type === 'period' ? (open ? 'Grabando el corte: pulsa para terminarlo' : 'Corte manual: pulsa para empezar a grabar el corte y vuelve a pulsar para terminarlo') : undefined}
      >
        <span className="lm-tag-btn-name">{btn.name}</span>
        {organize && (
          <span className="lm-tag-btn-size" onClick={(e) => e.stopPropagation()}>
            <span title="Ancho">↔ <i role="button" onClick={() => resize(btn, -1, 0)}><Minus size={10} /></i>{btn.w || 1}<i role="button" onClick={() => resize(btn, 1, 0)}><Plus size={10} /></i></span>
            <span title="Alto">↕ <i role="button" onClick={() => resize(btn, 0, -1)}><Minus size={10} /></i>{btn.h || 1}<i role="button" onClick={() => resize(btn, 0, 1)}><Plus size={10} /></i></span>
          </span>
        )}
        {btn.team && <span className={`lm-tag-btn-team lm-team-${btn.team}`}>{teamName(teams, btn.team)}</span>}
        {btn.hotkey && <span className="lm-tag-btn-key">{hotkeyLabel(btn.hotkey)}</span>}
        <span className="lm-tag-btn-badges">
          {btn.type === 'period' && <Timer size={11} />}
          {links > 0 && <span title={`Crea también ${links} jugada${links > 1 ? 's' : ''} clon`}><Link2 size={11} /> {links}</span>}
        </span>
        {open && (
          <span className="lm-tag-btn-live">
            <i className="lm-rec-dot" /> REC {fmtTime(Math.max(0, currentTime - open.start))}
            <span
              role="button"
              className="lm-tag-btn-cancel"
              title="Descartar este corte"
              onClick={(e) => { e.stopPropagation(); onCancelPeriod(btn.id) }}
            ><X size={11} /></span>
          </span>
        )}
      </button>
    )
  }

  return (
    <div className={`lm-dashboard lm-dashboard-${size} ${view === 'all' ? 'lm-dashboard-all' : ''}`}>
      <div className="lm-dashboard-tabs">
        {view === 'tabs' && visible.map((p) => (
          <button
            key={p.id}
            className={`lm-tab ${p.id === activePanel?.id ? 'lm-tab-active' : ''}`}
            onClick={() => onSelectPanel(p.id)}
          >
            {p.name}
            {openCount(p) > 0 && <span className="lm-tab-live" title="Hay cortes grabándose en este panel" />}
          </button>
        ))}
        {view === 'all' && <span className="lm-dashboard-title">Etiquetas · {total} botones</span>}
        <span className="lm-dashboard-tools">
          <span className="lm-seg" role="group" aria-label="Vista">
            <button className={view === 'all' ? 'on' : ''} title="Ver todos los paneles a la vez" onClick={() => setView('all')}><LayoutGrid size={13} /></button>
            <button className={view === 'tabs' ? 'on' : ''} title="Ver un panel por pestaña" onClick={() => setView('tabs')}><Rows3 size={13} /></button>
          </span>
          {onScale && (
            <label className="lm-scale" title="Tamaño de toda la botonera (zoom). Doble clic: 100 %">
              <Minus size={11} />
              <input type="range" min={60} max={180} step={10} value={Math.round(scale * 100)} onChange={(e) => onScale(Number(e.target.value) / 100)} onDoubleClick={() => onScale(1)} />
              <Plus size={11} /> <em>{Math.round(scale * 100)} %</em>
            </label>
          )}
          <span className="lm-seg" role="group" aria-label="Tamaño de los botones">
            {SIZES.map((s) => <button key={s.id} className={size === s.id ? 'on' : ''} title={s.title} onClick={() => setSize(s.id)}>{s.label}</button>)}
          </span>
          {onCutDialog && (
            <button className={`lm-btn lm-btn-sm ${cutDialog ? 'lm-btn-primary' : 'lm-btn-ghost'}`} aria-pressed={!!cutDialog} onClick={() => onCutDialog(!cutDialog)}
              title={cutDialog ? 'Al cerrar un corte manual se abre el diálogo para codificarlo (nombre, subcategorías, jugador, zona, notas). Pulsa para desactivarlo.' : 'Desactivado: los cortes manuales se guardan sin abrir el diálogo. Pulsa para activarlo.'}>
              <ClipboardList size={12} /> Diálogo al cortar: {cutDialog ? 'sí' : 'no'}
            </button>
          )}
          {onChangePanels && (
            <button className={`lm-btn lm-btn-sm ${organize ? 'lm-btn-primary' : 'lm-btn-ghost'}`} title="Organizar: arrastra los botones para cambiarlos de sitio (también entre paneles) y ajusta su tamaño" onClick={() => setOrganize((o) => !o)}>
              <Move size={12} /> {organize ? 'Listo' : 'Organizar'}
            </button>
          )}
          <button className="lm-icon-btn" title="Editar paneles y botones" onClick={onEditPanels}>
            <Settings size={16} />
          </button>
        </span>
      </div>

      {onChangePanels && panels.length > 1 && (
        <div className="lm-panel-chips" title="Elige qué paneles ves y usas ahora (los ocultos no se muestran ni responden a sus teclas)">
          {panels.map((p) => (
            <button key={p.id} className={`lm-panel-chip ${p.hidden ? '' : 'on'}`} onClick={() => togglePanel(p.id)}>
              {p.hidden ? <EyeOff size={11} /> : <Eye size={11} />} {p.name} <small>{p.buttons.length}</small>
            </button>
          ))}
        </div>
      )}

      <div className={view === 'all' ? 'lm-dashboard-sections' : ''} style={scale !== 1 ? { zoom: scale } : undefined}>
        {shown.map((panel) => (
          <section key={panel.id} className="lm-dashboard-section">
            {view === 'all' && (
              <h4 className="lm-dashboard-section-title">
                {panel.name}
                {openCount(panel) > 0 && <span className="lm-tab-live" />}
              </h4>
            )}
            <div className={`lm-dashboard-grid ${organize ? 'lm-dashboard-grid-org' : ''}`} onDragOver={organize ? (e) => e.preventDefault() : undefined} onDrop={organize ? (e) => { e.preventDefault(); drop(panel.id, null) } : undefined}>
              {panel.buttons.map((btn) => renderButton(panel, btn))}
              {panel.buttons.length === 0 && (
                <div className="lm-dashboard-empty">Este panel no tiene botones todavía. Pulsa el engranaje para añadirlos.</div>
              )}
            </div>
          </section>
        ))}
        {visible.length === 0 && <div className="lm-dashboard-empty">{panels.length === 0 ? 'No hay paneles. Pulsa el engranaje para crear el primero.' : 'Todos los paneles están ocultos: actívalos arriba.'}</div>}
      </div>
    </div>
  )
}
