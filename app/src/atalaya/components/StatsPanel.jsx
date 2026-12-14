import { useMemo } from 'react'
import { teamName } from '../model.js'
import { categoryOf, codesOf } from '../playlists.js'

export default function StatsPanel({ events, panels, teams }) {
  const byPanel = useMemo(() => {
    return panels.map((p) => {
      const evs = events.filter((e) => e.panelId === p.id)
      const byButton = {}
      for (const ev of evs) {
        const cat = categoryOf(ev, panels)
        const name = ev.team ? `${cat} · ${teamName(teams, ev.team)}` : cat
        byButton[name] = byButton[name] || { count: 0, color: ev.color, subs: {} }
        byButton[name].count += 1
        for (const c of codesOf(ev, panels)) byButton[name].subs[c.option || 'sin codificar'] = (byButton[name].subs[c.option || 'sin codificar'] || 0) + 1
      }
      return { panel: p, total: evs.length, byButton }
    })
  }, [events, panels, teams])

  const max = Math.max(1, ...byPanel.flatMap((p) => Object.values(p.byButton).map((b) => b.count)))

  return (
    <div className="lm-stats">
      <div className="lm-stats-summary">Total de jugadas etiquetadas: <strong>{events.length}</strong></div>
      {byPanel.filter((p) => p.total > 0).map(({ panel, byButton }) => (
        <div key={panel.id} className="lm-stats-group">
          <h3>{panel.name}</h3>
          {Object.entries(byButton).map(([label, info]) => (
            <div key={label}>
            <div className="lm-stats-bar-row">
              <span className="lm-stats-bar-label">{label}</span>
              <div className="lm-stats-bar-track">
                <div
                  className="lm-stats-bar-fill"
                  style={{ width: `${(info.count / max) * 100}%`, background: info.color }}
                />
              </div>
              <span className="lm-stats-bar-count">{info.count}</span>
            </div>
            {Object.keys(info.subs).length > 0 && (
              <div className="lm-stats-subs">
                {Object.entries(info.subs).map(([o, n]) => <span key={o} className="lm-code-chip">{o} {n}</span>)}
              </div>
            )}
            </div>
          ))}
        </div>
      ))}
      {events.length === 0 && <div className="lm-dashboard-empty">Etiqueta jugadas para ver estadisticas.</div>}
    </div>
  )
}
