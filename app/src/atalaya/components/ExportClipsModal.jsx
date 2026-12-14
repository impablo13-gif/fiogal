import { useMemo, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, FileText, Film, Files, FolderOpen, Image, X } from 'lucide-react'
import { defaultRootName, kindLabel, planExport, planWarnings, safeName, summarizePlan } from '../exportPlan.js'

const FORBIDDEN_HINT = '< > : " / \\ | ? *'
import { runPlan } from '../exportRun.js'
import { canPickFolder, createDownloadsSink, createFolderSink, createZipSink } from '../exportSinks.js'
import { openCutter, convertWebmToMp4 } from '../ffmpegClips.js'
import { canRecord, captureAnnotatedFrames, recordAnnotatedSegments } from '../exportAnnotated.js'
import { isVisible } from '../annotations.js'

const KIND_ICON = { clip: Film, joined: Film, index: FileText, frame: Image }

// Exportacion de jugadas: sirve para una jugada, la playlist actual, una lista
// generada o varias listas a la vez. `jobs` = [{ name, events }].
export default function ExportClipsModal({ project, videoFile, annotations, duration, jobs: allJobs, onClose }) {
  const jobs = useMemo(() => allJobs.filter((j) => j.events.length), [allJobs])
  const totalEvents = jobs.reduce((n, j) => n + j.events.length, 0)
  const single = jobs.length === 1 && jobs[0].events.length === 1
  const hasVideo = !!videoFile
  const srcExt = (videoFile?.name?.split('.').pop() || 'mp4').toLowerCase()
  const drawingsAny = annotations.length > 0

  const [exact, setExact] = useState(false) // corte exacto: recodifica (mp4), mas lento
  const [preset, setPreset] = useState('ultrafast') // velocidad de recodificacion del corte exacto
  const ext = exact ? 'mp4' : srcExt
  const [clips, setClips] = useState(true)
  const [joined, setJoined] = useState(false)
  const [merge, setMerge] = useState(false)
  const [annotated, setAnnotated] = useState(false)
  const [mp4, setMp4] = useState(false)
  const [index, setIndex] = useState(!single)
  const [frames, setFrames] = useState(false)
  const [delivery, setDelivery] = useState('zip')
  const [rootName, setRootName] = useState(() => defaultRootName(project.name, jobs))
  const [names, setNames] = useState({}) // nombres cambiados solo para esta exportacion {eventId: nombre}
  const [prog, setProg] = useState(null)
  const [result, setResult] = useState(null)
  const cancelRef = useRef(false)
  const folderOk = canPickFolder()

  const entries = useMemo(() => planExport({
    jobs, ext, clips, joined, merge, annotated: joined && annotated, mp4, index, frames, withVideo: hasVideo,
    hasDrawing: (ev) => annotations.some((a) => isVisible(a, ev.time)),
    panels: project.panels, players: project.players, teams: project.teams, duration, names,
  }), [names, jobs, ext, clips, joined, merge, annotated, mp4, index, frames, hasVideo, annotations, project.panels, project.players, project.teams, duration])
  const summary = summarizePlan(entries)
  const warnings = planWarnings(entries)
  const busy = !!prog
  const direct = entries.length === 1 // un solo archivo: se descarga tal cual, sin zip ni carpeta

  async function start() {
    if (!entries.length) return
    cancelRef.current = false
    let sink
    try {
      const folder = safeName(rootName, 'analisis')
      if (direct || delivery === 'files') sink = createDownloadsSink({})
      else if (delivery === 'folder') {
        let rootHandle
        try {
          rootHandle = await window.showDirectoryPicker({ id: 'longonoia-export', mode: 'readwrite' })
        } catch (err) {
          if (err?.name === 'AbortError') return
          throw err
        }
        sink = createFolderSink({ rootHandle, folderName: folder })
      } else {
        const JSZip = (await import('jszip')).default
        sink = createZipSink({ JSZip, zipName: `${folder}.zip` })
      }
      setResult(null)
      setProg({ done: 0, total: entries.length, text: 'Empezando…' })
      const setText = (text) => setProg((p) => (p ? { ...p, text } : p))
      const res = await runPlan({
        entries,
        sink,
        shouldCancel: () => cancelRef.current,
        onProgress: setProg,
        getCutter: () => openCutter(videoFile, setText, { exact, preset }),
        record: async ({ segments, mp4: toMp4 }) => {
          const webm = await recordAnnotatedSegments({ file: videoFile, annotations, segments, onProgress: setText })
          if (!toMp4) return webm
          try {
            return await convertWebmToMp4(webm, setText)
          } catch (err) {
            throw new Error('No se pudo convertir a MP4 (desmarca «Convertir a MP4» para obtener el WebM): ' + err.message)
          }
        },
        captureFrames: (times) => captureAnnotatedFrames({ file: videoFile, annotations, times, onProgress: setText }),
      })
      setResult(res)
    } catch (err) {
      setResult({ written: 0, failed: [{ path: '(exportación)', error: err?.message || String(err) }], cancelled: false, total: entries.length, where: '' })
    } finally {
      setProg(null)
    }
  }

  const title = single ? 'Exportar jugada' : jobs.length > 1 ? `Exportar ${jobs.length} listas` : 'Exportar lista'

  return (
    <div className="lm-modal-backdrop" onClick={busy ? undefined : onClose}>
      <div className="lm-modal lm-modal-wide lm-xp" onClick={(e) => e.stopPropagation()}>
        <div className="lm-modal-header">
          <h2><Download size={18} /> {title}</h2>
          <button className="lm-icon-btn" onClick={onClose} disabled={busy}><X size={18} /></button>
        </div>

        <div className="lm-xp-source">
          {jobs.length === 0 && 'No hay jugadas que exportar.'}
          {jobs.length === 1 && <><strong>{jobs[0].name}</strong> · {jobs[0].events.length} {jobs[0].events.length === 1 ? 'jugada' : 'jugadas'}</>}
          {jobs.length > 1 && <><strong>{jobs.length} listas</strong> · {totalEvents} jugadas en total ({jobs.map((j) => `${j.name} (${j.events.length})`).join(', ').slice(0, 220)})</>}
        </div>

        {!hasVideo && (
          <div className="lm-banner lm-banner-warn"><AlertTriangle size={14} /> No hay vídeo cargado: solo se puede exportar el índice (CSV). Vuelve a cargar el vídeo del partido para cortar clips.</div>
        )}

        <fieldset className="lm-xp-group" disabled={busy}>
          <legend>¿Qué archivos?</legend>
          <label className="lm-xp-opt">
            <input type="checkbox" checked={clips} disabled={!hasVideo} onChange={(e) => setClips(e.target.checked)} />
            <span><strong>{totalEvents === 1 ? 'El clip' : 'Clips separados'}</strong><small>{totalEvents === 1 ? 'Un archivo de vídeo con la jugada.' : 'Un archivo de vídeo por cada corte. El archivo se llama exactamente como el nombre del corte, sin añadir nada más.'}</small></span>
          </label>
          {totalEvents > 1 && (
            <label className="lm-xp-opt">
              <input type="checkbox" checked={joined} disabled={!hasVideo} onChange={(e) => setJoined(e.target.checked)} />
              <span><strong>Un vídeo común{jobs.length > 1 ? ' por lista' : ''}</strong><small>Todas las jugadas unidas en un único archivo, una detrás de otra.</small></span>
            </label>
          )}
          {joined && totalEvents > 1 && (
            <div className="lm-xp-sub">
              <label className="lm-tele-checks" title="Une los tramos que se solapan para no repetir metraje (queda en orden temporal, no en el de la lista)">
                <span><input type="checkbox" checked={merge} onChange={(e) => setMerge(e.target.checked)} /> Unir tramos solapados (orden temporal)</span>
              </label>
              <label className="lm-tele-checks" title={drawingsAny ? 'Se graba en tiempo real con los dibujos integrados' : 'No hay dibujos: se grabaría solo el vídeo'}>
                <span><input type="checkbox" checked={annotated} disabled={!canRecord()} onChange={(e) => setAnnotated(e.target.checked)} /> Con los dibujos integrados (se graba en tiempo real, WebM)</span>
              </label>
              {annotated && (
                <label className="lm-tele-checks">
                  <span><input type="checkbox" checked={mp4} onChange={(e) => setMp4(e.target.checked)} /> Convertir a MP4 (mucho más lento)</span>
                </label>
              )}
            </div>
          )}
          {hasVideo && (clips || joined) && (
            <label className="lm-xp-opt" title="Recodifica los cortes para que empiecen en el instante exacto (más lento)">
              <input type="checkbox" checked={exact} onChange={(e) => setExact(e.target.checked)} />
              <span><strong>Corte exacto (más lento)</strong><small>Empieza justo en el segundo marcado, no en el fotograma clave anterior. Recodifica a .mp4 (H.264).</small></span>
            </label>
          )}
          {hasVideo && (clips || joined) && exact && (
            <div className="lm-xp-sub">
              <label className="lm-tele-checks">
                <span>Velocidad de recodificación{' '}
                  <select className="lm-select" value={preset} onChange={(e) => setPreset(e.target.value)}>
                    <option value="ultrafast">Rápida (archivos más grandes)</option>
                    <option value="veryfast">Equilibrada (3 veces más lenta, archivos más pequeños)</option>
                  </select>
                </span>
              </label>
            </div>
          )}
          <label className="lm-xp-opt">
            <input type="checkbox" checked={index} onChange={(e) => setIndex(e.target.checked)} />
            <span><strong>Índice (.csv)</strong><small>Tabla con acción, subcategorías, fase, minuto, zona, portería, jugadores, notas y nombre del archivo. Se abre en Excel.</small></span>
          </label>
          {drawingsAny && (
            <label className="lm-xp-opt">
              <input type="checkbox" checked={frames} disabled={!hasVideo} onChange={(e) => setFrames(e.target.checked)} />
              <span><strong>Fotogramas con dibujos (.png)</strong><small>Una imagen por cada jugada que tenga dibujos visibles en su momento.</small></span>
            </label>
          )}
        </fieldset>

        {!direct && entries.length > 0 && (
          <fieldset className="lm-xp-group" disabled={busy}>
            <legend>¿Cómo entregarlo?</legend>
            <label className="lm-xp-opt">
              <input type="radio" name="delivery" checked={delivery === 'zip'} onChange={() => setDelivery('zip')} />
              <span><strong>Un solo .zip</strong><small>Una descarga con todo dentro{jobs.length > 1 ? ' (una carpeta por lista)' : ''}.</small></span>
            </label>
            <label className="lm-xp-opt">
              <input type="radio" name="delivery" checked={delivery === 'folder'} disabled={!folderOk} onChange={() => setDelivery('folder')} />
              <span><strong><FolderOpen size={13} /> En una carpeta de tu ordenador</strong><small>{folderOk ? 'Eliges dónde y se guardan los archivos sueltos, sin zip (se crea una subcarpeta con el nombre de abajo).' : 'Tu navegador no lo permite (funciona en Chrome o Edge).'}</small></span>
            </label>
            <label className="lm-xp-opt">
              <input type="radio" name="delivery" checked={delivery === 'files'} onChange={() => setDelivery('files')} />
              <span><strong><Files size={13} /> Descargas sueltas</strong><small>Cada archivo se descarga por separado. El navegador puede pedirte permiso para «descargas múltiples».</small></span>
            </label>
            {delivery !== 'files' && (
              <label className="lm-xp-name">
                <span>{delivery === 'zip' ? 'Nombre del .zip' : 'Nombre de la subcarpeta'}</span>
                <input className="lm-input" value={rootName} onChange={(e) => setRootName(e.target.value)} />
              </label>
            )}
          </fieldset>
        )}

        <div className="lm-xp-plan">
          <div className="lm-xp-plan-head">
            {entries.length === 0
              ? 'Marca qué quieres exportar.'
              : <>Se generará{summary.total === 1 ? '' : 'n'} <strong>{summary.total}</strong> archivo{summary.total === 1 ? '' : 's'}: {Object.entries(summary.count).map(([k, n]) => `${n} ${kindLabel(k, n)}`).join(' · ')}</>}
          </div>
          <ul className="lm-xp-files">
            {entries.map((e) => {
              const Icon = KIND_ICON[e.kind]
              const editable = (e.kind === 'clip' || e.kind === 'frame') && e.event
              const slash = e.path.lastIndexOf('/')
              const dot = e.path.lastIndexOf('.')
              const folder = e.path.slice(0, slash + 1)
              const stem = e.path.slice(slash + 1, dot)
              return (
                <li key={e.path} className={e.renamed || e.issue ? 'lm-xp-file-warn' : ''}>
                  <Icon size={12} />
                  {folder && <span className="lm-xp-folder">{folder}</span>}
                  {editable ? (
                    <input
                      className="lm-xp-name-input" aria-label="Nombre del archivo" disabled={busy}
                      value={names[e.event.id] ?? e.event.label}
                      onChange={(ev) => setNames((n) => ({ ...n, [e.event.id]: ev.target.value }))}
                      title="Cambia el nombre solo para esta exportación (el corte conserva el suyo)"
                    />
                  ) : <span className="lm-xp-file-name">{stem}</span>}
                  <span className="lm-xp-ext">{e.path.slice(dot)}</span>
                  {e.renamed && <em className="lm-xp-flag" title="Ya hay otro archivo con ese nombre en la exportación: se numera para no sobrescribirlo">se guardará como «{stem}»</em>}
                  {e.issue && !e.renamed && <em className="lm-xp-flag" title="El sistema operativo no admite algunos caracteres en nombres de archivo">{e.issue}: «{stem}»</em>}
                </li>
              )
            })}
          </ul>
          {(warnings.renamed.length > 0 || warnings.adjusted.length > 0) && (
            <div className="lm-banner lm-banner-warn lm-xp-warn">
              <AlertTriangle size={14} />
              <span>
                {warnings.renamed.length > 0 && <>{warnings.renamed.length} archivo{warnings.renamed.length === 1 ? '' : 's'} comparte{warnings.renamed.length === 1 ? '' : 'n'} nombre con otro: para no sobrescribir nada se añade « (2)», « (3)»… al repetido. Si prefieres otro nombre, edítalo arriba. </>}
                {warnings.adjusted.length > 0 && <>{warnings.adjusted.length} nombre{warnings.adjusted.length === 1 ? '' : 's'} se ajusta{warnings.adjusted.length === 1 ? '' : 'n'} por caracteres que el sistema no admite ({FORBIDDEN_HINT}).</>}
              </span>
            </div>
          )}
          {hasVideo && (clips || joined) && (
            <small className="lm-xp-hint">{exact
              ? 'Corte exacto: cada clip se recodifica (H.264 + AAC, .mp4) y empieza justo donde marcaste. Es lento: en el navegador, a 1080p, unos 2 s de espera por cada segundo de vídeo en «Rápida» (medido en el equipo de pruebas; depende del ordenador).'
              : 'Los cortes se hacen sin recodificar (rápido, sin pérdida): empiezan en el fotograma clave anterior al inicio, así que pueden arrancar un instante antes.'}</small>
          )}
        </div>

        {busy && (
          <div className="lm-xp-progress">
            <div className="lm-xp-bar"><div style={{ width: `${(prog.done / Math.max(1, prog.total)) * 100}%` }} /></div>
            <div className="lm-progress">{prog.done}/{prog.total} · {prog.text} · no cambies de pestaña</div>
          </div>
        )}

        {result && (
          <div className={`lm-xp-result ${result.failed.length || result.cancelled ? 'lm-xp-result-warn' : 'lm-xp-result-ok'}`}>
            {result.cancelled
              ? <><AlertTriangle size={14} /> Exportación cancelada.</>
              : result.written > 0
                ? <><CheckCircle2 size={14} /> {result.written} de {result.total} archivos exportados en {result.where}.</>
                : <><AlertTriangle size={14} /> No se pudo exportar nada.</>}
            {result.failed.length > 0 && (
              <ul>{result.failed.map((f) => <li key={f.path}><strong>{f.path}</strong>: {f.error}</li>)}</ul>
            )}
          </div>
        )}

        <div className="lm-modal-footer">
          <button className="lm-btn lm-btn-ghost" onClick={busy ? () => { cancelRef.current = true } : onClose}>
            {busy ? 'Cancelar' : result ? 'Cerrar' : 'Cancelar'}
          </button>
          <button className="lm-btn lm-btn-primary" disabled={busy || !entries.length} onClick={start}>
            <Download size={14} /> {direct ? 'Descargar archivo' : delivery === 'folder' ? 'Elegir carpeta y exportar' : delivery === 'files' ? 'Descargar archivos' : 'Exportar .zip'}
          </button>
        </div>
      </div>
    </div>
  )
}
