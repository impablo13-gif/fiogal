import { useMemo, useRef, useState } from 'react'
import { Circle, Eraser, MousePointer2, Redo2, Route, Square, Trash2, Undo2 } from 'lucide-react'
import { goalZoneKind, goalZoneRegionLabel, ZONE_COLS, ZONE_LANES, zoneIdLabel } from '../model.js'
import { createHistory } from '../history.js'
import {
  MARK_KINDS, PATH_KINDS, ZONE_KINDS, addGoalPoint, addMark, addPath, clearTactics, markKind, moveGoalPoint, moveMark, movePath, movePathPoint,
  pathKind, removeItem, setItemKind, tacticsCount, toggleZone, zoneKind,
} from '../tactics.js'

// Campo de futbol sala 40 x 20 m dibujado en un viewBox de 200 x 100 (1 m = 5 unidades).
// Las coordenadas guardadas son porcentajes (x sobre 200, y sobre 100): ver tactics.js.
const PW = 200
const PH = 100
const toSvg = (p) => ({ x: (p.x / 100) * PW, y: (p.y / 100) * PH })

// Porteria frontal (3 x 2 m): mismo plano que GoalZonePicker -> el marco ocupa FX..FX+FW
const GW = 120
const GH = 80
const FX = 20
const FY = 10
const FW = 80
const FH = 50

const TOOLS = [
  { id: 'select', label: 'Seleccionar', key: 'v', Icon: MousePointer2, hint: 'Toca un elemento para seleccionarlo; arrastra los puntos blancos para editar una trayectoria, o la trayectoria entera para moverla. Suprimir la elimina.' },
  { id: 'zone', label: 'Zonas', key: 'z', Icon: Square, hint: 'Elige la clase y toca las zonas del campo. Puedes marcar todas las que necesites; tocar una marcada de la misma clase la quita.' },
  { id: 'path', label: 'Trayectoria', key: 't', Icon: Route, hint: 'Toca para poner el inicio y cada punto del recorrido. Doble toque o Intro para terminar; Esc cancela.' },
  { id: 'mark', label: 'Puntos', key: 'p', Icon: Circle, hint: 'Elige la clase y toca el campo para colocar un punto (inicio, fin, balón o jugador).' },
]

function PitchLines() {
  return (
    <g className="tx-lines" fill="none">
      <rect x="0" y="0" width={PW} height={PH} />
      <line x1="100" y1="0" x2="100" y2={PH} />
      <circle cx="100" cy="50" r="15" />
      <circle cx="100" cy="50" r="0.9" className="tx-dot" />
      <path d="M0,12.5 A30,30 0 0 1 30,42.5 L30,57.5 A30,30 0 0 1 0,87.5" />
      <path d="M200,12.5 A30,30 0 0 0 170,42.5 L170,57.5 A30,30 0 0 0 200,87.5" />
      {[30, 170, 50, 150].map((x) => <circle key={x} cx={x} cy="50" r="0.9" className="tx-dot" />)}
      <rect x="-5" y="42.5" width="5" height="15" className="tx-goal" />
      <rect x={PW} y="42.5" width="5" height="15" className="tx-goal" />
    </g>
  )
}

// Linea ondulada a lo largo de la trayectoria (para la conduccion)
function wavy(points) {
  const out = []
  let dist = 0
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.hypot(dx, dy)
    if (!len) continue
    const nx = -dy / len
    const ny = dx / len
    const steps = Math.max(2, Math.ceil(len / 1.2))
    for (let s = 0; s < steps; s++) {
      const d = (s / steps) * len
      const off = Math.sin(((dist + d) / 6) * Math.PI * 2) * 1.5
      out.push({ x: a.x + (dx * s) / steps + nx * off, y: a.y + (dy * s) / steps + ny * off })
    }
    dist += len
  }
  out.push(points[points.length - 1])
  return out
}
const polyline = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')

function Arrow({ from, to, color, size = 3.8 }) {
  const ang = Math.atan2(to.y - from.y, to.x - from.x)
  const p = (a, r) => `${(to.x + Math.cos(ang + a) * r).toFixed(2)},${(to.y + Math.sin(ang + a) * r).toFixed(2)}`
  return <polygon points={`${to.x.toFixed(2)},${to.y.toFixed(2)} ${p(Math.PI - 0.42, size)} ${p(Math.PI + 0.42, size)}`} fill={color} className="tx-arrow" />
}

function PathShape({ path, index, count, selected, interactive, onPointerDown }) {
  const kind = pathKind(path.kind)
  const pts = path.points.map(toSvg)
  const style = kind.style
  const width = path.kind === 'tiro' ? 1.9 : path.kind === 'presion' ? 0.8 : 1
  const d = polyline(style === 'wavy' ? wavy(pts) : pts)
  const last = pts[pts.length - 1]
  const prev = pts[pts.length - 2]
  return (
    <g className={`tx-path ${selected ? 'tx-selected' : ''}`}>
      {selected && <path d={polyline(pts)} className="tx-halo" />}
      <path
        d={d} fill="none" stroke={kind.color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"
        strokeDasharray={style === 'dashed' ? '3.2 2.4' : style === 'dotted' ? '0.01 2.6' : undefined}
      />
      <Arrow from={prev} to={last} color={kind.color} size={path.kind === 'tiro' ? 4.6 : 3.8} />
      <circle cx={pts[0].x} cy={pts[0].y} r="1.7" fill="var(--tx-bg, #0b3d2a)" stroke={kind.color} strokeWidth="0.9" />
      {count > 1 && (
        <g className="tx-badge" transform={`translate(${pts[0].x - 3.4},${pts[0].y - 3.6})`}>
          <circle r="2.4" fill={kind.color} />
          <text y="0.9" textAnchor="middle" fontSize="2.9">{index + 1}</text>
        </g>
      )}
      {interactive && <path d={polyline(pts)} className="tx-hit" onPointerDown={onPointerDown} />}
    </g>
  )
}

// Dibujo de solo lectura (sirve de vista previa en listas y en la linea de tiempo) y base del editor.
export function TacticsView({ tactics, compact = false, showGoal = true, showField = true }) {
  const wantField = showField && tactics.view.field
  const wantGoal = showGoal && tactics.view.goal
  return (
    <div className={`tx-view ${compact ? 'tx-view-compact' : ''}`}>
      {wantField && (
        <svg viewBox="-9 -5 218 110" className="tx-svg" role="img" aria-label="Campo con la representación táctica">
          <rect x="-9" y="-5" width="218" height="110" className="tx-bg" rx="3" />
          <FieldLayers t={tactics} />
        </svg>
      )}
      {wantGoal && (
        <svg viewBox={`0 0 ${GW} ${GH}`} className="tx-svg tx-svg-goal" role="img" aria-label="Portería con las marcas">
          <GoalLayers t={tactics} />
        </svg>
      )}
    </div>
  )
}

function FieldLayers({ t, tool = null, selectedId = null, draft = null, hover = null, onItemDown, onHandleDown }) {
  const showGrid = tool === 'zone'
  return (
    <>
      <PitchLines />
      {(showGrid || t.zones.length > 0) && (
        <g className="tx-zones">
          {Array.from({ length: ZONE_COLS * ZONE_LANES }, (_, i) => i + 1).map((cell) => {
            const col = Math.floor((cell - 1) / ZONE_LANES)
            const lane = (cell - 1) % ZONE_LANES
            const w = PW / ZONE_COLS
            const h = PH / ZONE_LANES
            const z = t.zones.find((q) => q.cell === cell)
            const k = z ? zoneKind(z.kind) : null
            return (
              <g key={cell} className={`tx-cell ${z ? 'tx-cell-on' : ''} ${selectedId && z?.id === selectedId ? 'tx-selected' : ''}`} onPointerDown={z && tool === 'select' ? (e) => onItemDown?.(e, z.id, 'zone') : undefined}>
                <rect
                  x={col * w + 0.6} y={lane * h + 0.6} width={w - 1.2} height={h - 1.2} rx="1.6"
                  fill={k ? k.color : 'transparent'} fillOpacity={k ? 0.34 : 0} stroke={k ? k.color : 'currentColor'}
                  strokeOpacity={k ? 0.95 : showGrid ? 0.22 : 0} strokeWidth={k ? 0.9 : 0.4} strokeDasharray={k ? undefined : '2 2'}
                  className={hover === cell ? 'tx-cell-hover' : undefined}
                />
                {(showGrid || k) && (
                  <text x={col * w + w / 2} y={lane * h + h / 2 + 1.6} textAnchor="middle" fontSize="5" className="tx-cell-label" fillOpacity={k ? 0.95 : 0.35}>
                    {k ? k.label.split(' ')[0].slice(0, 9) : cell}
                  </text>
                )}
              </g>
            )
          })}
        </g>
      )}
      {t.paths.map((p, i) => (
        <PathShape key={p.id} path={p} index={i} count={t.paths.length} selected={selectedId === p.id} interactive={tool === 'select'} onPointerDown={(e) => onItemDown?.(e, p.id, 'path')} />
      ))}
      {t.marks.map((m) => {
        const k = markKind(m.kind)
        const p = toSvg(m)
        return (
          <g key={m.id} className={`tx-mark ${selectedId === m.id ? 'tx-selected' : ''}`} onPointerDown={tool === 'select' ? (e) => onItemDown?.(e, m.id, 'mark') : undefined}>
            <circle cx={p.x} cy={p.y} r="3.6" fill={k.color} fillOpacity="0.28" stroke={k.color} strokeWidth="1" />
            <circle cx={p.x} cy={p.y} r="1.3" fill={k.color} />
            <text x={p.x} y={p.y - 5} textAnchor="middle" fontSize="3.4" className="tx-mark-label">{k.label}</text>
          </g>
        )
      })}
      {selectedId && t.paths.filter((p) => p.id === selectedId).map((p) => p.points.map((q, i) => {
        const s = toSvg(q)
        return <circle key={`${p.id}-${i}`} cx={s.x} cy={s.y} r="2.4" className="tx-handle" onPointerDown={(e) => onHandleDown?.(e, p.id, i)} />
      }))}
      {draft && draft.points.length > 0 && (() => {
        const kind = pathKind(draft.kind)
        const pts = [...draft.points, ...(draft.cursor ? [draft.cursor] : [])].map(toSvg)
        return (
          <g className="tx-draft">
            <path d={polyline(pts)} fill="none" stroke={kind.color} strokeWidth="1" strokeDasharray="2 2" strokeLinecap="round" />
            {draft.points.map((q, i) => { const s = toSvg(q); return <circle key={i} cx={s.x} cy={s.y} r={i === 0 ? 2 : 1.4} fill={kind.color} /> })}
          </g>
        )
      })()}
    </>
  )
}

function GoalLayers({ t, selectedId = null, onItemDown }) {
  return (
    <>
      <rect x="0" y="0" width={GW} height={GH} className="tx-goal-bg" />
      <rect x={FX} y={FY} width={FW} height={FH} className="tx-goal-mouth" />
      {[1, 2].map((i) => (
        <g key={i} className="tx-goal-grid">
          <line x1={FX + (FW / 3) * i} y1={FY} x2={FX + (FW / 3) * i} y2={FY + FH} />
          <line x1={FX} y1={FY + (FH / 3) * i} x2={FX + FW} y2={FY + (FH / 3) * i} />
        </g>
      ))}
      <line x1="0" y1={FY + FH} x2={GW} y2={FY + FH} className="tx-goal-ground" />
      <path d={`M${FX},${FY + FH} V${FY} H${FX + FW} V${FY + FH}`} className="tx-goal-posts" fill="none" />
      <text x="3" y="6" fontSize="4" className="tx-goal-out">FUERA</text>
      <text x={GW / 2} y={GH - 3} fontSize="4" textAnchor="middle" className="tx-goal-out">FUERA</text>
      {t.goal.map((g, i) => {
        const kind = goalZoneKind(g)
        const cx = FX + (g.x / 100) * FW
        const cy = FY + (g.y / 100) * FH
        const color = kind === 'dentro' ? '#30d158' : kind === 'palo' ? '#ff9f0a' : '#a1a1a6'
        return (
          <g key={g.id} className={`tx-gpoint ${selectedId === g.id ? 'tx-selected' : ''}`} onPointerDown={(e) => onItemDown?.(e, g.id, 'goal')}>
            <circle cx={cx} cy={cy} r="4.4" fill={color} fillOpacity="0.3" stroke={color} strokeWidth="1.2" />
            <circle cx={cx} cy={cy} r="1.6" fill={color} />
            {t.goal.length > 1 && <text x={cx} y={cy - 6} textAnchor="middle" fontSize="4.2" className="tx-mark-label">{i + 1}</text>}
          </g>
        )
      })}
    </>
  )
}

function Chips({ list, value, onPick, label }) {
  return (
    <div className="tx-chips" role="group" aria-label={label}>
      {list.map((k) => (
        <button key={k.id} type="button" className={`tx-chip ${value === k.id ? 'on' : ''}`} aria-pressed={value === k.id} onClick={() => onPick(k.id)} style={{ '--chip': k.color }} title={k.hint || k.label}>
          <i /> {k.label}
        </button>
      ))}
    </div>
  )
}

// Editor: campo y porteria independientes, varias zonas, varias trayectorias, puntos; seleccionar,
// editar, mover, eliminar, deshacer/rehacer y limpiar. `value` es la representacion (tactics.js).
export default function TacticsEditor({ value, onChange, goalAvailable = true }) {
  const t = value
  const [tool, setTool] = useState('zone')
  const [zoneBrush, setZoneBrush] = useState('inicio')
  const [pathBrush, setPathBrush] = useState('pase')
  const [markBrush, setMarkBrush] = useState('inicio')
  const [selected, setSelected] = useState(null) // { id, type }
  const [draft, setDraft] = useState(null) // trayectoria en curso { kind, points, cursor }
  const [hover, setHover] = useState(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const history = useRef(createHistory(100))
  const drag = useRef(null)
  const fieldRef = useRef(null)
  const goalRef = useRef(null)
  const [, bump] = useState(0) // refresca los botones de deshacer/rehacer

  const commit = (next) => { history.current.record(t); onChange(next); bump((n) => n + 1) }
  const undo = () => { const prev = history.current.undo(t); if (prev) { onChange(prev); setSelected(null); bump((n) => n + 1) } }
  const redo = () => { const nxt = history.current.redo(t); if (nxt) { onChange(nxt); setSelected(null); bump((n) => n + 1) } }

  const setView = (patch) => commit({ ...t, view: { ...t.view, ...patch } })
  const canShowBoth = goalAvailable
  const kindsFor = tool === 'zone' ? ZONE_KINDS : tool === 'path' ? PATH_KINDS : tool === 'mark' ? MARK_KINDS : null
  const brush = tool === 'zone' ? zoneBrush : tool === 'path' ? pathBrush : markBrush
  const setBrush = tool === 'zone' ? setZoneBrush : tool === 'path' ? setPathBrush : setMarkBrush

  // punto del evento sobre el campo / porteria en las unidades de cada dibujo
  function local(svg, e) {
    const m = svg.getScreenCTM()
    if (!m) return { x: 0, y: 0 }
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const r = pt.matrixTransform(m.inverse())
    return { x: r.x, y: r.y }
  }
  const fieldPct = (e) => {
    const p = local(fieldRef.current, e)
    return { x: Math.min(100, Math.max(0, (p.x / PW) * 100)), y: Math.min(100, Math.max(0, (p.y / PH) * 100)) }
  }
  const goalPct = (e) => {
    const p = local(goalRef.current, e)
    return { x: ((p.x - FX) / FW) * 100, y: ((p.y - FY) / FH) * 100 }
  }
  const cellOf = (p) => Math.min(ZONE_COLS - 1, Math.floor((p.x / 100) * ZONE_COLS)) * ZONE_LANES + Math.min(ZONE_LANES - 1, Math.floor((p.y / 100) * ZONE_LANES)) + 1

  function finishPath() {
    if (draft && draft.points.length >= 2) {
      const next = addPath(t, draft.kind, draft.points)
      commit(next)
      setSelected({ id: next.paths[next.paths.length - 1].id, type: 'path' })
    }
    setDraft(null)
  }

  function onFieldDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    if (tool === 'zone') {
      const p = fieldPct(e)
      hover !== null && setHover(null)
      commit(toggleZone(t, cellOf(p), zoneBrush))
      setSelected(null)
    } else if (tool === 'path') {
      const p = fieldPct(e)
      setDraft((d) => {
        const cur = d || { kind: pathBrush, points: [] }
        const last = cur.points[cur.points.length - 1]
        if (last && Math.hypot((last.x - p.x) * 2, last.y - p.y) < 1.5) return cur // el segundo clic de un doble clic no suma otro punto
        return { ...cur, points: [...cur.points, p] }
      })
    } else if (tool === 'mark') {
      commit(addMark(t, markBrush, fieldPct(e)))
    } else {
      setSelected(null)
    }
  }

  function onFieldMove(e) {
    const dr = drag.current
    if (dr) {
      const p = dr.area === 'goal' ? goalPct(e) : fieldPct(e)
      if (!dr.moved) { history.current.record(t); dr.moved = true }
      if (dr.type === 'handle') onChange(movePathPoint(t, dr.id, dr.index, p))
      else if (dr.type === 'path') onChange(movePath(t, dr.id, p.x - dr.last.x, p.y - dr.last.y))
      else if (dr.type === 'mark') onChange(moveMark(t, dr.id, p))
      else if (dr.type === 'goal') onChange(moveGoalPoint(t, dr.id, p))
      if (dr.type === 'path') dr.last = { x: Math.min(100, Math.max(0, p.x)), y: Math.min(100, Math.max(0, p.y)) }
      return
    }
    if (e.currentTarget !== fieldRef.current) return // el cursor esta en la porteria: lo siguiente es solo del campo
    if (tool === 'path' && draft?.points.length) setDraft((d) => (d ? { ...d, cursor: fieldPct(e) } : d))
    else if (tool === 'zone') {
      const c = cellOf(fieldPct(e))
      if (c !== hover) setHover(c)
    }
  }

  function endDrag() {
    if (drag.current?.moved) bump((n) => n + 1)
    drag.current = null
  }

  function onItemDown(e, id, type) {
    if (tool !== 'select') return
    e.stopPropagation()
    setSelected({ id, type })
    if (type === 'zone') return
    const area = type === 'goal' ? 'goal' : 'field'
    const p = area === 'goal' ? goalPct(e) : fieldPct(e)
    drag.current = { type, id, area, last: p, moved: false }
    e.currentTarget.ownerSVGElement?.setPointerCapture?.(e.pointerId)
  }
  function onHandleDown(e, id, index) {
    e.stopPropagation()
    drag.current = { type: 'handle', id, index, area: 'field', moved: false }
    e.currentTarget.ownerSVGElement?.setPointerCapture?.(e.pointerId)
  }

  function onGoalDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const next = addGoalPoint(t, goalPct(e))
    commit(next)
    setSelected({ id: next.goal[next.goal.length - 1].id, type: 'goal' })
  }

  function removeSelected() {
    if (!selected) return
    commit(removeItem(t, selected.id))
    setSelected(null)
  }

  function onKeyDown(e) {
    if (e.target.closest('input, textarea, select')) return
    const mod = e.ctrlKey || e.metaKey
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return }
    if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return }
    if (e.key === 'Delete' || e.key === 'Backspace') { if (selected) { e.preventDefault(); removeSelected() } return }
    if (e.key === 'Enter' && draft) { e.preventDefault(); finishPath(); return }
    if (e.key === 'Escape') { if (draft || selected) { e.stopPropagation(); setDraft(null); setSelected(null) } return }
    const tl = TOOLS.find((x) => x.key === e.key.toLowerCase())
    if (tl && !mod) { setTool(tl.id); setDraft(null) }
  }

  const items = useMemo(() => [
    ...t.zones.map((z) => ({ id: z.id, type: 'zone', label: `${zoneKind(z.kind).label} · ${zoneIdLabel(z.cell).split(' · ')[0]}`, color: zoneKind(z.kind).color, kind: z.kind })),
    ...t.paths.map((p, i) => ({ id: p.id, type: 'path', label: `${i + 1}. ${pathKind(p.kind).label}`, color: pathKind(p.kind).color, kind: p.kind })),
    ...t.marks.map((m) => ({ id: m.id, type: 'mark', label: markKind(m.kind).label, color: markKind(m.kind).color, kind: m.kind })),
    ...t.goal.map((g, i) => ({ id: g.id, type: 'goal', label: `Portería${t.goal.length > 1 ? ` ${i + 1}` : ''}: ${goalZoneRegionLabel(g)}`, color: '#30d158' })),
  ], [t])
  const sel = selected && items.find((i) => i.id === selected.id)
  const selKinds = sel?.type === 'zone' ? ZONE_KINDS : sel?.type === 'path' ? PATH_KINDS : sel?.type === 'mark' ? MARK_KINDS : null
  const tool_ = TOOLS.find((x) => x.id === tool)
  const total = tacticsCount(t)
  const fieldOn = t.view.field
  const goalOn = t.view.goal && goalAvailable

  return (
    <div className="tx" tabIndex={0} onKeyDown={onKeyDown} aria-label="Editor de representación táctica">
      <div className="tx-bar">
        <div className="tx-views" role="group" aria-label="Qué se muestra">
          <label className={`tx-toggle ${fieldOn ? 'on' : ''}`}><input type="checkbox" checked={fieldOn} onChange={(e) => setView({ field: e.target.checked })} /> Campo</label>
          {canShowBoth && <label className={`tx-toggle ${goalOn ? 'on' : ''}`}><input type="checkbox" checked={goalOn} onChange={(e) => setView({ goal: e.target.checked })} /> Portería</label>}
        </div>
        <div className="tx-tools" role="toolbar" aria-label="Herramientas">
          {TOOLS.map(({ id, label, key, Icon }) => (
            <button key={id} type="button" className={`tx-tool ${tool === id ? 'on' : ''}`} aria-pressed={tool === id} onClick={() => { setTool(id); setDraft(null) }} title={`${label} (${key.toUpperCase()})`} disabled={!fieldOn && id !== 'select'}>
              <Icon size={14} /> <span>{label}</span>
            </button>
          ))}
        </div>
        <div className="tx-actions">
          <button type="button" className="tx-icon" onClick={undo} disabled={!history.current.canUndo()} title="Deshacer (Ctrl+Z)" aria-label="Deshacer"><Undo2 size={15} /></button>
          <button type="button" className="tx-icon" onClick={redo} disabled={!history.current.canRedo()} title="Rehacer (Ctrl+Mayús+Z)" aria-label="Rehacer"><Redo2 size={15} /></button>
          {confirmClear ? (
            <span className="tx-confirm">¿Borrar los {total} elementos?
              <button type="button" className="lm-btn lm-btn-sm lm-btn-danger" onClick={() => { commit(clearTactics(t)); setSelected(null); setDraft(null); setConfirmClear(false) }}>Sí, limpiar</button>
              <button type="button" className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => setConfirmClear(false)}>No</button>
            </span>
          ) : (
            <button type="button" className="tx-icon" onClick={() => setConfirmClear(true)} disabled={!total} title="Limpiar toda la representación" aria-label="Limpiar"><Eraser size={15} /></button>
          )}
        </div>
      </div>

      {kindsFor && fieldOn && <Chips list={kindsFor} value={brush} onPick={(k) => setBrush(k)} label="Clase" />}
      {tool_ && <p className="tx-hint">{tool_.hint}{draft ? ` (${draft.points.length} punto${draft.points.length === 1 ? '' : 's'})` : ''}</p>}
      {draft && (
        <div className="tx-draft-bar">
          <button type="button" className="lm-btn lm-btn-sm lm-btn-primary" disabled={draft.points.length < 2} onClick={finishPath}>Terminar trayectoria</button>
          <button type="button" className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => setDraft(null)}>Cancelar</button>
        </div>
      )}

      <div className={`tx-stage ${fieldOn && goalOn ? 'tx-stage-both' : ''}`}>
        {!fieldOn && !goalOn && <div className="tx-empty">Activa «Campo» o «Portería» para representar la jugada.</div>}
        {fieldOn && (
          <svg
            ref={fieldRef} viewBox="-9 -5 218 110" className={`tx-svg tx-tool-${tool}`} role="application" aria-label="Campo de fútbol sala"
            onPointerDown={onFieldDown} onPointerMove={onFieldMove} onPointerUp={endDrag} onPointerLeave={() => setHover(null)} onPointerCancel={endDrag}
            onDoubleClick={() => { if (tool === 'path') finishPath() }}
          >
            <rect x="-9" y="-5" width="218" height="110" className="tx-bg" rx="3" />
            <FieldLayers t={t} tool={tool} selectedId={selected?.id} draft={draft} hover={hover} onItemDown={onItemDown} onHandleDown={onHandleDown} />
            <text x="196" y="97" textAnchor="end" fontSize="4" className="tx-dir">ataque →</text>
          </svg>
        )}
        {goalOn && (
          <svg
            ref={goalRef} viewBox={`0 0 ${GW} ${GH}`} className="tx-svg tx-svg-goal tx-tool-goal" role="application" aria-label="Portería"
            onPointerDown={onGoalDown} onPointerMove={onFieldMove} onPointerUp={endDrag} onPointerCancel={endDrag}
          >
            <GoalLayers t={t} selectedId={selected?.id} onItemDown={(e, id, type) => { e.stopPropagation(); setSelected({ id, type }); const p = goalPct(e); drag.current = { type, id, area: 'goal', last: p, moved: false }; e.currentTarget.ownerSVGElement?.setPointerCapture?.(e.pointerId) }} />
          </svg>
        )}
      </div>
      {goalOn && <p className="tx-hint">Portería: toca para marcar el punto del disparo (dentro, palo o fuera); arrastra un punto para corregirlo. Puedes marcar varios.</p>}

      {items.length > 0 && (
        <ul className="tx-items" aria-label="Elementos de la representación">
          {items.map((it) => (
            <li key={it.id} className={selected?.id === it.id ? 'on' : ''}>
              <button type="button" className="tx-item" style={{ '--chip': it.color }} onClick={() => { setSelected({ id: it.id, type: it.type }); if (tool !== 'select') setTool('select') }}>
                <i /> {it.label}
              </button>
              <button type="button" className="tx-item-x" onClick={() => { commit(removeItem(t, it.id)); if (selected?.id === it.id) setSelected(null) }} aria-label={`Eliminar ${it.label}`} title="Eliminar"><Trash2 size={12} /></button>
            </li>
          ))}
        </ul>
      )}
      {sel && selKinds && (
        <div className="tx-selbar">
          <span>Clase de lo seleccionado</span>
          <Chips list={selKinds} value={sel.kind} onPick={(k) => commit(setItemKind(t, sel.id, k))} label="Cambiar clase" />
        </div>
      )}
    </div>
  )
}
