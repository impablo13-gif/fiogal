import { useMemo, useState } from 'react'
import { Crosshair, FileUp, Play, RefreshCw, X } from 'lucide-react'
import { fmtTimeInput, parseTimeInput } from '../model.js'
import {
  NPA_CATEGORIES, applyImport, describeMatch, extractEvents, parseNpaFile, planImport, resyncImported, rosterForMatch,
} from '../npaImport.js'

const STATUS = {
  nuevo: ['Nuevo', ''],
  existente: ['Ya importado', 'lm-badge'],
  fijado: ['Fijado a mano', 'lm-badge-anim'],
  'sin-sync': ['Sin sincronizar', 'lm-badge-warn'],
  fuera: ['Fuera del vídeo', 'lm-badge-warn'],
  duplicado: ['Casi duplicado', 'lm-badge-warn'],
}

const fmtClock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export default function NpaImportModal({ project, duration, getVideoTime, onSeek, onProjectChange, onClose }) {
  const [parsed, setParsed] = useState(null)
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [matchKey, setMatchKey] = useState('')
  const [cats, setCats] = useState(() => new Set(Object.keys(NPA_CATEGORIES)))
  const [pre, setPre] = useState(8)
  const [post, setPost] = useState(6)
  const [dedupe, setDedupe] = useState(0)
  const [message, setMessage] = useState('')

  async function handleFile(file) {
    setError(''); setMessage('')
    if (!file) return
    try {
      const result = parseNpaFile(await file.text())
      setParsed(result)
      setFileName(file.name)
      setMatchKey(result.matches[0].key)
    } catch (err) {
      setParsed(null)
      setError(err.message)
    }
  }

  const current = parsed?.matches.find((m) => m.key === matchKey)
  const roster = useMemo(() => (current ? rosterForMatch(parsed, current.key) : []), [parsed, current])
  const extracted = useMemo(() => (current ? extractEvents(current.match, current.key, roster) : { events: [], issues: [] }), [current, roster])
  const halves = useMemo(() => [...new Set(extracted.events.map((e) => e.half))].sort(), [extracted])
  const counts = useMemo(() => {
    const c = {}
    extracted.events.forEach((e) => { c[e.category] = (c[e.category] || 0) + 1 })
    return c
  }, [extracted])

  const rows = useMemo(
    () => (current ? planImport(project, current.key, extracted.events, { categories: cats, preRoll: pre, postRoll: post, dedupeNear: dedupe, duration }) : []),
    [project, current, extracted, cats, pre, post, dedupe, duration],
  )
  const importable = rows.filter((r) => ['nuevo', 'existente'].includes(r.status)).length
  const summary = rows.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] || 0) + 1 }), {})

  function setHalfStart(half, value) {
    onProjectChange((p) => ({ ...p, npaSync: { ...p.npaSync, halves: { ...p.npaSync.halves, [half]: { start: value } } } }))
  }

  function clearHalf(half) {
    onProjectChange((p) => {
      const halvesObj = { ...p.npaSync.halves }
      delete halvesObj[half]
      return { ...p, npaSync: { ...p.npaSync, halves: halvesObj } }
    })
  }

  function handleImport() {
    const { project: next, stats } = applyImport(project, current.key, rows)
    onProjectChange(() => next)
    setMessage(`Importación terminada: ${stats.added} añadidas, ${stats.updated} actualizadas, ${stats.unchanged} sin cambios, ${stats.skipped} omitidas.`)
  }

  function handleResync() {
    const { project: next, changed } = resyncImported(project, current.key, duration)
    onProjectChange(() => next)
    setMessage(`Recalculadas ${changed} jugada${changed === 1 ? '' : 's'} importada${changed === 1 ? '' : 's'} (las fijadas a mano no cambian).`)
  }

  function toggleCat(k) {
    setCats((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  }

  return (
    <div className="lm-modal-backdrop" onClick={onClose}>
      <div className="lm-modal lm-modal-xl" onClick={(e) => e.stopPropagation()}>
        <div className="lm-modal-header">
          <h2>Importar de NPA STATS</h2>
          <button className="lm-icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        <div className="lm-npa-step">
          <label className="lm-btn lm-btn-primary">
            <FileUp size={15} /> {fileName ? 'Cambiar archivo' : 'Elegir archivo de NPA STATS (.json)'}
            <input type="file" accept=".json,application/json" hidden onChange={(e) => handleFile(e.target.files?.[0])} />
          </label>
          {fileName && <span className="lm-tele-hint">{fileName}</span>}
          {error && <div className="lm-banner lm-banner-danger">{error}</div>}
          {!parsed && !error && (
            <p className="lm-tele-hint">
              Acepta la <strong>copia de seguridad</strong> de NPA STATS o la <strong>exportación de un partido</strong>.
              Usa la copia de seguridad para traer también pérdidas, recuperaciones, tiros y faltas: la exportación
              de partido solo incluye goles. Las <strong>fotos de los jugadores</strong> solo vienen en la copia de seguridad.
            </p>
          )}
        </div>

        {parsed && (
          <>
            {parsed.matches.length > 1 && (
              <label className="lm-event-field">
                Partido
                <select className="lm-select" value={matchKey} onChange={(e) => { setMatchKey(e.target.value); setMessage('') }}>
                  {parsed.matches.map((m) => <option key={m.key} value={m.key}>{describeMatch(m)}</option>)}
                </select>
              </label>
            )}

            {extracted.issues.length > 0 && (
              <div className="lm-banner lm-banner-warn">
                {extracted.issues.length} evento(s) descartado(s) por datos incompletos:
                <ul>{extracted.issues.slice(0, 4).map((i) => <li key={i}>{i}</li>)}</ul>
              </div>
            )}

            <div className="lm-npa-section">
              <h3>1 · Sincronización con el vídeo</h3>
              <p className="lm-tele-hint">
                NPA STATS guarda parte y reloj, no el instante del vídeo. Indica en qué segundo del vídeo
                empieza cada parte (cuando el reloj marca el inicio del juego). El reloj se detiene en las
                paradas, así que después puedes corregir la deriva fijando a mano alguna jugada
                ("Hora fijada a mano" al editarla) y pulsando "Recalcular".
              </p>
              {halves.map((h) => {
                const start = project.npaSync?.halves?.[h]?.start
                return (
                  <div key={h} className="lm-tele-row">
                    <strong>Parte {h}{h > 2 ? ' (prórroga)' : ''}</strong>
                    <input
                      key={start ?? 'x'}
                      className="lm-input lm-input-time"
                      placeholder="m:ss"
                      defaultValue={start != null ? fmtTimeInput(start) : ''}
                      onBlur={(e) => { const v = parseTimeInput(e.target.value); if (v != null) setHalfStart(h, v); else if (!e.target.value) clearHalf(h) }}
                      onKeyDown={(e) => e.key === 'Enter' && e.target.blur()}
                    />
                    <button className="lm-btn lm-btn-sm" onClick={() => setHalfStart(h, getVideoTime())} title="Usa el instante actual del vídeo">
                      <Crosshair size={12} /> Usar posición actual
                    </button>
                    {start != null && (
                      <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => onSeek(start)}><Play size={12} /> Ver</button>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="lm-npa-section">
              <h3>2 · Qué importar</h3>
              <div className="lm-tele-checks">
                {Object.entries(NPA_CATEGORIES).filter(([k]) => counts[k]).map(([k, c]) => (
                  <label key={k}>
                    <input type="checkbox" checked={cats.has(k)} onChange={() => toggleCat(k)} />
                    <span className="lm-color-dot" style={{ background: c.color }} /> {c.label} ({counts[k]})
                  </label>
                ))}
              </div>
              <div className="lm-tele-row">
                <label>Segundos antes <input className="lm-input lm-input-num" type="number" min={0} value={pre} onChange={(e) => setPre(Math.max(0, Number(e.target.value)))} /></label>
                <label>Segundos después <input className="lm-input lm-input-num" type="number" min={0} value={post} onChange={(e) => setPost(Math.max(0, Number(e.target.value)))} /></label>
                <label title="0 = desactivado">Casi duplicados (s) <input className="lm-input lm-input-num" type="number" min={0} value={dedupe} onChange={(e) => setDedupe(Math.max(0, Number(e.target.value)))} /></label>
              </div>
            </div>

            <div className="lm-npa-section">
              <h3>3 · Revisar</h3>
              <div className="lm-tele-hint">
                {Object.entries(summary).map(([k, n]) => `${n} ${STATUS[k][0].toLowerCase()}`).join(' · ') || 'Sin eventos'}
              </div>
              <div className="lm-npa-table">
                {rows.slice(0, 400).map((r) => (
                  <div key={r.ev.srcKey} className="lm-npa-row">
                    <span className={`lm-badge ${STATUS[r.status][1]}`} title={r.note}>{STATUS[r.status][0]}</span>
                    <span className="lm-npa-clock">P{r.ev.half} {fmtClock(r.ev.remaining)}</span>
                    <span className="lm-color-dot" style={{ background: NPA_CATEGORIES[r.ev.category].color }} />
                    <span className="lm-npa-cat">{NPA_CATEGORIES[r.ev.category].label}</span>
                    <span className="lm-npa-player">{r.ev.playerNumber != null ? `#${r.ev.playerNumber} ` : ''}{r.ev.playerName || ''}</span>
                    <span className="lm-npa-time">{r.time != null ? fmtTimeInput(r.time) : '—'}</span>
                    <button className="lm-icon-btn" disabled={r.time == null} onClick={() => onSeek(r.time)} title="Ver en el vídeo"><Play size={12} /></button>
                  </div>
                ))}
                {rows.length > 400 && <div className="lm-tele-hint">… y {rows.length - 400} más</div>}
              </div>
            </div>

            {message && <div className="lm-banner lm-banner-ok">{message}</div>}
            <div className="lm-modal-footer">
              <button className="lm-btn lm-btn-ghost" onClick={handleResync} title="Vuelve a calcular la hora de las jugadas ya importadas con la sincronización actual">
                <RefreshCw size={14} /> Recalcular importadas
              </button>
              <button className="lm-btn lm-btn-primary" disabled={importable === 0} onClick={handleImport}>
                Importar {importable} jugada{importable === 1 ? '' : 's'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
