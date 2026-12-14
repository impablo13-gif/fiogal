import { useCallback, useEffect, useRef, useState } from 'react'
import {
  createAnnotation, drawAnnotations, hitTest, resolvePoints, setPointsAt,
  handleMovesAll, translatePoints, snapEnd,
} from '../annotations.js'
import { typeOfTool } from '../teleTools.js'

// Capa de telestracion sobre el video. Se dimensiona sobre el AREA REAL del
// fotograma (descontando las bandas negras de object-fit: contain), de modo
// que las coordenadas normalizadas de las anotaciones coinciden con el
// fotograma aunque se redimensione el reproductor.

// Ajustes propios de cada herramienta (se aplican encima del estilo elegido en la barra)
const TOOL_OVERRIDES = {
  arrow: { head: true, curved: false },
  dribble: { head: true },
  block: { head: false },
  carrow: { head: true, curved: true },
  line: { head: false },
  free: { head: false },
  chain: { head: false, dashed: true },
  offside: { dashed: false },
  spotlight: { opacity: 0.7 },
  magnifier: { width: 4 },
  cone: { fill: true },
  target: { fill: false },
}
const TWO_POINT = new Set(['arrow', 'dribble', 'block', 'line', 'circle', 'ellipse', 'cross', 'rect', 'spotlight', 'magnifier', 'cone', 'target', 'offside'])
const SINGLE_POINT = new Set(['marker', 'timer'])
const MULTI_POINT = { polygon: 3, chain: 2 } // herramientas de varios clics -> vertices minimos
const DEFAULT_SECOND = { // si solo se hace clic (sin arrastrar), segundo punto por defecto
  circle: { x: 0.04, y: 0 }, cross: { x: 0.03, y: 0 }, spotlight: { x: 0.09, y: 0 }, magnifier: { x: 0.07, y: 0 },
  ellipse: { x: 0.07, y: 0.04 }, rect: { x: 0.12, y: 0.08 }, arrow: { x: 0.12, y: 0 }, line: { x: 0.12, y: 0 }, dribble: { x: 0.14, y: 0 }, block: { x: 0.1, y: 0 },
  cone: { x: 0.14, y: 0 }, target: { x: 0.035, y: 0 }, offside: { x: 0.2, y: 0 },
}

export default function TelestratorOverlay({
  videoRef, annotations, editing, tool, style, defaultDuration, selectedId, eventId, playing,
  onSelect, onCreate, onGestureStart, onLiveUpdate, onPatch, onErase,
}) {
  const canvasRef = useRef(null)
  const geomRef = useRef({ w: 0, h: 0, dpr: 1 })
  const draftRef = useRef(null) // anotacion en construccion (no persistida)
  const polyRef = useRef(null) // vertices del poligono / linea de bloque en curso
  const dragRef = useRef(null)
  const latest = useRef({})
  latest.current = { annotations, editing, tool, style, defaultDuration, selectedId, eventId, onSelect, onCreate, onGestureStart, onLiveUpdate, onPatch, onErase }
  const [textBox, setTextBox] = useState(null) // { left, top, fontPx, value, id|null, p }
  const skipBlur = useRef(false) // al cerrar el cuadro con Intro / Esc, el blur posterior no debe confirmar otra vez

  const redraw = useCallback(() => {
    const canvas = canvasRef.current
    const video = videoRef.current
    if (!canvas || !video) return
    const { w, h, dpr } = geomRef.current
    if (!w || !h) return
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const { annotations: anns, selectedId: sel } = latest.current
    const list = [...anns]
    if (draftRef.current) list.push(draftRef.current)
    if (polyRef.current) list.push(polyRef.current)
    drawAnnotations(ctx, list, video.currentTime, canvas.width, canvas.height, {
      video, selectedId: draftRef.current ? null : sel, dpr,
    })
  }, [videoRef])

  // Ajusta el canvas al area real del fotograma
  const layout = useCallback(() => {
    const canvas = canvasRef.current
    const video = videoRef.current
    if (!canvas || !video) return
    const frame = video.parentElement
    const cw = frame.clientWidth
    const ch = frame.clientHeight
    const vw = video.videoWidth || cw
    const vh = video.videoHeight || ch
    const s = Math.min(cw / vw, ch / vh)
    const w = vw * s
    const h = vh * s
    // al menos 1,5x de resolucion interna (supermuestreo: bordes y degradados mas suaves en pantallas normales)
    const dpr = Math.min(3, Math.max(window.devicePixelRatio || 1, 1.5))
    const zoom = Number(frame.dataset.zoom || 1) || 1 // con zoom de vista, el lienzo se pinta a mas resolucion para que no se vea borroso
    canvas.style.left = `${(cw - w) / 2}px`
    canvas.style.top = `${(ch - h) / 2}px`
    canvas.style.width = `${w}px`
    canvas.style.height = `${h}px`
    canvas.width = Math.max(1, Math.round(w * dpr * zoom))
    canvas.height = Math.max(1, Math.round(h * dpr * zoom))
    geomRef.current = { w, h, dpr }
    redraw()
  }, [videoRef, redraw])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return undefined
    layout()
    const ro = new ResizeObserver(layout)
    ro.observe(video.parentElement)
    window.addEventListener('resize', layout)
    window.addEventListener('lm-zoom', layout)
    const events = ['loadedmetadata', 'loadeddata', 'seeked', 'timeupdate', 'pause', 'play']
    events.forEach((e) => video.addEventListener(e, e === 'loadedmetadata' ? layout : redraw))
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', layout)
      window.removeEventListener('lm-zoom', layout)
      events.forEach((e) => video.removeEventListener(e, e === 'loadedmetadata' ? layout : redraw))
    }
  }, [videoRef, layout, redraw])

  // Redibujar al cambiar anotaciones / seleccion
  useEffect(() => { redraw() }, [annotations, selectedId, editing, redraw])

  // Durante la reproduccion: un redibujado por fotograma
  useEffect(() => {
    if (!playing) return undefined
    const video = videoRef.current
    let raf = 0
    let vfc = 0
    const loop = () => {
      redraw()
      if (video.requestVideoFrameCallback) vfc = video.requestVideoFrameCallback(loop)
      else raf = requestAnimationFrame(loop)
    }
    loop()
    return () => {
      cancelAnimationFrame(raf)
      if (vfc && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(vfc)
    }
  }, [playing, videoRef, redraw])

  // Cambiar de herramienta descarta lo que estuviera a medias
  useEffect(() => { draftRef.current = null; polyRef.current = null; setTextBox(null); redraw() }, [tool, editing, redraw])

  useEffect(() => {
    if (!editing) return undefined
    function onKey(e) {
      if (!polyRef.current) return
      if (e.key === 'Escape') { polyRef.current = null; redraw(); e.stopPropagation() }
      if (e.key === 'Enter') { finishPolygon(); e.stopPropagation() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])

  const norm = (e) => {
    const rect = canvasRef.current.getBoundingClientRect()
    return {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    }
  }
  const px = (p) => ({ x: p.x * canvasRef.current.width, y: p.y * canvasRef.current.height })

  function buildStyle(toolId) {
    const { style: st } = latest.current
    return { ...st, ...(TOOL_OVERRIDES[toolId] || {}) }
  }

  // `toolId` = herramienta (la flecha curva es una flecha con estilo curvo)
  function newAnnotation(toolId, points, text = '') {
    const video = videoRef.current
    const { defaultDuration: dur, eventId: ev } = latest.current
    const now = video.currentTime
    const total = video.duration || now + 3600
    const end = Number.isFinite(dur) ? Math.min(total, now + dur) : total
    return createAnnotation({
      type: typeOfTool(toolId), points, style: buildStyle(toolId), t0: now, t1: Math.max(end, now + 0.5), eventId: ev || null,
      text,
    })
  }

  // El ultimo punto del borrador sigue al cursor: se descarta al cerrar.
  function finishPolygon() {
    const poly = polyRef.current
    polyRef.current = null
    if (poly) {
      const pts = poly.points.slice(0, -1).filter((q, i, arr) => i === 0 || Math.hypot(q.x - arr[i - 1].x, q.y - arr[i - 1].y) > 0.002)
      const min = MULTI_POINT[poly.type] || 3
      if (pts.length >= min) latest.current.onCreate({ ...poly, points: pts })
    }
    redraw()
  }

  function openTextBox(p, id = null, value = '') {
    const canvas = canvasRef.current
    const { w } = geomRef.current
    const fontPx = Math.max(14, latest.current.style.fontSize * (w / 1000))
    setTextBox({
      left: canvas.offsetLeft + p.x * canvas.offsetWidth,
      top: canvas.offsetTop + p.y * canvas.offsetHeight,
      fontPx, value, id, p,
    })
  }

  function commitText(value) {
    const box = textBox
    setTextBox(null)
    if (!box) return
    const text = value.trim()
    if (box.id) {
      if (text) latest.current.onPatch(box.id, { text })
    } else if (text) {
      latest.current.onCreate(newAnnotation('text', [box.p], text))
    }
  }

  function handlePointerDown(e) {
    const { editing: ed, tool: tl } = latest.current
    if (!ed) return
    if (textBox) return // el cuadro de texto abierto se cierra solo al perder el foco
    if (e.button === 1 || tl === 'pan') return // desplazar la vista: lo hace el contenedor del video
    const video = videoRef.current
    if (!video.paused) video.pause()
    const p = norm(e)
    try { canvasRef.current.setPointerCapture(e.pointerId) } catch { /* puntero sintetico o ya liberado */ }
    const { w } = geomRef.current

    if (tl === 'select') {
      const t = video.currentTime
      const hit = hitTest(latest.current.annotations, t, px(p), canvasRef.current.width, canvasRef.current.height, {
        selectedId: latest.current.selectedId, dpr: geomRef.current.dpr,
      })
      latest.current.onSelect(hit ? hit.id : null)
      if (hit) {
        const ann = latest.current.annotations.find((a) => a.id === hit.id)
        dragRef.current = { id: hit.id, handle: hit.handle, start: p, orig: resolvePoints(ann, t), type: ann.type, t, started: false }
      }
      return
    }

    if (tl === 'erase') {
      const hit = hitTest(latest.current.annotations, video.currentTime, px(p), canvasRef.current.width, canvasRef.current.height, { selectedId: null, dpr: geomRef.current.dpr })
      if (hit) latest.current.onErase(hit.id)
      return
    }

    if (MULTI_POINT[typeOfTool(tl)]) {
      const type = typeOfTool(tl)
      const vertex = { x: p.x, y: p.y }
      if (!polyRef.current) {
        polyRef.current = newAnnotation(tl, [vertex, vertex])
      } else {
        const pts = polyRef.current.points
        // polígono: clic cerca del primer vertice cierra
        const first = px(pts[0])
        const cur = px(p)
        if (type === 'polygon' && pts.length >= 4 && Math.hypot(first.x - cur.x, first.y - cur.y) < 12 * geomRef.current.dpr) {
          finishPolygon()
          return
        }
        polyRef.current = { ...polyRef.current, points: [...pts.slice(0, -1), vertex, vertex] }
      }
      redraw()
      return
    }

    if (tl === 'text') {
      // el cuadro se abre al SOLTAR el raton: si se montara ahora, el foco por defecto del clic se lo llevaria
      dragRef.current = { text: true, p }
      return
    }

    if (SINGLE_POINT.has(tl)) {
      latest.current.onCreate(newAnnotation(tl, [p]))
      return
    }

    if (tl === 'free') {
      draftRef.current = newAnnotation('free', [p, p])
    } else if (TWO_POINT.has(typeOfTool(tl)) || tl === 'carrow') {
      draftRef.current = newAnnotation(tl, [p, p])
    }
    dragRef.current = { draft: true, start: p, moved: false, w }
    redraw()
  }

  function handlePointerMove(e) {
    const { editing: ed, tool: tl } = latest.current
    if (!ed) return
    const p = norm(e)
    const drag = dragRef.current

    if (MULTI_POINT[typeOfTool(tl)] && polyRef.current) {
      const pts = polyRef.current.points
      polyRef.current = { ...polyRef.current, points: [...pts.slice(0, -1), p] }
      redraw()
      return
    }
    if (!drag) return

    if (drag.draft && draftRef.current) {
      drag.moved = true
      const d = draftRef.current
      if (d.type === 'free') {
        const last = d.points[d.points.length - 1]
        if (Math.hypot(p.x - last.x, p.y - last.y) > 0.0015) d.points = [...d.points, p]
      } else {
        const end = e.shiftKey ? snapEnd(d.points[0], p, canvasRef.current.width, canvasRef.current.height, d.type) : p
        d.points = [d.points[0], end]
      }
      redraw()
      return
    }

    if (drag.id) {
      if (!drag.started) { drag.started = true; latest.current.onGestureStart() }
      const dx = p.x - drag.start.x
      const dy = p.y - drag.start.y
      let pts
      if (drag.handle != null && !handleMovesAll(drag.type, drag.handle)) {
        pts = drag.orig.map((q, i) => (i === drag.handle ? { x: p.x, y: p.y } : q))
      } else {
        pts = translatePoints(drag.orig, dx, dy)
      }
      latest.current.onLiveUpdate(drag.id, (a) => setPointsAt(a, drag.t, pts))
    }
  }

  function handlePointerUp() {
    const drag = dragRef.current
    dragRef.current = null
    if (drag?.text) { openTextBox(drag.p); return }
    if (!drag || !drag.draft || !draftRef.current) return
    const d = draftRef.current
    draftRef.current = null
    const { w, h } = geomRef.current
    const a = d.points[0]
    const b = d.points[d.points.length - 1]
    const dist = Math.hypot((b.x - a.x) * w, (b.y - a.y) * h)
    let pts = d.points
    if (d.type === 'free') {
      if (dist < 4 && d.points.length < 4) { redraw(); return }
    } else if (dist < 6) {
      const def = DEFAULT_SECOND[d.type] || { x: 0.08, y: 0 }
      pts = [a, { x: a.x + def.x, y: a.y + def.y }]
    }
    if (d.type === 'arrow' && d.style.curved) {
      const [p0, p1] = [pts[0], pts[pts.length - 1]]
      const mx = (p0.x + p1.x) / 2
      const my = (p0.y + p1.y) / 2
      const nx = -(p1.y - p0.y)
      const ny = p1.x - p0.x
      pts = [p0, { x: mx + nx * 0.25, y: my + ny * 0.25 }, p1]
    }
    latest.current.onCreate({ ...d, points: pts })
    redraw()
  }

  function handleDoubleClick(e) {
    const { tool: tl, annotations: anns, selectedId: sel } = latest.current
    if (MULTI_POINT[typeOfTool(tl)] && polyRef.current) { finishPolygon(); return }
    if (tl === 'select') {
      // doble clic sobre un texto: se edita en el sitio
      const video = videoRef.current
      const p = norm(e)
      const hit = hitTest(anns, video.currentTime, px(p), canvasRef.current.width, canvasRef.current.height, { selectedId: sel, dpr: geomRef.current.dpr })
      const ann = hit && anns.find((a) => a.id === hit.id)
      if (ann?.type === 'text') openTextBox(resolvePoints(ann, video.currentTime)[0], ann.id, ann.text)
    }
  }

  const cursor = editing ? (tool === 'select' ? 'default' : tool === 'text' ? 'text' : tool === 'pan' ? 'grab' : tool === 'erase' ? 'not-allowed' : 'crosshair') : 'default'

  return (
    <>
      <canvas
        ref={canvasRef}
        className="lm-tele-canvas"
        style={{ pointerEvents: editing ? 'auto' : 'none', cursor }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      />
      {textBox && (
        <textarea
          className="lm-tele-textbox"
          ref={(el) => { if (el && document.activeElement !== el) setTimeout(() => el.focus(), 0) }}
          rows={1}
          defaultValue={textBox.value}
          placeholder="Escribe y pulsa Intro"
          style={{ left: textBox.left, top: textBox.top, fontSize: textBox.fontPx, color: latest.current.style.color }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); skipBlur.current = true; commitText(e.currentTarget.value) }
            if (e.key === 'Escape') { skipBlur.current = true; setTextBox(null) }
          }}
          onBlur={(e) => { if (skipBlur.current) { skipBlur.current = false; return } commitText(e.currentTarget.value) }}
        />
      )}
    </>
  )
}
