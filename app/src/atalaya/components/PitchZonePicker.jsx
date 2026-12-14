import { ZONE_COLS, ZONE_LANES, zoneId, zoneIdLabel } from '../model.js'

// Mini pista de futsal dividida en 18 zonas (6 franjas x 3 carriles) para
// marcar donde ocurrio la jugada. Coordenadas en porcentaje (0-100) sobre el
// ancho/alto de la pista, igual que en noia-campogramas / noia-pizarra.
// `counts` ({1..18: n}) y `selected` se usan en el modo selector de zona
// (filtros y listas de reproduccion): cada celda es clicable.
export default function PitchZonePicker({ zone, onChange, selectable = false, counts = null, selectedZone = null, onSelectZone }) {
  function handleClick(e) {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 100
    const y = ((e.clientY - rect.top) / rect.height) * 100
    if (selectable) onSelectZone?.(zoneId({ x, y }))
    else onChange({ x: Math.round(x), y: Math.round(y) })
  }

  const cells = []
  for (let c = 0; c < ZONE_COLS; c++) {
    for (let l = 0; l < ZONE_LANES; l++) cells.push({ id: c * ZONE_LANES + l + 1, c, l })
  }
  const w = 100 / ZONE_COLS
  const h = 60 / ZONE_LANES
  const current = zone ? zoneId(zone) : null

  return (
    <div className="lm-pitch-wrap">
      <div className="lm-pitch" onClick={handleClick}>
        <svg viewBox="0 0 100 60" className="lm-pitch-svg">
          {cells.map(({ id, c, l }) => {
            const active = selectable ? selectedZone === id : current === id
            const n = counts?.[id] || 0
            return (
              <g key={id}>
                <rect
                  x={c * w} y={l * h} width={w} height={h}
                  fill={active ? 'rgba(69,233,173,0.28)' : n ? 'rgba(69,233,173,0.10)' : 'transparent'}
                  stroke="currentColor" strokeWidth="0.25" strokeOpacity="0.55"
                />
                <text x={c * w + w / 2} y={l * h + h / 2 + 1.6} textAnchor="middle" fontSize="4.2" fill="currentColor" fillOpacity={active ? 1 : 0.55} style={{ pointerEvents: 'none' }}>
                  {selectable && counts ? (n || '') : id}
                </text>
              </g>
            )
          })}
          <rect x="0.4" y="0.4" width="99.2" height="59.2" fill="none" stroke="currentColor" strokeWidth="0.7" />
          <line x1="50" y1="0.4" x2="50" y2="59.6" stroke="currentColor" strokeWidth="0.6" />
          <circle cx="50" cy="30" r="7" fill="none" stroke="currentColor" strokeWidth="0.5" />
          <rect x="0.4" y="18" width="10" height="24" fill="none" stroke="currentColor" strokeWidth="0.5" />
          <rect x="89.6" y="18" width="10" height="24" fill="none" stroke="currentColor" strokeWidth="0.5" />
        </svg>
        {!selectable && zone && (
          <div className="lm-pitch-marker" style={{ left: `${zone.x}%`, top: `${zone.y}%` }} />
        )}
      </div>
      {!selectable && current && <span className="lm-time-editor-hint">{zoneIdLabel(current)}</span>}
    </div>
  )
}
