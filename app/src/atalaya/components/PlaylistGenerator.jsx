import { useMemo, useState } from 'react'
import { FileDown, ListVideo, Save, Trash2, Wand2 } from 'lucide-react'
import PitchZonePicker from './PitchZonePicker.jsx'
import PlayerAvatar from './PlayerAvatar.jsx'
import { DIMENSIONS, eventsFor, groupsFor, playlistName } from '../playlists.js'

// Genera listas de reproduccion por acciones, fases del juego, jugadores o
// zona del campo (18 zonas). "Cargar" las pone como playlist actual (lista
// para reproducir o exportar); "Guardar" conserva el criterio como lista
// dinamica que siempre refleja las jugadas actuales.
export default function PlaylistGenerator({ events, panels, players, teams, playlists, onLoad, onSave, onDeleteSaved, onExport }) {
  const [dim, setDim] = useState('action')
  const [zone, setZone] = useState(null)
  const [picked, setPicked] = useState([]) // listas guardadas marcadas para exportar
  const ctx = useMemo(() => ({ panels, players, teams }), [panels, players, teams])
  const groups = useMemo(() => groupsFor(dim, events, ctx), [dim, events, ctx])
  const zoneCounts = useMemo(
    () => Object.fromEntries(groupsFor('zone', events, ctx).map((g) => [Number(g.value), g.count])),
    [events, ctx],
  )
  const idsOf = (criteria) => eventsFor(criteria, events, ctx).map((e) => e.id)
  const exists = (c) => playlists.some((p) => p.criteria.dim === c.dim && p.criteria.value === c.value)
  const jobOf = (criteria, name) => ({ name, events: eventsFor(criteria, events, ctx) })
  const exportGroup = (value, label) => onExport([jobOf({ dim, value }, playlistName({ dim, value, label }, ctx))])
  const savedToExport = playlists.filter((p) => picked.includes(p.id))
  const exportSaved = (list) => onExport(list.map((p) => jobOf(p.criteria, p.name)))

  return (
    <div className="lm-gen">
      <div className="lm-gen-head"><Wand2 size={14} /> <strong>Generar listas de reproducción</strong></div>
      <div className="lm-gen-tabs">
        {DIMENSIONS.map((d) => (
          <button key={d.id} className={`lm-tab ${dim === d.id ? 'lm-tab-active' : ''}`} onClick={() => setDim(d.id)}>{d.label}</button>
        ))}
      </div>

      {events.length === 0 && <div className="lm-dashboard-empty">Etiqueta o importa jugadas para generar listas.</div>}

      {dim === 'zone' && events.length > 0 && (
        <div className="lm-gen-zone">
          <PitchZonePicker selectable counts={zoneCounts} selectedZone={zone} onSelectZone={setZone} />
          <span className="lm-tele-hint">Toca una zona (el número es la cantidad de cortes). Los cortes importados de NPA STATS solo conocen su tercio y cuentan en las dos zonas de ese tercio.</span>
          {zone && (
            <GroupRow
              label={playlistName({ dim: 'zone', value: String(zone) }, ctx)}
              count={zoneCounts[zone] || 0}
              saved={exists({ dim: 'zone', value: String(zone) })}
              onLoad={() => onLoad(idsOf({ dim: 'zone', value: String(zone) }), playlistName({ dim: 'zone', value: String(zone) }, ctx))}
              onSave={() => onSave([{ dim: 'zone', value: String(zone) }])}
              onExport={() => exportGroup(String(zone))}
            />
          )}
        </div>
      )}

      {dim === 'code' && <div className="lm-tele-hint">Subcategorías de tus botones (p. ej. Tiro › Fuera). «sin codificar» = jugadas de ese botón a las que aún no les has puesto subcategoría.</div>}

      {dim !== 'zone' && groups.length > 0 && (
        <>
          <div className="lm-gen-list">
            {groups.map((g) => (
              <GroupRow
                key={g.value}
                label={g.label}
                count={g.count}
                color={g.color}
                player={g.player}
                saved={exists({ dim, value: g.value })}
                onLoad={() => onLoad(idsOf({ dim, value: g.value }), playlistName({ dim, value: g.value }, ctx))}
                onSave={() => onSave([{ dim, value: g.value, label: g.label }])}
                onExport={() => exportGroup(g.value, g.label)}
              />
            ))}
          </div>
          <div className="lm-gen-bulk">
            <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => onSave(groups.map((g) => ({ dim, value: g.value, label: g.label })))}>
              <Save size={12} /> Crear todas las listas de «{DIMENSIONS.find((d) => d.id === dim).label}» ({groups.length})
            </button>
            <button className="lm-btn lm-btn-sm" onClick={() => onExport(groups.map((g) => jobOf({ dim, value: g.value }, playlistName({ dim, value: g.value, label: g.label }, ctx))))}
              title="Exporta todas estas listas de una vez: una carpeta por lista">
              <FileDown size={12} /> Exportar las {groups.length} listas…
            </button>
          </div>
        </>
      )}

      {playlists.length > 0 && (
        <div className="lm-gen-saved">
          <strong>Listas guardadas ({playlists.length})</strong>
          {playlists.map((p) => {
            const ids = idsOf(p.criteria)
            return (
              <div key={p.id} className="lm-gen-row">
                <input type="checkbox" checked={picked.includes(p.id)} title="Marcar para exportar varias a la vez"
                  onChange={() => setPicked((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]))} />
                <span className="lm-gen-label">{p.name}</span>
                <span className="lm-badge">{ids.length}</span>
                <button className="lm-icon-btn" disabled={!ids.length} onClick={() => onLoad(ids, p.name)} title="Cargar como playlist actual"><ListVideo size={13} /></button>
                <button className="lm-icon-btn" disabled={!ids.length} onClick={() => exportSaved([p])} title="Exportar esta lista"><FileDown size={13} /></button>
                <button className="lm-icon-btn lm-icon-btn-danger" onClick={() => onDeleteSaved(p.id)}><Trash2 size={13} /></button>
              </div>
            )
          })}
          <button className="lm-btn lm-btn-sm" onClick={() => exportSaved(savedToExport.length ? savedToExport : playlists)}
            title="Una carpeta por lista, con sus clips, su vídeo común o su índice">
            <FileDown size={12} /> Exportar {savedToExport.length ? `las ${savedToExport.length} marcadas` : `todas (${playlists.length})`}…
          </button>
        </div>
      )}
    </div>
  )
}

function GroupRow({ label, count, color, player, saved, onLoad, onSave, onExport }) {
  return (
    <div className="lm-gen-row">
      {player ? <PlayerAvatar player={player} size={24} /> : color ? <span className="lm-color-dot" style={{ background: color }} /> : null}
      <span className="lm-gen-label">{label}</span>
      <span className="lm-badge">{count}</span>
      <button className="lm-btn lm-btn-sm" onClick={onLoad}>Cargar</button>
      <button className="lm-icon-btn" onClick={onExport} title="Exportar esta lista"><FileDown size={13} /></button>
      <button className="lm-icon-btn" disabled={saved} onClick={onSave} title={saved ? 'Ya guardada' : 'Guardar como lista'}><Save size={13} /></button>
    </div>
  )
}
