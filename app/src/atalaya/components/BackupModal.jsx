import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Download, FolderOpen, History, RotateCcw, ShieldCheck, X } from 'lucide-react'
import { buildProjectBackup } from '../projectBackup.js'
import { backupFileName } from '../autoBackup.js'
import { listSnapshots, loadSnapshot, storageInfo } from '../storage.js'

const fmtDate = (ms) => new Date(ms).toLocaleString('es-ES', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

function downloadJson(project) {
  const blob = new Blob([JSON.stringify(buildProjectBackup(project), null, 1)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = backupFileName(project)
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function BackupModal({ project, backup, onRestore, onClose }) {
  const [snaps, setSnaps] = useState(null)
  const [msg, setMsg] = useState(null)
  const info = storageInfo()
  const { folder, status, indicator } = backup

  const refresh = () => listSnapshots(project.id).then(setSnaps).catch(() => setSnaps([]))
  useEffect(() => { refresh() }, [project.id, status.lastSnapshotAt])

  async function run(fn, okText) {
    setMsg(null)
    try {
      await fn()
      if (okText) setMsg({ ok: true, text: okText })
    } catch (err) {
      setMsg({ ok: false, text: err?.message || String(err) })
    }
  }

  async function restore(key) {
    const snap = await loadSnapshot(key)
    if (!snap) { setMsg({ ok: false, text: 'No se pudo leer esa versión.' }); return }
    if (!window.confirm('¿Volver a esta versión? Se guarda antes una copia del estado actual, así que no se pierde nada.')) return
    onRestore(snap)
  }

  return (
    <div className="lm-modal-backdrop" onClick={onClose}>
      <div className="lm-modal lm-modal-wide lm-bk" onClick={(e) => e.stopPropagation()}>
        <div className="lm-modal-header">
          <h2><ShieldCheck size={18} /> Copias de seguridad</h2>
          <button className="lm-icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        <p className="lm-bk-lead">
          Tu análisis se guarda solo en este navegador ({info.backend}{info.usingIdb ? ', sin el límite de 5 MB' : ''}).
          Si el navegador limpia sus datos, se pierde. Por eso hay tres capas de copia:
        </p>

        <fieldset className="lm-xp-group">
          <legend>1 · Archivo en una carpeta de tu ordenador (la que sobrevive de verdad)</legend>
          {!backup.canUseFolder && <div className="lm-banner lm-banner-warn"><AlertTriangle size={14} /> Tu navegador no permite elegir carpeta (funciona en Chrome o Edge). Usa «Descargar copia».</div>}
          {backup.canUseFolder && (
            <>
              <div className="lm-bk-row">
                <span className={`lm-bk-dot lm-bk-${indicator.kind}`} />
                <span>
                  {folder ? <>Carpeta: <strong>{folder.name}</strong> · {indicator.text}</> : 'Sin carpeta elegida: no se hace copia automática en el ordenador.'}
                  {status.lastFolderAt && <> · última: {fmtDate(status.lastFolderAt)}</>}
                </span>
              </div>
              <small className="lm-xp-hint">Se escribe un único archivo .json por análisis, como mucho cada minuto, mientras trabajas. Se recupera con «Importar copia» en la pantalla de análisis.</small>
              <div className="lm-bk-actions">
                <button className="lm-btn lm-btn-primary" onClick={() => run(() => backup.chooseFolder(project), 'Carpeta elegida y copia hecha.')}>
                  <FolderOpen size={14} /> {folder ? 'Cambiar carpeta…' : 'Elegir carpeta…'}
                </button>
                {folder && folder.permission !== 'granted' && (
                  <button className="lm-btn" onClick={() => run(() => backup.reactivate(), 'Copia en carpeta reactivada.')}>Reactivar permiso</button>
                )}
                {folder && <button className="lm-btn" onClick={() => run(async () => { if (!(await backup.flushFolder(project))) throw new Error('No se pudo escribir en la carpeta (¿permiso?)') }, 'Copia hecha ahora.')}>Copiar ahora</button>}
                {folder && <button className="lm-btn lm-btn-ghost" onClick={() => run(() => backup.forgetFolder(), 'Carpeta olvidada.')}>Dejar de usar</button>}
              </div>
            </>
          )}
        </fieldset>

        <fieldset className="lm-xp-group">
          <legend>2 · Descargar una copia ahora</legend>
          <div className="lm-bk-actions">
            <button className="lm-btn" onClick={() => downloadJson(project)}><Download size={14} /> Descargar copia (.json)</button>
          </div>
          <small className="lm-xp-hint">Sin el vídeo (ya lo tienes en tu equipo). Sirve también para llevar el análisis a otro ordenador.</small>
        </fieldset>

        <fieldset className="lm-xp-group">
          <legend><History size={13} /> 3 · Versiones guardadas en el navegador</legend>
          <small className="lm-xp-hint">Se guarda una cada 10 minutos de trabajo (las últimas 12). Sirven para volver atrás si algo sale mal; no protegen de que el navegador borre sus datos.</small>
          <div className="lm-bk-actions">
            <button className="lm-btn" onClick={() => run(() => backup.snapshotNow(project).then(refresh), 'Versión guardada.')}>Guardar versión ahora</button>
          </div>
          <ul className="lm-bk-list">
            {snaps === null && <li>Cargando…</li>}
            {snaps && snaps.length === 0 && <li>Todavía no hay versiones de este análisis.</li>}
            {snaps && snaps.map((s) => (
              <li key={s.key}>
                <span>{fmtDate(s.savedAt)} · {s.events} jugadas</span>
                <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => restore(s.key)}><RotateCcw size={12} /> Restaurar</button>
              </li>
            ))}
          </ul>
        </fieldset>

        {msg && (
          <div className={`lm-xp-result ${msg.ok ? 'lm-xp-result-ok' : 'lm-xp-result-warn'}`}>
            {msg.ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />} {msg.text}
          </div>
        )}
        {info.migrated > 0 && <small className="lm-xp-hint">Se pasaron {info.migrated} análisis antiguos al almacenamiento nuevo.</small>}
        {info.kept && <div className="lm-banner lm-banner-warn"><AlertTriangle size={14} /> No se pudo completar el traslado de análisis antiguos ({info.error}); siguen intactos donde estaban.</div>}

        <div className="lm-modal-footer">
          <button className="lm-btn lm-btn-primary" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  )
}
