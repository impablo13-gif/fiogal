import { FileArchive, FileJson, FileSpreadsheet, ListVideo, X } from 'lucide-react'
import { eventPlayerIds, eventZoneLabel, fmtTime, sanitizeFileName } from '../model.js'
import { phaseOf } from '../playlists.js'
import { buildIndexCsv } from '../exportPlan.js'
import { buildProjectBackup } from '../projectBackup.js'

function download(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function ExportModal({ project, onClose, onExportClips, onExportLists }) {
  function exportJson() {
    const data = {
      partido: project.name,
      duracion: project.videoDuration,
      jugadas: project.events.map((e) => ({
        etiqueta: e.label,
        panel: project.panels.find((p) => p.id === e.panelId)?.name || '',
        tiempo: e.time,
        tiempoTexto: fmtTime(e.time),
        fase: phaseOf(e, project.panels),
        etiquetas: e.tags,
        zona: e.zone,
        zonaEtiqueta: eventZoneLabel(e),
        jugadores: eventPlayerIds(e).map((id) => project.players.find((p) => p.id === id)).filter(Boolean).map((p) => ({ dorsal: p.number, nombre: p.name })),
        origen: e.source ? { sistema: 'NPA STATS', parte: e.source.half, relojRestante: e.source.remaining } : null,
        notas: e.notes,
      })),
    }
    download(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      `${sanitizeFileName(project.name)}.json`,
    )
  }

  function exportBackup() {
    download(
      new Blob([JSON.stringify(buildProjectBackup(project))], { type: 'application/json' }),
      `${sanitizeFileName(project.name)}_copia.json`,
    )
  }

  function exportCsv() {
    const events = [...project.events].sort((x, y) => x.time - y.time)
    const csv = buildIndexCsv(events, { panels: project.panels, players: project.players, teams: project.teams, duration: project.videoDuration })
    download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${sanitizeFileName(project.name)}.csv`)
  }

  return (
    <div className="lm-modal-backdrop" onClick={onClose}>
      <div className="lm-modal" onClick={(e) => e.stopPropagation()}>
        <div className="lm-modal-header">
          <h2>Exportar analisis</h2>
          <button className="lm-icon-btn" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="lm-export-options">
          <button className="lm-btn lm-btn-ghost" onClick={exportJson}>
            <FileJson size={16} /> Datos del informe (.json)
          </button>
          <button className="lm-btn lm-btn-ghost" onClick={exportCsv}>
            <FileSpreadsheet size={16} /> Datos del informe (.csv)
          </button>
          <button className="lm-btn lm-btn-ghost" onClick={exportBackup} title="Jugadas, dibujos, jugadores y sincronización (sin el vídeo). Se puede importar desde la pantalla inicial.">
            <FileJson size={16} /> Copia del análisis (sin vídeo)
          </button>
          <button className="lm-btn lm-btn-primary" disabled={project.events.length === 0} onClick={onExportClips}>
            <FileArchive size={16} /> Clips y vídeos de las jugadas…
          </button>
          <button className="lm-btn lm-btn-primary" disabled={project.playlists.length === 0} onClick={onExportLists}
            title="Una carpeta por lista guardada, con sus clips, su vídeo común o su índice">
            <ListVideo size={16} /> Listas de reproducción guardadas ({project.playlists.length})…
          </button>
        </div>
      </div>
    </div>
  )
}
