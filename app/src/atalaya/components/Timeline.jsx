import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Layers, Maximize2, Minus, Pencil, Plus, Rows3, SkipBack, SkipForward, Target } from 'lucide-react'
import { textColorFor } from '../model.js'
import { hasTactics, tacticsOf } from '../tactics.js'
import {
  adjacentEvent, buildLanes, clampZoom, eventFacts, fmtClock, resizeRange, tickPlan, ticksBetween, zoomScroll,
} from '../timelineModel.js'
import PlayerAvatar from './PlayerAvatar.jsx'
import { TacticsView } from './TacticsBoard.jsx'

const LABEL_W = 132 // columna de nombres de categoria
const RULER_H = 30
const ROW_H = 26
const LANE_PAD = 5
const LS_GROUP = 'atalaya.timeline.group'

const readGroup = () => { try { return localStorage.getItem(LS_GROUP) !== '0' } catch { return true } }

// Linea de tiempo del analisis: regla con minutos y segundos, un carril por categoria (o una pista unica),
// jugadas simultaneas en filas distintas, zoom, seleccion, navegacion entre cortes y ajuste del tramo
// arrastrando sus bordes. Siempre sincronizada con el reproductor (currentTime / onSeek).
export default function Timeline({
  duration, currentTime, events, panels = [], players = [], teams, selectedId = null, onSelect, onSeek, onEdit, onAdjust,
  open = true, onToggle,
}) {
  const [zoom, setZoom] = useState(1)
  const [group, setGroup] = useState(readGroup)
  const [hover, setHover] = useState(null) // { id, x, y }
  const [preview, setPreview] = useState(null) // { id, edge, t } mientras se arrastra un borde
  const scrollRef = useRef(null)
  const rootRef = useRef(null)
  const scrub = useRef(false)
  const [viewW, setViewW] = useState(800)

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return undefined
    const measure = () => setViewW(Math.max(200, el.clientWidth))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [open])

  const dur = Math.max(duration || 0, 1)
  const contentW = Math.round(viewW * zoom)
  const pps = contentW / dur // pixeles por segundo
  const x = (t) => t * pps

  const lanes = useMemo(() => buildLanes(events, panels, { group, duration }), [events, panels, group, duration])
  const selected = events.find((e) => e.id === selectedId) || null
  const ctx = useMemo(() => ({ panels, players, teams, duration }), [panels, players, teams, duration])
  const facts = useMemo(() => (selected ? eventFacts(selected, ctx) : null), [selected, ctx])
  const plan = tickPlan(pps)
  const visibleFrom = (scrollRef.current?.scrollLeft || 0) / pps
  const ticks = useMemo(() => ticksBetween(Math.max(0, visibleFrom - plan.major), Math.min(dur, (visibleFrom + viewW / pps) + plan.major), plan), [visibleFrom, plan.major, plan.minor, viewW, pps, dur]) // eslint-disable-line react-hooks/exhaustive-deps

  // el tramo que se esta arrastrando se ve ya con su nuevo tamaño
  const rangeOf = useCallback((it) => {
    if (preview && preview.id === it.ev.id) {
      const patch = resizeRange(it.ev, preview.edge, preview.t, duration)
      if (patch) {
        const ev = { ...it.ev, ...patch }
        return { start: Math.max(0, ev.time - ev.preRoll), end: Math.max(ev.time + ev.postRoll, ev.time - ev.preRoll + 0.2) }
      }
    }
    return { start: it.start, end: it.end }
  }, [preview, duration])

  // ---- zoom y desplazamiento ----
  const setZoomAt = useCallback((next, anchorPx) => {
    const el = scrollRef.current
    const z = clampZoom(next)
    if (!el) { setZoom(z); return }
    const anchor = anchorPx ?? el.clientWidth / 2
    const newW = Math.round(viewW * z)
    const left = zoomScroll({ scrollLeft: el.scrollLeft, anchorPx: anchor, oldWidth: contentW, newWidth: newW })
    setZoom(z)
    requestAnimationFrame(() => { if (scrollRef.current) scrollRef.current.scrollLeft = left })
  }, [viewW, contentW])

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return undefined
    const onWheel = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      setZoomAt(zoom * (e.deltaY < 0 ? 1.25 : 0.8), e.clientX - rect.left)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoom, setZoomAt, open])

  // con zoom, el reproductor sigue visible: si la cabeza de lectura sale de la vista, se recoloca
  useEffect(() => {
    const el = scrollRef.current
    if (!el || zoom <= 1 || scrub.current) return
    const px = x(currentTime)
    if (px < el.scrollLeft + 24 || px > el.scrollLeft + el.clientWidth - 24) el.scrollLeft = Math.max(0, px - el.clientWidth * 0.35)
  }, [currentTime]) // eslint-disable-line react-hooks/exhaustive-deps

  function fitSelection() {
    if (!selected) return
    const r = eventFacts(selected, ctx)
    const span = Math.max(4, r.end - r.start) * 1.8
    const z = clampZoom(dur / span)
    const newW = Math.round(viewW * z)
    setZoom(z)
    requestAnimationFrame(() => { if (scrollRef.current) scrollRef.current.scrollLeft = Math.max(0, ((r.start + r.end) / 2) * (newW / dur) - viewW / 2) })
  }

  // ---- reproductor: buscar, seleccionar, navegar ----
  const timeAt = (clientX) => {
    const rect = scrollRef.current.getBoundingClientRect()
    const px = clientX - rect.left + scrollRef.current.scrollLeft
    return Math.min(dur, Math.max(0, px / pps))
  }
  function startScrub(e) {
    if (!duration || e.button > 0) return
    scrub.current = true
    e.currentTarget.setPointerCapture?.(e.pointerId)
    onSeek(timeAt(e.clientX))
  }
  const moveScrub = (e) => { if (scrub.current) onSeek(timeAt(e.clientX)) }
  const endScrub = () => { scrub.current = false }

  function pick(ev) {
    onSelect?.(ev.id)
    const r = eventFacts(ev, ctx)
    onSeek(r.start)
  }
  function go(dir) {
    const next = adjacentEvent(events, currentTime, dir, duration)
    if (next) pick(next)
  }

  // ---- arrastrar bordes del tramo seleccionado ----
  function startResize(e, ev, edge) {
    e.stopPropagation()
    e.preventDefault()
    const move = (m) => setPreview({ id: ev.id, edge, t: timeAt(m.clientX) })
    const up = (m) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      const patch = resizeRange(ev, edge, timeAt(m.clientX), duration)
      setPreview(null)
      if (patch && Object.entries(patch).some(([k, v]) => Math.abs(v - ev[k]) >= 0.1)) onAdjust?.(ev.id, patch)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    setPreview({ id: ev.id, edge, t: timeAt(e.clientX) })
  }

  function onKeyDown(e) {
    if (e.target.closest('input, select, textarea')) return
    const stop = () => { e.preventDefault(); e.stopPropagation() }
    if (e.key === 'ArrowRight' && !e.shiftKey) { stop(); go(1) }
    else if (e.key === 'ArrowLeft' && !e.shiftKey) { stop(); go(-1) }
    else if (e.key === '+' || e.key === '=') { stop(); setZoomAt(zoom * 1.4) }
    else if (e.key === '-') { stop(); setZoomAt(zoom / 1.4) }
    else if (e.key === '0') { stop(); setZoomAt(1) }
    else if (e.key === 'Escape' && selectedId) { stop(); onSelect?.(null) }
    else if (e.key === 'Enter' && selected && e.target === rootRef.current) { stop(); onEdit?.(selected) }
  }

  const toggleGroup = () => {
    const v = !group
    setGroup(v)
    try { localStorage.setItem(LS_GROUP, v ? '1' : '0') } catch { /* no se recuerda */ }
  }

  if (!open) {
    return (
      <div className="tl tl-min">
        <button className="lm-tags-toggle" onClick={onToggle} title="Mostrar la línea de tiempo">
          <ChevronRight size={14} /> Línea de tiempo · {events.length} jugada{events.length === 1 ? '' : 's'}
        </button>
      </div>
    )
  }

  const laneTop = []
  let acc = 0
  for (const lane of lanes) { laneTop.push(acc); acc += lane.rows * ROW_H + LANE_PAD * 2 }
  const lanesH = Math.max(acc, 40)
  const playheadX = x(currentTime)
  const hoverEv = hover && events.find((e) => e.id === hover.id)
  const hoverFacts = hoverEv ? eventFacts(hoverEv, ctx) : null

  return (
    <div className="tl" ref={rootRef} tabIndex={0} onKeyDown={onKeyDown} aria-label="Línea de tiempo del análisis">
      <div className="tl-head">
        <div className="tl-title">
          <button className="tl-fold" onClick={onToggle} title="Minimizar la línea de tiempo" aria-label="Minimizar la línea de tiempo"><ChevronDown size={14} /></button>
          <strong>Línea de tiempo</strong>
          <span className="tl-count">{events.length} jugada{events.length === 1 ? '' : 's'}</span>
        </div>
        <div className="tl-clock" aria-live="off"><b>{fmtClock(currentTime, true)}</b><span> / {fmtClock(duration || 0)}</span></div>
        <div className="tl-tools">
          <div className="tl-seg" role="group" aria-label="Navegar entre cortes">
            <button onClick={() => go(-1)} disabled={!adjacentEvent(events, currentTime, -1, duration)} title="Corte anterior (←)" aria-label="Corte anterior"><SkipBack size={14} /></button>
            <button onClick={() => go(1)} disabled={!adjacentEvent(events, currentTime, 1, duration)} title="Corte siguiente (→)" aria-label="Corte siguiente"><SkipForward size={14} /></button>
          </div>
          <button className={`tl-pill ${group ? 'on' : ''}`} onClick={toggleGroup} aria-pressed={group} title={group ? 'Un carril por categoría. Pulsa para verlas todas en una sola pista' : 'Una sola pista. Pulsa para separar por categoría'}>
            {group ? <Rows3 size={13} /> : <Layers size={13} />} {group ? 'Por categoría' : 'Una pista'}
          </button>
          <div className="tl-zoom" role="group" aria-label="Zoom">
            <button onClick={() => setZoomAt(zoom / 1.4)} disabled={zoom <= 1} title="Alejar (−)" aria-label="Alejar"><Minus size={13} /></button>
            <input type="range" min={0} max={100} value={Math.round((Math.log(zoom) / Math.log(60)) * 100)} onChange={(e) => setZoomAt(Math.exp((Number(e.target.value) / 100) * Math.log(60)))} aria-label="Nivel de zoom" title="Zoom (Ctrl + rueda sobre la línea)" />
            <button onClick={() => setZoomAt(zoom * 1.4)} disabled={zoom >= 60} title="Acercar (+)" aria-label="Acercar"><Plus size={13} /></button>
            <button onClick={() => setZoomAt(1)} disabled={zoom === 1} title="Ver todo el partido (0)" aria-label="Ver todo"><Maximize2 size={13} /></button>
            <button onClick={fitSelection} disabled={!selected} title="Acercar al corte seleccionado" aria-label="Acercar al corte seleccionado"><Target size={13} /></button>
          </div>
        </div>
      </div>

      <div className="tl-body">
        <div className="tl-labels" style={{ width: LABEL_W }}>
          <div className="tl-ruler-spacer" style={{ height: RULER_H }} />
          {lanes.map((lane, i) => (
            <div key={lane.key} className="tl-label" style={{ height: lane.rows * ROW_H + LANE_PAD * 2, '--lane': lane.color }} title={`${lane.label} · ${lane.items.length}`}>
              <i /><span>{lane.label}</span><em>{lane.items.length}</em>
            </div>
          ))}
          {lanes.length === 0 && <div className="tl-label tl-label-empty" style={{ height: 40 }}>Sin jugadas</div>}
        </div>

        <div className="tl-scroll" ref={scrollRef} onScroll={() => setHover(null)}>
          <div className="tl-content" style={{ width: contentW, height: RULER_H + lanesH }}>
            <div className="tl-ruler" style={{ height: RULER_H }} onPointerDown={startScrub} onPointerMove={moveScrub} onPointerUp={endScrub} onPointerCancel={endScrub}>
              {ticks.map((t) => (
                <div key={t.t} className={`tl-tick ${t.major ? 'tl-tick-major' : ''}`} style={{ left: x(t.t) }}>
                  {t.major && <span>{fmtClock(t.t)}</span>}
                </div>
              ))}
            </div>

            <div className="tl-lanes" style={{ top: RULER_H, height: lanesH }} onPointerDown={startScrub} onPointerMove={moveScrub} onPointerUp={endScrub} onPointerCancel={endScrub}>
              {lanes.map((lane, li) => (
                <div key={lane.key} className={`tl-lane ${li % 2 ? 'tl-lane-alt' : ''}`} style={{ top: laneTop[li], height: lane.rows * ROW_H + LANE_PAD * 2 }}>
                  {lane.items.map((it) => {
                    const ev = it.ev
                    const r = rangeOf(it)
                    const w = Math.max(5, x(r.end) - x(r.start))
                    const isSel = ev.id === selectedId
                    return (
                      <div
                        key={ev.id}
                        role="button" tabIndex={0}
                        className={`tl-bar ${isSel ? 'tl-bar-sel' : ''} ${ev.cloneOf ? 'tl-bar-clone' : ''}`}
                        style={{ left: x(r.start), width: w, top: LANE_PAD + it.row * ROW_H, height: ROW_H - 4, '--bar': ev.color, '--bar-text': textColorFor(ev.color) }}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => { e.stopPropagation(); pick(ev) }}
                        onDoubleClick={(e) => { e.stopPropagation(); onEdit?.(ev) }}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); e.shiftKey ? onEdit?.(ev) : pick(ev) } }}
                        onPointerEnter={(e) => setHover({ id: ev.id, x: e.clientX, y: e.clientY })}
                        onPointerMove={(e) => setHover((h) => (h && h.id === ev.id ? { ...h, x: e.clientX, y: e.clientY } : h))}
                        onPointerLeave={() => setHover(null)}
                        aria-label={`${ev.label}, ${fmtClock(ev.time)}`}
                        aria-pressed={isSel}
                      >
                        <span className="tl-bar-mark" style={{ left: Math.max(0, x(ev.time) - x(r.start)) }} />
                        {w > 54 && <span className="tl-bar-label">{ev.label}</span>}
                        {isSel && (
                          <>
                            <span className="tl-grip tl-grip-l" onPointerDown={(e) => startResize(e, ev, 'start')} title="Arrastra para cambiar el inicio del corte" />
                            <span className="tl-grip tl-grip-r" onPointerDown={(e) => startResize(e, ev, 'end')} title="Arrastra para cambiar el final del corte" />
                          </>
                        )}
                      </div>
                    )
                  })}
                </div>
              ))}
              {lanes.length === 0 && <div className="tl-empty">Las jugadas que etiquetes aparecerán aquí.</div>}
            </div>

            <div className="tl-playhead" style={{ left: playheadX }}><span /></div>
          </div>
        </div>
      </div>

      {facts && selected && (
        <div className="tl-detail" style={{ '--bar': selected.color }}>
          <div className="tl-detail-main">
            <span className="tl-detail-dot" />
            <strong>{facts.title}</strong>
            {facts.title !== facts.category && <span className="tl-chip" title="Categoría del botón">{facts.category}</span>}
            <span className="tl-detail-range" title="Inicio → fin del corte">{fmtClock(facts.start, true)} → {fmtClock(facts.end, true)} <em>{facts.duration.toFixed(1)} s</em></span>
            {facts.team && <span className="tl-chip">{facts.team}</span>}
            {facts.zone && <span className="tl-chip">{facts.zone}</span>}
            {facts.goal && <span className="tl-chip">{facts.goal}</span>}
            {facts.tactics && <span className="tl-chip tl-chip-tx">{facts.tactics}</span>}
          </div>
          {(facts.players.length > 0 || facts.codes.length > 0) && (
            <div className="tl-detail-meta">
              {facts.players.map((p) => <span key={p.id} className="tl-person"><PlayerAvatar player={p} size={20} />{p.number ? `${p.number} ` : ''}{p.name}</span>)}
              {facts.codes.map((c, i) => <span key={i} className="tl-chip tl-chip-code" style={c.color ? { '--chip': c.color } : undefined}>{c.group ? `${c.group}: ` : ''}{c.option}</span>)}
            </div>
          )}
          {facts.notes && <p className="tl-detail-notes">{facts.notes}</p>}
          <div className="tl-detail-actions">
            <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => onSeek(facts.start)}><ChevronLeft size={12} /> Ir al inicio</button>
            <button className="lm-btn lm-btn-sm" onClick={() => onEdit?.(selected)}><Pencil size={12} /> Editar corte</button>
            <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => onSelect?.(null)}>Quitar selección</button>
          </div>
        </div>
      )}

      {hover && hoverFacts && hoverEv && !preview && (
        <div className="tl-tip" style={{ left: Math.min(hover.x + 14, window.innerWidth - 300), top: hover.y + 18, '--bar': hoverEv.color }} role="tooltip">
          <div className="tl-tip-head"><i /><strong>{hoverFacts.title}</strong></div>
          {hoverFacts.title !== hoverFacts.category && <div className="tl-tip-row">Categoría: {hoverFacts.category}</div>}
          <div className="tl-tip-row">{fmtClock(hoverFacts.start, true)} → {fmtClock(hoverFacts.end, true)} · {hoverFacts.duration.toFixed(1)} s</div>
          {hoverFacts.team && <div className="tl-tip-row">Equipo: {hoverFacts.team}</div>}
          {hoverFacts.players.length > 0 && <div className="tl-tip-row">Jugadores: {hoverFacts.players.map((p) => `${p.number ? `${p.number} ` : ''}${p.name}`).join(', ')}</div>}
          {hoverFacts.codes.length > 0 && <div className="tl-tip-row">{hoverFacts.codes.map((c) => c.option).join(' · ')}</div>}
          {(hoverFacts.zone || hoverFacts.goal) && <div className="tl-tip-row">{[hoverFacts.zone, hoverFacts.goal].filter(Boolean).join(' · ')}</div>}
          {hoverEv.tactics && hasTactics(tacticsOf(hoverEv)) && (
            <div className="tl-tip-tx"><TacticsView tactics={tacticsOf(hoverEv)} compact /><span>{hoverFacts.tactics}</span></div>
          )}
          {hoverFacts.notes && <div className="tl-tip-notes">{hoverFacts.notes.length > 120 ? `${hoverFacts.notes.slice(0, 120)}…` : hoverFacts.notes}</div>}
          <div className="tl-tip-foot">Clic: seleccionar · doble clic: editar</div>
        </div>
      )}
    </div>
  )
}
