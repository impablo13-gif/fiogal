import { goalZoneRegionLabel } from '../model.js'

// Porteria para etiquetar el disparo de forma visual. El area clicable es mas
// grande que el marco: clic DENTRO = a puerta (la rejilla 3x3 dice donde),
// sobre el POSTE / larguero = al palo, FUERA del marco = fuera. goalZone se
// guarda relativo al marco (0-100 dentro; fuera de ese rango = fuera).
const W = 120
const H = 80
const FX = 20
const FY = 10
const FW = 80
const FH = 50

export default function GoalZonePicker({ zone, onChange, compact = false }) {
  function handleClick(e) {
    const rect = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - rect.left) / rect.width) * W
    const py = ((e.clientY - rect.top) / rect.height) * H
    onChange({ x: Math.round(((px - FX) / FW) * 100), y: Math.round(((py - FY) / FH) * 100) })
  }

  const marker = zone && {
    left: `${((FX + (zone.x / 100) * FW) / W) * 100}%`,
    top: `${((FY + (zone.y / 100) * FH) / H) * 100}%`,
  }
  const label = goalZoneRegionLabel(zone)

  return (
    <div className="lm-goal-wrap">
      <div className={`lm-goal ${compact ? 'lm-goal-compact' : ''}`} onClick={handleClick}>
        <svg viewBox={`0 0 ${W} ${H}`} className="lm-goal-svg">
          <rect x="0" y="0" width={W} height={H} fill="rgba(255,255,255,0.03)" />
          <rect x={FX} y={FY} width={FW} height={FH} fill="rgba(69,233,173,0.07)" />
          {[1, 2].map((i) => (
            <g key={i}>
              <line x1={FX + (FW / 3) * i} y1={FY} x2={FX + (FW / 3) * i} y2={FY + FH} stroke="currentColor" strokeWidth="0.4" strokeDasharray="2,2" opacity="0.45" />
              <line x1={FX} y1={FY + (FH / 3) * i} x2={FX + FW} y2={FY + (FH / 3) * i} stroke="currentColor" strokeWidth="0.4" strokeDasharray="2,2" opacity="0.45" />
            </g>
          ))}
          <line x1="0" y1={FY + FH} x2={W} y2={FY + FH} stroke="currentColor" strokeWidth="0.6" opacity="0.6" />
          <path d={`M${FX},${FY + FH} V${FY} H${FX + FW} V${FY + FH}`} fill="none" stroke="#fff" strokeWidth="2.6" strokeLinejoin="round" />
          <text x="3" y="6" fontSize="4" fill="currentColor" opacity="0.5">FUERA</text>
          <text x={W / 2} y={H - 3} fontSize="4" textAnchor="middle" fill="currentColor" opacity="0.5">FUERA</text>
        </svg>
        {zone && <div className="lm-pitch-marker lm-goal-marker" style={marker} />}
      </div>
      {label && <span className="lm-time-editor-hint">{label}</span>}
    </div>
  )
}
