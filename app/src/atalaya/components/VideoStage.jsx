import { useCallback, useEffect, useRef, useState } from 'react'
import { Pause, PenLine, Play, Rewind, FastForward, ChevronLeft, ChevronRight, CornerDownLeft, FileVideo, Maximize, Minimize, PanelRightClose, PanelRightOpen, Expand, Shrink, ZoomIn, ZoomOut } from 'lucide-react'
import { fmtTime, fmtTimeInput, parseTimeInput } from '../model.js'
import { NO_ZOOM, isZoomed, panBy, zoomAt } from '../viewZoom.js'

const RATES = [0.25, 0.5, 1, 1.5, 2]

export default function VideoStage({
  videoRef,
  videoUrl,
  videoMissing,
  videoName,
  videoError,
  onPickVideo,
  onVideoError,
  playing,
  currentTime,
  duration,
  rate,
  onTogglePlay,
  onSeekBy,
  jump = 5,
  jumpOptions = [5],
  onSetJump = () => {},
  onSeekTo,
  onSetRate,
  onLoadedMetadata,
  onTimeUpdate,
  onTogglePlayState,
  teleEditing,
  onToggleTele,
  overlay,
  toolbar,
  stageRef,
  fullscreen = false,
  onToggleFullscreen,
  focus = false,
  onToggleFocus,
  rightOpen = true,
  onToggleRight,
  preset = 'etiquetar',
  onPreset,
  panMode = false, // herramienta Mano activa: arrastrar desplaza la vista
  viewApiRef,
}) {
  const [goToText, setGoToText] = useState('')

  // ---- Zoom y desplazamiento de la vista (solo visual: los dibujos siguen en coordenadas del fotograma) ----
  const frameRef = useRef(null)
  const layerRef = useRef(null)
  const [view, setView] = useState(NO_ZOOM)
  const viewRef = useRef(NO_ZOOM)
  const panRef = useRef(null)
  const size = () => ({ W: frameRef.current?.clientWidth || 1, H: frameRef.current?.clientHeight || 1 })
  const applyView = useCallback((next) => {
    viewRef.current = next
    setView(next)
    const layer = layerRef.current
    if (layer) {
      const prevZ = Number(layer.dataset.zoom || 1)
      layer.dataset.zoom = String(next.z)
      // el lienzo de dibujo se repinta con mas resolucion cuando cambia el zoom
      if (prevZ !== next.z) window.dispatchEvent(new Event('lm-zoom'))
    }
  }, [])
  const zoomBy = useCallback((factor, px, py) => {
    const { W, H } = size()
    applyView(zoomAt(viewRef.current, factor, px ?? W / 2, py ?? H / 2, W, H))
  }, [applyView])
  const resetView = useCallback(() => applyView(NO_ZOOM), [applyView])
  const panView = useCallback((dx, dy) => {
    const { W, H } = size()
    applyView(panBy(viewRef.current, dx, dy, W, H))
  }, [applyView])
  useEffect(() => {
    if (viewApiRef) viewApiRef.current = { pan: panView, zoomBy, reset: resetView, get: () => viewRef.current }
  }, [viewApiRef, panView, zoomBy, resetView])

  // rueda: zoom hacia el cursor (al dibujar, o con Ctrl en cualquier momento; si no, la pagina se desplaza normal)
  const wheelState = useRef({})
  wheelState.current = { teleEditing }
  useEffect(() => {
    const el = frameRef.current
    if (!el) return undefined
    function onWheel(e) {
      if (!wheelState.current.teleEditing && !e.ctrlKey) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomBy])

  // arrastrar para desplazar: boton central, herramienta Mano, o (sin dibujar) arrastrar con zoom activo
  function onFramePointerDown(e) {
    const wants = e.button === 1 || (panMode && e.button === 0) || (!teleEditing && e.button === 0 && isZoomed(viewRef.current))
    if (!wants) return
    e.preventDefault()
    panRef.current = { x: e.clientX, y: e.clientY }
    frameRef.current.setPointerCapture?.(e.pointerId)
    frameRef.current.classList.add('lm-panning')
  }
  function onFramePointerMove(e) {
    const p = panRef.current
    if (!p) return
    panView(e.clientX - p.x, e.clientY - p.y)
    panRef.current = { x: e.clientX, y: e.clientY }
  }
  function onFramePointerUp(e) {
    if (!panRef.current) return
    panRef.current = null
    frameRef.current.releasePointerCapture?.(e.pointerId)
    frameRef.current.classList.remove('lm-panning')
  }

  function handleGoTo() {
    const t = parseTimeInput(goToText)
    if (t != null) onSeekTo(t)
    setGoToText('')
  }

  return (
    <div className={`lm-video-stage ${fullscreen ? 'lm-video-stage-fs' : ''}`} ref={stageRef}>
      <div
        className={`lm-video-frame ${panMode ? 'lm-video-frame-pan' : ''}`}
        ref={frameRef}
        onPointerDown={onFramePointerDown}
        onPointerMove={onFramePointerMove}
        onPointerUp={onFramePointerUp}
        onAuxClick={(e) => e.preventDefault()}
      >
        <div className="lm-zoomlayer" ref={layerRef} data-zoom="1" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
          <video
            ref={videoRef}
            src={videoUrl || undefined}
            onLoadedMetadata={onLoadedMetadata}
            onTimeUpdate={onTimeUpdate}
            onError={onVideoError}
            onPlay={() => onTogglePlayState(true)}
            onPause={() => onTogglePlayState(false)}
          />
          {overlay}
        </div>
        {isZoomed(view) && (
          <button className="lm-zoom-badge" onClick={resetView} title="Volver al 100 % (la vista; los dibujos no cambian)">
            ×{view.z.toFixed(1)} · restablecer
          </button>
        )}
        {(videoMissing || videoError) && (
          <div className="lm-video-notice">
            <FileVideo size={28} />
            {videoMissing ? (
              <p>
                El vídeo de este análisis no está disponible en el navegador
                {videoName ? <> (<strong>{videoName}</strong>)</> : null}. Vuelve a seleccionarlo:
                las jugadas y los dibujos se conservan.
              </p>
            ) : (
              <p>{videoError}</p>
            )}
            <label className="lm-btn lm-btn-primary">
              Elegir vídeo
              <input type="file" accept="video/*" hidden onChange={(e) => onPickVideo(e.target.files?.[0])} />
            </label>
          </div>
        )}
      </div>

      {toolbar}

      <div className="lm-video-controls">
        <button className="lm-icon-btn" onClick={() => onSeekBy(-10)} title="-10s"><Rewind size={16} /></button>
        <button className="lm-icon-btn" onClick={() => onSeekBy(-5)} title="-5s">-5</button>
        <button className="lm-icon-btn" onClick={() => onSeekBy(-1)} title="-1s"><ChevronLeft size={16} /></button>
        <button className="lm-icon-btn lm-icon-btn-lg" onClick={onTogglePlay} title="Reproducir / pausa (espacio)">
          {playing ? <Pause size={22} /> : <Play size={22} />}
        </button>
        <button className="lm-icon-btn" onClick={() => onSeekBy(1)} title="+1s"><ChevronRight size={16} /></button>
        <button className="lm-icon-btn" onClick={() => onSeekBy(5)} title="+5s">+5</button>
        <button className="lm-icon-btn" onClick={() => onSeekBy(10)} title="+10s"><FastForward size={16} /></button>

        <span className="lm-video-time">
          {fmtTime(currentTime)} / {fmtTime(duration)}
        </span>

        <div className="lm-goto">
          <input
            className="lm-input lm-input-time"
            placeholder={fmtTimeInput(currentTime)}
            value={goToText}
            onChange={(e) => setGoToText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleGoTo()}
          />
          <button className="lm-icon-btn" onClick={handleGoTo} title="Ir a ese tiempo"><CornerDownLeft size={14} /></button>
        </div>

        <select className="lm-select" value={rate} title="Velocidad de reproducción" onChange={(e) => { onSetRate(Number(e.target.value)); e.target.blur() }}>
          {RATES.map((r) => (
            <option key={r} value={r}>{r}x</option>
          ))}
        </select>

        <label className="lm-jump" title="Mayús + ← salta hacia atrás y Mayús + → hacia adelante estos segundos. La flecha sola avanza un fotograma.">
          <kbd>⇧ ← →</kbd>
          <select className="lm-select" value={jump} onChange={(e) => { onSetJump(Number(e.target.value)); e.target.blur() }}>
            {jumpOptions.map((s) => (
              <option key={s} value={s}>{s} s</option>
            ))}
          </select>
        </label>

        <button
          className={`lm-btn lm-btn-ghost ${teleEditing ? 'lm-btn-active' : ''}`}
          onClick={onToggleTele}
          title="Dibujar sobre el vídeo (telestración)"
        >
          <PenLine size={16} /> Telestración
        </button>

        <span className="lm-view-btns">
          <span className="lm-seg" role="group" aria-label="Distribución de la pantalla">
            <button className={preset === 'etiquetar' ? 'on' : ''} onClick={() => onPreset?.('etiquetar')} title="Botonera debajo del vídeo (el vídeo comparte la altura con ella)">Abajo</button>
            <button className={preset === 'analizar' ? 'on' : ''} onClick={() => onPreset?.('analizar')} title="Botonera en el panel derecho (pestaña Botonera): el vídeo ocupa todo el alto">Lateral</button>
            <button className={preset === 'cine' ? 'on' : ''} onClick={() => onPreset?.('cine')} title="Solo el vídeo: oculta botonera y panel derecho">Cine</button>
          </span>
          <button className="lm-icon-btn" onClick={() => zoomBy(1 / 1.4)} disabled={!isZoomed(view)} title="Alejar la vista"><ZoomOut size={16} /></button>
          <button className="lm-icon-btn" onClick={() => zoomBy(1.4)} title="Acercar la vista (también: rueda al dibujar, o Ctrl + rueda)"><ZoomIn size={16} /></button>
          <button className="lm-icon-btn" onClick={onToggleRight} title={rightOpen ? 'Ocultar el panel derecho (Ctrl+B)' : 'Mostrar el panel derecho (Ctrl+B)'}>
            {rightOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
          </button>
          <button className={`lm-icon-btn ${focus ? 'lm-icon-btn-on' : ''}`} onClick={onToggleFocus} title={focus ? 'Volver a la distribución normal' : 'Vídeo grande: oculta panel derecho y etiquetas'}>
            {focus ? <Shrink size={16} /> : <Expand size={16} />}
          </button>
          <button className="lm-icon-btn" onClick={onToggleFullscreen} title={fullscreen ? 'Salir de pantalla completa (Esc)' : 'Pantalla completa (con controles y telestración)'}>
            {fullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
          </button>
        </span>
      </div>
    </div>
  )
}
