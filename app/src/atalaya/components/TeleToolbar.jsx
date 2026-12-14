import { useState } from 'react'
import { ChevronDown, ChevronUp, Copy, Crosshair, Eraser, HelpCircle, Redo2, Star, Trash2, Undo2, X } from 'lucide-react'
import { BUILTIN_STYLES, loadUserStyles, makeFavorite, saveUserStyles } from '../teleStyles.js'
import { DURATIONS, PALETTE, TOOL_GROUPS, WIDTHS } from '../teleTools.js'
import { TRACKABLE_TYPES } from '../annotations.js'
import { TRACK_PRESETS } from '../trackRunner.js'

// Barra de telestracion (tipo Once): herramientas, color, grosor, duracion y acciones
// a la vista, justo debajo del video, para dibujar sin ir a ningun panel lateral.
export default function TeleToolbar({
  tool, onTool, style, onStyle, selected, onPatchSelected, duration, onDuration, sticky, onSticky,
  autoNumber, onAutoNumber, canUndo, canRedo, onUndo, onRedo, onExit,
  onDeleteSelected, onDuplicateSelected, onClearVisible, visibleCount,
  track, onTrack, onCancelTrack, compact = false, onToggleCompact,
}) {
  const [preset, setPreset] = useState('player')
  const [favs, setFavs] = useState(loadUserStyles)
  function addFav() {
    const name = window.prompt('Nombre del estilo favorito (herramienta + color + grosor…):', '')
    if (name === null) return
    const next = [...favs, makeFavorite(name.trim() || tool, tool === 'select' ? 'arrow' : tool, cur)].slice(-10)
    setFavs(next)
    saveUserStyles(next)
  }
  function dropFav(id) {
    const next = favs.filter((x) => x.id !== id)
    setFavs(next)
    saveUserStyles(next)
  }
  function useFav(fv) {
    onTool(fv.tool)
    onStyle(fv.style)
  }
  const sel = selected
  const cur = sel ? sel.style : style
  // el cambio vale para el dibujo seleccionado Y para los siguientes
  const apply = (patch) => { onStyle(patch); if (sel) onPatchSelected({ style: { ...sel.style, ...patch } }) }
  const kind = sel?.type || tool
  const withLabel = ['marker', 'target', 'offside'].includes(kind) || (!sel && ['marker', 'target', 'offside'].includes(tool))
  const withFill = ['circle', 'ellipse', 'rect', 'polygon', 'cone'].includes(kind)
  const fillValue = !cur.fill ? 'none' : cur.fillMode || 'solid'
  const setFill = (v) => apply(v === 'none' ? { fill: false } : { fill: true, fillMode: v })
  const lineLike = ['arrow', 'line', 'free', 'dribble', 'block', 'chain', 'offside'].includes(kind)
  const trackable = sel && TRACKABLE_TYPES.has(sel.type)

  return (
    <div className="lm-teletb" role="toolbar" aria-label="Herramientas de dibujo">
      <div className="lm-teletb-row">
        <div className="lm-teletb-tools">
          {TOOL_GROUPS.map((g) => (
            <div key={g.id} className="lm-teletb-group">
              {g.tools.map((t) => {
                const Icon = t.icon
                return (
                  <button
                    key={t.id}
                    className={`lm-teletb-tool ${tool === t.id ? 'on' : ''}`}
                    onClick={() => onTool(t.id)}
                    title={`${t.label} · tecla ${t.key.toUpperCase()}`}
                  >
                    <Icon size={17} />
                  </button>
                )
              })}
            </div>
          ))}
        </div>
        <div className="lm-teletb-right">
          <button className="lm-icon-btn" disabled={!canUndo} onClick={onUndo} title="Deshacer (Ctrl+Z)"><Undo2 size={16} /></button>
          <button className="lm-icon-btn" disabled={!canRedo} onClick={onRedo} title="Rehacer (Ctrl+Mayús+Z)"><Redo2 size={16} /></button>
          <button className="lm-icon-btn" onClick={onToggleCompact} title={compact ? 'Mostrar color, grosor, tiempo y favoritos' : 'Plegar la barra (deja solo las herramientas: más sitio para el vídeo)'}>
            {compact ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
          </button>
          <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={onExit} title="Salir del modo dibujo (Esc)"><X size={13} /> Salir</button>
        </div>
      </div>

      {!compact && (
      <div className="lm-teletb-row lm-teletb-row2">
        <div className="lm-teletb-swatches" title="Color (teclas 1-8)">
          {PALETTE.map((c, i) => (
            <button
              key={c}
              className={`lm-teletb-swatch ${cur.color === c ? 'on' : ''}`}
              style={{ background: c }}
              onClick={() => apply({ color: c })}
              title={`Color ${i + 1}`}
            />
          ))}
          <input type="color" className="lm-teletb-swatch lm-teletb-swatch-pick" value={cur.color} onChange={(e) => apply({ color: e.target.value })} title="Otro color" />
        </div>

        <div className="lm-teletb-seg" title="Grosor">
          {WIDTHS.map((w) => (
            <button key={w.w} className={Math.abs(cur.width - w.w) < 1.5 ? 'on' : ''} onClick={() => apply({ width: w.w })}>
              <i style={{ height: Math.max(2, w.w * 0.8) }} />
            </button>
          ))}
        </div>

        <label className="lm-teletb-check" title="Línea discontinua"><input type="checkbox" checked={!!cur.dashed} onChange={(e) => apply({ dashed: e.target.checked })} /> Discontinua</label>
        {withFill && (
          <label className="lm-teletb-label" title="Cómo se rellena la figura">
            Relleno
            <select className="lm-select" value={fillValue} onChange={(e) => setFill(e.target.value)}>
              <option value="none">Sin relleno</option>
              <option value="auto">Automático</option>
              <option value="hatch">Rayado</option>
              <option value="gradient">Degradado</option>
              <option value="solid">Liso</option>
            </select>
          </label>
        )}
        {kind === 'arrow' && (
          <label className="lm-teletb-label" title="Aspecto de la flecha">
            Flecha
            <select className="lm-select" value={cur.arrowStyle || 'line'} onChange={(e) => apply({ arrowStyle: e.target.value })}>
              <option value="ribbon">Cinta con sombra</option>
              <option value="line">Línea fina</option>
            </select>
          </label>
        )}
        {kind === 'target' && (
          <label className="lm-teletb-check" title="Columna de luz sobre el aro, para destacar al jugador"><input type="checkbox" checked={!!cur.beam} onChange={(e) => apply({ beam: e.target.checked })} /> Haz de luz</label>
        )}
        {(withFill || lineLike || kind === 'target' || kind === 'marker') && (
          <label className="lm-teletb-check" title="Contorno oscuro bajo el trazo: se lee mejor sobre cualquier fondo"><input type="checkbox" checked={cur.outline !== false} onChange={(e) => apply({ outline: e.target.checked })} /> Contorno</label>
        )}

        {withLabel && (
          <label className="lm-teletb-label" title={kind === 'marker' ? 'Dorsal que lleva el círculo' : 'Texto que sale sobre la figura'}>
            {kind === 'marker' ? 'Dorsal' : 'Etiqueta'}
            <input className="lm-input lm-input-num" value={cur.label || ''} maxLength={kind === 'marker' ? 3 : 24} onChange={(e) => apply({ label: e.target.value })} />
          </label>
        )}
        {kind === 'marker' && !sel && (
          <label className="lm-teletb-check" title="Tras colocar un dorsal numérico, el siguiente será +1"><input type="checkbox" checked={autoNumber} onChange={(e) => onAutoNumber(e.target.checked)} /> Dorsal +1</label>
        )}

        {!sel && (
          <div className="lm-teletb-dur" title="Cuánto tiempo se ve el dibujo al reproducir el vídeo">
            <span>Visible</span>
            {DURATIONS.map((d) => (
              <button key={d.label} className={duration === d.s ? 'on' : ''} onClick={() => onDuration(d.s)}>{d.label}</button>
            ))}
          </div>
        )}
        <label className="lm-teletb-check" title="Tras dibujar, la herramienta se mantiene (si no, vuelve a Seleccionar)"><input type="checkbox" checked={sticky} onChange={(e) => onSticky(e.target.checked)} /> Mantener herramienta</label>
      </div>

      )}

      {!compact && (
      <div className="lm-teletb-row lm-teletb-favs" title="Estilos favoritos: un clic elige la herramienta y sus propiedades">
        <span className="lm-teletb-favs-title"><Star size={12} /> Favoritos</span>
        {[...BUILTIN_STYLES, ...favs].map((fv) => (
          <span key={fv.id} className="lm-teletb-fav">
            <button onClick={() => useFav(fv)} title={`${fv.name}: ${fv.tool}`}>
              <i style={{ background: fv.style.color || '#888' }} />{fv.name}
            </button>
            {!fv.builtin && <button className="lm-teletb-fav-x" onClick={() => dropFav(fv.id)} title="Quitar este favorito"><X size={10} /></button>}
          </span>
        ))}
        <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={addFav} title="Guarda la herramienta y el estilo actuales como favorito"><Star size={12} /> Guardar actual</button>
        <span className="lm-teletb-favs-end">
          {visibleCount > 0 && !sel && (
            <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={onClearVisible} title="Borra los dibujos que se ven en este instante"><Eraser size={13} /> Borrar los {visibleCount} de este instante</button>
          )}
          <span className="lm-teletb-help" title={HELP}><HelpCircle size={15} /></span>
        </span>
      </div>

      )}

      {(sel || track.message) && (
      <div className="lm-teletb-row lm-teletb-row3">
        {sel ? (
          <>
            <span className="lm-teletb-sel">Seleccionado: <strong>{TYPE_NAMES[sel.type] || sel.type}</strong></span>
            <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={onDuplicateSelected} title="Duplicar (Ctrl+D)"><Copy size={13} /> Duplicar</button>
            <button className="lm-btn lm-btn-sm lm-btn-ghost lm-btn-danger" onClick={onDeleteSelected} title="Borrar (Supr)"><Trash2 size={13} /> Borrar</button>
            {trackable && (
              <span className="lm-teletb-track">
                <Crosshair size={13} />
                <select className="lm-select" value={preset} onChange={(e) => setPreset(e.target.value)} disabled={track.running} title="Qué se va a seguir">
                  {Object.entries(TRACK_PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
                {track.running ? (
                  <>
                    <span className="lm-teletb-prog"><i style={{ width: `${Math.round(track.fraction * 100)}%` }} /></span>
                    <button className="lm-btn lm-btn-sm" onClick={onCancelTrack}>Parar</button>
                  </>
                ) : (
                  <button className="lm-btn lm-btn-sm lm-btn-primary" onClick={() => onTrack(preset)} title="Sigue el objeto desde el instante actual hasta donde termina el dibujo; la figura lo acompaña. Es un seguimiento básico: corrige a mano si se pierde.">
                    Seguir desde aquí
                  </button>
                )}
              </span>
            )}
          </>
        ) : null}
        {track.message && <span className={`lm-teletb-msg ${track.warn ? 'warn' : ''}`}>{track.message}</span>}
      </div>
      )}
    </div>
  )
}

const HELP = [
  'Haz clic o arrastra sobre el vídeo para dibujar.',
  'Atajos: letra de la herramienta (al pasar el ratón por cada icono) · 1-8 color · Supr borra · Ctrl+Z deshace · Esc suelta la herramienta y, otra vez, sale.',
  'Doble clic: cierra un polígono o una línea de bloque; sobre un texto, lo edita.',
].join(' ')

const TYPE_NAMES = {
  free: 'Trazo', line: 'Línea', arrow: 'Flecha', dribble: 'Conducción', block: 'Bloqueo', chain: 'Línea de bloque', offside: 'Fuera de juego', target: 'Aro de jugador', marker: 'Dorsal',
  circle: 'Círculo', cross: 'Cruz', rect: 'Zona', polygon: 'Zona', ellipse: 'Elipse', cone: 'Cono de visión', spotlight: 'Foco',
  magnifier: 'Lupa', text: 'Texto', timer: 'Cronómetro',
}
