import { useMemo, useState } from 'react'
import { FileDown, Link2, ListPlus, Pencil, Play, Repeat, Trash2 } from 'lucide-react'
import PlayerAvatar from './PlayerAvatar.jsx'
import { eventInZone, eventPlayerIds, eventZoneLabel, fmtTime, goalZoneRegionLabel, teamName, TEAM_KEYS, textColorFor, zoneIdLabel, ZONE_COUNT } from '../model.js'
import { categoryOf, codesOf, phaseOf } from '../playlists.js'

export default function EventsList({
  events, panels, players, teams, selectedIds, onToggleSelect, onSelectMany, onSeek, onEdit, onLoop, onDelete, onExport,
}) {
  const [teamFilter, setTeamFilter] = useState('all')
  const [phaseFilter, setPhaseFilter] = useState('all')
  const [actionFilter, setActionFilter] = useState('all')
  const [zoneFilter, setZoneFilter] = useState('all')
  const [playerFilter, setPlayerFilter] = useState('all')
  const [codeFilter, setCodeFilter] = useState('all')
  const [search, setSearch] = useState('')

  const playerById = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players])

  const phaseOptions = useMemo(() => [...new Set(events.map((e) => phaseOf(e, panels)))].sort(), [events, panels])
  const actionOptions = useMemo(() => [...new Set(events.map((e) => categoryOf(e, panels)))].sort(), [events, panels])
  const zoneOptions = useMemo(() => {
    const used = new Set()
    for (let id = 1; id <= ZONE_COUNT; id++) if (events.some((e) => eventInZone(e, id))) used.add(id)
    return [...used]
  }, [events])
  const codeOptions = useMemo(() => {
    const m = new Map()
    events.forEach((e) => codesOf(e, panels).forEach((c) => m.set(c.key, c.label)))
    return [...m]
  }, [events, panels])
  const playerOptions = useMemo(() => {
    const usedIds = new Set(events.flatMap((e) => eventPlayerIds(e)))
    return players.filter((p) => usedIds.has(p.id)).sort((a, b) => (Number(a.number) || 99) - (Number(b.number) || 99))
  }, [events, players])

  const filtered = useMemo(() => {
    return events
      .filter((ev) => teamFilter === 'all' || ev.team === teamFilter)
      .filter((ev) => phaseFilter === 'all' || phaseOf(ev, panels) === phaseFilter)
      .filter((ev) => actionFilter === 'all' || categoryOf(ev, panels) === actionFilter)
      .filter((ev) => zoneFilter === 'all' || eventInZone(ev, Number(zoneFilter)))
      .filter((ev) => playerFilter === 'all' || eventPlayerIds(ev).includes(playerFilter))
      .filter((ev) => codeFilter === 'all' || codesOf(ev, panels).some((c) => c.key === codeFilter))
      .filter((ev) => {
        if (!search.trim()) return true
        const q = search.toLowerCase()
        return (
          ev.label.toLowerCase().includes(q) ||
          (ev.notes || '').toLowerCase().includes(q) ||
          Object.values(ev.tags).some((v) => String(v).toLowerCase().includes(q))
        )
      })
      .sort((a, b) => a.time - b.time)
  }, [events, panels, teamFilter, phaseFilter, actionFilter, zoneFilter, playerFilter, codeFilter, search])

  const teamsUsed = TEAM_KEYS.filter((k) => events.some((e) => e.team === k))
  const anyFilter = teamFilter !== 'all' || codeFilter !== 'all' || phaseFilter !== 'all' || actionFilter !== 'all' || zoneFilter !== 'all' || playerFilter !== 'all' || search.trim()

  return (
    <div className="lm-events">
      {teamsUsed.length > 0 && (
        <select className="lm-select" value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)}>
          <option value="all">Todos los equipos</option>
          {teamsUsed.map((k) => <option key={k} value={k}>{teamName(teams, k)}</option>)}
        </select>
      )}
      <div className="lm-events-filters">
        <select className="lm-select" value={phaseFilter} onChange={(e) => setPhaseFilter(e.target.value)}>
          <option value="all">Todas las fases</option>
          {phaseOptions.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select className="lm-select" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)}>
          <option value="all">Todas las acciones</option>
          {actionOptions.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>
      <div className="lm-events-filters">
        <select className="lm-select" value={zoneFilter} onChange={(e) => setZoneFilter(e.target.value)}>
          <option value="all">Todas las zonas</option>
          {zoneOptions.map((z) => <option key={z} value={z}>{zoneIdLabel(z)}</option>)}
        </select>
        <select className="lm-select" value={playerFilter} onChange={(e) => setPlayerFilter(e.target.value)}>
          <option value="all">Todos los jugadores</option>
          {playerOptions.map((p) => <option key={p.id} value={p.id}>{p.number ? `${p.number} — ${p.name}` : p.name}</option>)}
        </select>
      </div>
      <select className="lm-select" value={codeFilter} onChange={(e) => setCodeFilter(e.target.value)}>
        <option value="all">Todas las subcategorías</option>
        {codeOptions.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <input
        className="lm-input"
        placeholder="Buscar en notas / sub-etiquetas…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className="lm-events-summary">
        <span>{filtered.length} de {events.length} cortes</span>
        {filtered.length > 0 && (
          <span className="lm-events-summary-actions">
            <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => onSelectMany(filtered.map((e) => e.id))} title="Pone en la playlist exactamente los cortes que se ven con los filtros actuales">
              <ListPlus size={12} /> {anyFilter ? 'Filtrados → playlist' : 'Todos → playlist'}
            </button>
            <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => onExport([{ name: anyFilter ? 'Filtrados' : 'Todas las jugadas', events: filtered }])} title="Exportar los cortes que se ven con los filtros actuales">
              <FileDown size={12} /> Exportar…
            </button>
          </span>
        )}
      </div>

      <div className="lm-events-list">
        {filtered.length === 0 && <div className="lm-dashboard-empty">Sin jugadas etiquetadas todavia.</div>}
        {filtered.map((ev) => {
          const evPlayers = eventPlayerIds(ev).map((id) => playerById[id]).filter(Boolean)
          const zone = eventZoneLabel(ev)
          const codes = codesOf(ev, panels)
          const extras = [zone, goalZoneRegionLabel(ev.goalZone) && `Portería: ${goalZoneRegionLabel(ev.goalZone)}`].filter(Boolean)
          return (
            <div key={ev.id} className="lm-event-row lm-event-row-click" onClick={() => onEdit(ev)} title="Abrir opciones, notas y jugadores del corte">
              <input
                type="checkbox"
                checked={selectedIds.includes(ev.id)}
                onClick={(e) => e.stopPropagation()}
                onChange={() => onToggleSelect(ev.id)}
              />
              <span className="lm-color-dot" style={{ background: ev.color }} />
              <button className="lm-event-row-time" onClick={(e) => { e.stopPropagation(); onSeek(ev.time) }} title="Ir al video">
                <Play size={12} /> {fmtTime(ev.time)}
              </button>
              <div className="lm-event-row-main">
                <span className="lm-event-row-label">
                  {ev.label}
                  {categoryOf(ev, panels) !== ev.label && <span className="lm-team-chip" title="Categoría del botón: el corte se cuenta en ella aunque tenga otro nombre">{categoryOf(ev, panels)}</span>}
                  {ev.team && <span className={`lm-team-chip lm-team-${ev.team}`}>{teamName(teams, ev.team)}</span>}
                  {ev.linkId && <Link2 size={11} className="lm-link-icon" title={ev.cloneOf ? 'Clon generado por otro botón' : 'Tiene jugadas clon enlazadas'} />}
                  {ev.span != null && <span className="lm-team-chip">{Math.round(ev.span)} s</span>}
                </span>
                {codes.length > 0 && (
                  <span className="lm-event-row-codes">
                    {codes.map((c) => <span key={c.key} className={`lm-code-chip ${c.option ? 'lm-code-chip-on' : 'lm-code-chip-empty'}`} style={c.color ? { background: c.color, color: textColorFor(c.color) } : undefined}>{c.option || 'sin codificar'}</span>)}
                  </span>
                )}
                {extras.length > 0 && <span className="lm-event-row-tags">{extras.join(' · ')}</span>}
                {ev.notes && <span className="lm-event-row-notes">“{ev.notes}”</span>}
              </div>
              <div className="lm-avatar-stack">
                {evPlayers.slice(0, 3).map((p) => <PlayerAvatar key={p.id} player={p} size={24} />)}
                {evPlayers.length > 3 && <span className="lm-avatar lm-avatar-num" style={{ width: 24, height: 24, fontSize: 10 }}>+{evPlayers.length - 3}</span>}
              </div>
              <button className="lm-icon-btn" onClick={(e) => { e.stopPropagation(); onLoop(ev) }} title="Repetir este corte en bucle"><Repeat size={13} /></button>
              <button className="lm-icon-btn" onClick={(e) => { e.stopPropagation(); onExport([{ name: ev.label, events: [ev] }]) }} title="Exportar este corte"><FileDown size={13} /></button>
              <button className="lm-icon-btn" onClick={(e) => { e.stopPropagation(); onEdit(ev) }}><Pencil size={13} /></button>
              <button className="lm-icon-btn lm-icon-btn-danger" onClick={(e) => { e.stopPropagation(); onDelete(ev.id) }}><Trash2 size={13} /></button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
