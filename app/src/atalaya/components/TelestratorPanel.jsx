import { ArrowDownToLine, ArrowUpToLine, Copy, Download, Eraser, Eye, EyeOff, Lock, LockOpen, PenLine, Redo2, Trash2, Undo2, X, Plus } from 'lucide-react'
import { fmtTimeInput, parseTimeInput } from '../model.js'
import { isAnimated, removeKeyframe } from '../annotations.js'
import { PALETTE, TYPE_LABEL } from '../teleTools.js'

const TOOL_LABEL = TYPE_LABEL

export default function TelestratorPanel({
  editing, onToggleEditing, style, onStyle, defaultDuration, onDefaultDuration,
  annotations, selected, onSelect, onSeek, currentTime,
  onPatchSelected, onDeleteSelected, onDuplicateSelected, onAddKeyframe, onChangeSelected,
  canUndo, canRedo, onUndo, onRedo, onExportFrame, contextEvent, onClearContext, onClearAll,
  onPatchAnnotation, onReorder,
}) {
  const sel = selected
  const timeLabel = (a) => `${fmtTimeInput(a.t0)} → ${fmtTimeInput(a.t1)}`

  return (
    <div className="lm-tele">
      <div className="lm-tele-top">
        <button className={`lm-btn ${editing ? 'lm-btn-active' : ''}`} onClick={onToggleEditing}>
          <PenLine size={15} /> {editing ? 'Telestración activa' : 'Activar telestración'}
        </button>
        <button className="lm-icon-btn" disabled={!canUndo} onClick={onUndo} title="Deshacer (Ctrl+Z)"><Undo2 size={16} /></button>
        <button className="lm-icon-btn" disabled={!canRedo} onClick={onRedo} title="Rehacer (Ctrl+Y)"><Redo2 size={16} /></button>
      </div>

      {contextEvent && (
        <div className="lm-tele-context">
          Vinculando dibujos a la jugada: <strong>{contextEvent.label}</strong>
          <button className="lm-icon-btn" onClick={onClearContext} title="Dejar de vincular"><X size={13} /></button>
        </div>
      )}

      <div className="lm-tele-hint-box">
        Las herramientas de dibujo están en la barra bajo el vídeo (se muestra al activar la telestración).
        Aquí puedes ver y ajustar todos los dibujos: tiempos, fotogramas clave y estilo.
      </div>

      <div className="lm-tele-section">
        <div className="lm-tele-swatches">
          {PALETTE.map((c) => (
            <button
              key={c}
              className={`lm-color-swatch ${(sel ? sel.style.color : style.color) === c ? 'lm-color-swatch-active' : ''}`}
              style={{ background: c }}
              onClick={() => (sel ? onPatchSelected({ style: { ...sel.style, color: c } }) : onStyle({ color: c }))}
            />
          ))}
          <input
            type="color"
            className="lm-color-swatch"
            value={sel ? sel.style.color : style.color}
            onChange={(e) => (sel ? onPatchSelected({ style: { ...sel.style, color: e.target.value } }) : onStyle({ color: e.target.value }))}
          />
        </div>
        <StyleControls style={sel ? sel.style : style} type={sel?.type} onChange={(patch) => (sel ? onPatchSelected({ style: { ...sel.style, ...patch } }) : onStyle(patch))} />
        {!sel && (
          <label className="lm-tele-row">
            Duración visible por defecto (s)
            <input
              className="lm-input lm-input-num"
              type="number" min={0.5} step={0.5}
              value={Number.isFinite(defaultDuration) ? defaultDuration : ''}
              placeholder="hasta el final"
              onChange={(e) => onDefaultDuration(Math.max(0.5, Number(e.target.value) || 4))}
            />
          </label>
        )}
      </div>

      {sel && (
        <div className="lm-tele-section lm-tele-selected">
          <div className="lm-tele-selected-head">
            <strong>{TOOL_LABEL[sel.type] || sel.type}</strong>
            <span className={`lm-badge ${isAnimated(sel) ? 'lm-badge-anim' : ''}`}>
              {isAnimated(sel) ? `Animada · ${sel.keyframes.length} fotogramas clave` : 'Estática'}
            </span>
            <button className="lm-icon-btn" onClick={() => onReorder(sel.id, 'front')} title="Traer al frente (queda encima de los demás)"><ArrowUpToLine size={14} /></button>
            <button className="lm-icon-btn" onClick={() => onReorder(sel.id, 'back')} title="Enviar al fondo"><ArrowDownToLine size={14} /></button>
            <button className="lm-icon-btn" onClick={onDuplicateSelected} title="Duplicar (Ctrl+D)"><Copy size={14} /></button>
            <button className="lm-icon-btn lm-icon-btn-danger" onClick={onDeleteSelected} title="Eliminar (Supr)"><Trash2 size={14} /></button>
          </div>

          {(sel.type === 'text') && (
            <textarea
              className="lm-textarea" rows={2} value={sel.text}
              onChange={(e) => onPatchSelected({ text: e.target.value })}
            />
          )}
          {sel.type === 'marker' && (
            <label className="lm-tele-row">
              Dorsal / etiqueta
              <input
                className="lm-input lm-input-num" value={sel.style.label} maxLength={3}
                onChange={(e) => onPatchSelected({ style: { ...sel.style, label: e.target.value } })}
              />
            </label>
          )}

          <div className="lm-tele-row">
            <span>Visible</span>
            <TimeField value={sel.t0} onCommit={(v) => onPatchSelected({ t0: Math.min(v, sel.t1) })} />
            <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => onPatchSelected({ t0: Math.min(currentTime, sel.t1) })}>= ahora</button>
          </div>
          <div className="lm-tele-row">
            <span>hasta</span>
            <TimeField value={sel.t1} onCommit={(v) => onPatchSelected({ t1: Math.max(v, sel.t0) })} />
            <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => onPatchSelected({ t1: Math.max(currentTime, sel.t0) })}>= ahora</button>
          </div>

          <div className="lm-tele-anim">
            <button className="lm-btn lm-btn-sm" onClick={onAddKeyframe} title="Fija la posición actual de la figura en este instante; al mover el vídeo la figura se desplaza entre fotogramas clave">
              <Plus size={12} /> Fotograma clave aquí
            </button>
            <span className="lm-tele-hint">Mueve la figura en otro instante para animarla (manual, sin seguimiento automático).</span>
            {isAnimated(sel) && sel.keyframes.map((k, i) => (
              <div key={i} className="lm-tele-kf">
                <button className="lm-event-row-time" onClick={() => onSeek(k.t)}>{fmtTimeInput(k.t)}</button>
                <button className="lm-icon-btn lm-icon-btn-danger" onClick={() => onChangeSelected(removeKeyframe(sel, i))}><Trash2 size={12} /></button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="lm-tele-section">
        <div className="lm-tele-list-head">
          <strong>Anotaciones ({annotations.length})</strong>
          <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={onExportFrame} title="Guarda el fotograma actual con los dibujos visibles, a resolución nativa">
            <Download size={12} /> Fotograma PNG
          </button>
          {annotations.length > 0 && (
            <button className="lm-icon-btn lm-icon-btn-danger" onClick={onClearAll} title="Borrar todas"><Eraser size={14} /></button>
          )}
        </div>
        <div className="lm-tele-list">
          {annotations.length === 0 && <div className="lm-dashboard-empty">Activa la telestración y dibuja sobre el vídeo pausado.</div>}
          {[...annotations].sort((a, b) => a.t0 - b.t0).map((a) => (
            <div key={a.id} className={`lm-tele-item ${sel?.id === a.id ? 'lm-tele-item-active' : ''} ${a.hidden ? 'lm-tele-item-hidden' : ''}`} onClick={() => { onSelect(a.id); onSeek(a.t0) }}>
              <span className="lm-color-dot" style={{ background: a.style.color }} />
              <span className="lm-tele-item-name">{TOOL_LABEL[a.type] || a.type}{a.type === 'text' && a.text ? `: ${a.text.slice(0, 18)}` : ''}</span>
              {isAnimated(a) && <span className="lm-badge lm-badge-anim">anim</span>}
              {a.eventId && <span className="lm-badge">jugada</span>}
              <span className="lm-tele-item-time">{timeLabel(a)}</span>
              <button className="lm-icon-btn" title={a.hidden ? 'Mostrar' : 'Ocultar'} onClick={(e) => { e.stopPropagation(); onPatchAnnotation(a.id, { hidden: !a.hidden }) }}>
                {a.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
              <button className={`lm-icon-btn ${a.locked ? 'lm-icon-btn-on' : ''}`} title={a.locked ? 'Desbloquear' : 'Bloquear (no se puede mover ni seleccionar en el vídeo)'} onClick={(e) => { e.stopPropagation(); onPatchAnnotation(a.id, { locked: !a.locked }) }}>
                {a.locked ? <Lock size={13} /> : <LockOpen size={13} />}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function TimeField({ value, onCommit }) {
  return (
    <input
      key={value}
      className="lm-input lm-input-time"
      defaultValue={fmtTimeInput(value)}
      onBlur={(e) => { const v = parseTimeInput(e.target.value); if (v != null) onCommit(v) }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur() }}
    />
  )
}

function StyleControls({ style, type, onChange }) {
  const showFill = !type || ['circle', 'ellipse', 'rect', 'polygon', 'cone'].includes(type)
  const showHead = type && ['arrow', 'line', 'free'].includes(type)
  const showCurved = !type || type === 'arrow'
  const showZoom = type === 'magnifier'
  const showAngle = type === 'cone'
  const showSize = type === 'marker'
  const showFont = ['text', 'timer', 'target', 'offside'].includes(type)
  return (
    <div className="lm-tele-style">
      <label className="lm-tele-row">Grosor
        <input type="range" min={2} max={20} value={style.width} onChange={(e) => onChange({ width: Number(e.target.value) })} />
      </label>
      <label className="lm-tele-row">{type === 'spotlight' ? 'Oscuridad' : 'Opacidad'}
        <input type="range" min={0.1} max={1} step={0.05} value={style.opacity} onChange={(e) => onChange({ opacity: Number(e.target.value) })} />
      </label>
      {showFont && (
        <label className="lm-tele-row">Tamaño de texto
          <input type="range" min={16} max={90} value={style.fontSize} onChange={(e) => onChange({ fontSize: Number(e.target.value) })} />
        </label>
      )}
      {showSize && (
        <label className="lm-tele-row">Tamaño
          <input type="range" min={10} max={50} value={style.size} onChange={(e) => onChange({ size: Number(e.target.value) })} />
        </label>
      )}
      {showZoom && (
        <label className="lm-tele-row">Aumento ×{style.zoom}
          <input type="range" min={1.5} max={5} step={0.5} value={style.zoom} onChange={(e) => onChange({ zoom: Number(e.target.value) })} />
        </label>
      )}
      {showAngle && (
        <label className="lm-tele-row">Apertura {style.angle}°
          <input type="range" min={10} max={80} value={style.angle} onChange={(e) => onChange({ angle: Number(e.target.value) })} />
        </label>
      )}
      <div className="lm-tele-checks">
        <label><input type="checkbox" checked={style.dashed} onChange={(e) => onChange({ dashed: e.target.checked })} /> Discontinua</label>
        {showFill && <label><input type="checkbox" checked={style.fill} onChange={(e) => onChange({ fill: e.target.checked })} /> Relleno</label>}
        {showHead && <label><input type="checkbox" checked={style.head} onChange={(e) => onChange({ head: e.target.checked })} /> Punta</label>}
        {showCurved && !type && <label><input type="checkbox" checked={style.curved} onChange={(e) => onChange({ curved: e.target.checked })} /> Flecha curva</label>}
      </div>
    </div>
  )
}
