import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, FileUp, Users, X } from 'lucide-react'
import PlayerAvatar from './PlayerAvatar.jsx'
import { applyRosterImport, parseRosterFile, planRosterImport, positionLabel } from '../rosterImport.js'

const STATUS = {
  nuevo: { label: 'Nuevo', tone: 'ok' },
  igual: { label: 'Ya está', tone: 'muted' },
  actualizar: { label: 'Datos nuevos', tone: 'info' },
  conflicto: { label: 'Conflicto', tone: 'warn' },
  error: { label: 'Error', tone: 'bad' },
  repetido: { label: 'Repetido', tone: 'bad' },
}

// Acciones que ofrece cada estado
const ACTIONS = {
  nuevo: [['añadir', 'Añadir'], ['omitir', 'Omitir']],
  actualizar: [['completar', 'Completar lo vacío'], ['sobrescribir', 'Sobrescribir'], ['omitir', 'Omitir']],
  conflicto: [['omitir', 'Omitir'], ['sobrescribir', 'Sustituir al existente'], ['añadir', 'Añadir aparte']],
}

// Importa la plantilla de jugadores desde un archivo (copia de NPA STATS, JSON o CSV).
// No modifica nada hasta pulsar «Importar»; cancelar no deja rastro.
export default function RosterImportModal({ players, onApply, onClose }) {
  const [parsed, setParsed] = useState(null)
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [teamId, setTeamId] = useState('')
  const [choices, setChoices] = useState({}) // {clave de fila: accion elegida}
  const [done, setDone] = useState(null)

  async function handleFile(file) {
    setError(''); setDone(null); setChoices({})
    if (!file) return
    try {
      const result = parseRosterFile(await file.text(), file.name)
      setParsed(result)
      setFileName(file.name)
      setTeamId(result.teams[0].id)
    } catch (err) {
      setParsed(null)
      setError(err.message)
    }
  }

  const team = parsed?.teams.find((t) => t.id === teamId)
  const baseRows = useMemo(() => (team ? planRosterImport(players, team.players) : []), [team, players])
  const rows = baseRows.map((r, i) => ({ ...r, key: i, action: choices[i] ?? r.action }))
  const count = (status) => rows.filter((r) => r.status === status).length
  const willChange = rows.filter((r) => r.action !== 'omitir' && r.status !== 'igual' && r.status !== 'error' && r.status !== 'repetido')
  const overwrites = willChange.filter((r) => r.action === 'sobrescribir').length

  function run() {
    const res = applyRosterImport(players, rows)
    onApply(res.players)
    setDone(res.stats)
  }

  return (
    <div className="lm-modal-backdrop" onClick={(e) => { e.stopPropagation(); onClose() }}>
      <div className="lm-modal lm-modal-wide lm-ri" onClick={(e) => e.stopPropagation()}>
        <div className="lm-modal-header">
          <h2><Users size={18} /> Importar plantilla</h2>
          <button className="lm-icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>

        {done ? (
          <div className="lm-ri-done">
            <CheckCircle2 size={22} />
            <div>
              <strong>Plantilla importada</strong>
              <p>
                {done.added} jugador{done.added === 1 ? '' : 'es'} añadido{done.added === 1 ? '' : 's'}
                {done.completed > 0 && <> · {done.completed} completado{done.completed === 1 ? '' : 's'}</>}
                {done.overwritten > 0 && <> · {done.overwritten} sobrescrito{done.overwritten === 1 ? '' : 's'}</>}
                {done.skipped > 0 && <> · {done.skipped} sin cambios</>}.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="lm-ri-pick">
              <label className="lm-btn lm-btn-primary lm-ri-file">
                <FileUp size={14} /> {parsed ? 'Elegir otro archivo' : 'Elegir archivo…'}
                <input type="file" accept=".json,.csv,.tsv,.txt,application/json,text/csv" hidden onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = '' }} />
              </label>
              <span className="lm-ri-hint">
                {parsed ? <>{fileName}</> : <>Copia de seguridad de NPA STATS (<code>.json</code>), lista JSON de jugadores o CSV con cabecera (Nº; Nombre; Posición). No hay conexión directa con NPA STATS: se lee el archivo que exportes de allí.</>}
              </span>
            </div>

            {error && <div className="lm-banner lm-banner-warn"><AlertTriangle size={14} /> {error}</div>}

            {parsed && parsed.teams.length > 1 && (
              <label className="lm-ri-team">
                <span>Equipo del archivo</span>
                <select className="lm-select" value={teamId} onChange={(e) => { setTeamId(e.target.value); setChoices({}) }}>
                  {parsed.teams.map((t) => <option key={t.id} value={t.id}>{t.name}{t.subtitle ? ` — ${t.subtitle}` : ''} ({t.players.length})</option>)}
                </select>
              </label>
            )}

            {team && (
              <>
                <div className="lm-ri-summary">
                  {['nuevo', 'actualizar', 'conflicto', 'igual', 'error', 'repetido'].filter(count).map((s) => (
                    <span key={s} className={`lm-ri-pill lm-ri-${STATUS[s].tone}`}>{count(s)} {STATUS[s].label.toLowerCase()}</span>
                  ))}
                </div>
                <div className="lm-ri-table" role="table">
                  {rows.map((r) => {
                    const st = STATUS[r.status]
                    const opts = ACTIONS[r.status]
                    return (
                      <div key={r.key} className={`lm-ri-row lm-ri-row-${st.tone}`} role="row">
                        <PlayerAvatar player={{ name: r.inc.name || '?', photo: r.inc.photo }} size={30} />
                        <span className="lm-ri-num">{r.inc.number || '—'}</span>
                        <span className="lm-ri-name">
                          {r.inc.name || <em>sin nombre</em>}
                          {r.inc.position && <small>{positionLabel(r.inc.position)}</small>}
                          {r.problems.length > 0 && <small className="lm-ri-problem">{r.problems.join(' · ')}</small>}
                          {r.status === 'actualizar' && r.changes.length > 0 && <small>Trae: {r.changes.map((f) => ({ name: 'nombre', number: 'dorsal', position: 'posición', photo: 'foto' }[f])).join(', ')}</small>}
                        </span>
                        <span className={`lm-ri-pill lm-ri-${st.tone}`}>{st.label}</span>
                        {opts ? (
                          <select className="lm-select lm-ri-action" value={r.action} aria-label={`Qué hacer con ${r.inc.name}`} onChange={(e) => setChoices((c) => ({ ...c, [r.key]: e.target.value }))}>
                            {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                          </select>
                        ) : <span className="lm-ri-action lm-ri-none">—</span>}
                      </div>
                    )
                  })}
                  {rows.length === 0 && <div className="lm-dashboard-empty">Este archivo no trae jugadores.</div>}
                </div>
                {overwrites > 0 && (
                  <div className="lm-banner lm-banner-warn"><AlertTriangle size={14} /> {overwrites} jugador{overwrites === 1 ? '' : 'es'} se sobrescribirá{overwrites === 1 ? '' : 'n'} con los datos del archivo. Lo que el archivo no trae (por ejemplo la foto) no se borra.</div>
                )}
              </>
            )}
          </>
        )}

        <div className="lm-modal-footer">
          <button className="lm-btn lm-btn-ghost" onClick={onClose}>{done ? 'Cerrar' : 'Cancelar'}</button>
          {!done && (
            <button className="lm-btn lm-btn-primary" disabled={!willChange.length} onClick={run}>
              <CheckCircle2 size={14} /> {willChange.length ? `Importar ${willChange.length} jugador${willChange.length === 1 ? '' : 'es'}` : 'Nada que importar'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
