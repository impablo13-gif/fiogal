import { useRef, useState } from 'react'
import { Film, FolderOpen, Plus, Trash2 } from 'lucide-react'
import { fmtTime } from '../model.js'

export default function ProjectSetup({ projects, onCreate, onOpen, onDelete, onImport }) {
  const [name, setName] = useState('')
  const fileInputRef = useRef(null)
  const [pendingFile, setPendingFile] = useState(null)

  function handlePickFile(e) {
    const file = e.target.files?.[0]
    if (file) setPendingFile(file)
  }

  function handleCreate() {
    if (!pendingFile) return
    const finalName = name.trim() || pendingFile.name.replace(/\.[^.]+$/, '')
    onCreate(finalName, pendingFile)
  }

  return (
    <div className="lm-setup">
      <div className="lm-setup-card">
        <p style={{ margin: '0 0 8px' }}><a href="./" style={{ color: 'var(--mint-500)' }}>← Volver a FíoGal</a></p>
        <h1 className="lm-setup-title">Análisis de vídeo</h1>
        <p className="lm-setup-subtitle">
          Analisis de video post-partido: etiqueta jugadas con paneles configurables,
          revisa la linea de tiempo y exporta clips.
        </p>
        <div role="note" style={{ border: '1px solid var(--line)', borderLeft: '4px solid var(--danger-500)', borderRadius: 8, padding: '10px 12px', margin: '0 0 14px', fontSize: 13, color: 'var(--text-300)' }}>
          <b>Privacidad (jugadores menores).</b> El vídeo y el análisis se guardan <b>solo en este navegador</b>: no se suben a ningún servidor.
          No subas el vídeo a servicios externos sin autorización. Las <b>fotos de jugadores están desactivadas</b>: trabaja por <b>dorsal</b>
          (si pones nombres, quedan en este navegador y en las copias que exportes). El vídeo exportado con rostros de menores necesita
          consentimiento de imagen vigente.
        </div>

        <div className="lm-setup-new">
          <h2>Nuevo analisis</h2>
          <label className="lm-file-drop" htmlFor="lm-video-input">
            <Film size={28} />
            <span>{pendingFile ? pendingFile.name : 'Elegir video del partido (post-partido, no en directo)'}</span>
          </label>
          <input
            id="lm-video-input"
            ref={fileInputRef}
            type="file"
            accept="video/*"
            onChange={handlePickFile}
            hidden
          />
          <input
            className="lm-input"
            placeholder="Nombre del partido (ej. Mi equipo vs Rival)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button className="lm-btn lm-btn-primary" disabled={!pendingFile} onClick={handleCreate}>
            <Plus size={16} /> Crear analisis
          </button>
        </div>

        <div className="lm-setup-list">
          <label className="lm-btn lm-btn-ghost">
            <FolderOpen size={15} /> Importar copia de un análisis (.json)
            <input type="file" accept=".json,application/json" hidden onChange={(e) => { onImport(e.target.files?.[0]); e.target.value = '' }} />
          </label>
        </div>

        {projects.length > 0 && (
          <div className="lm-setup-list">
            <h2>Analisis guardados</h2>
            {projects.map((p) => (
              <div key={p.id} className="lm-setup-row">
                <button className="lm-setup-row-open" onClick={() => onOpen(p.id)}>
                  <FolderOpen size={18} />
                  <span className="lm-setup-row-name">{p.name}</span>
                  <span className="lm-setup-row-meta">
                    {p.events?.length || 0} jugadas · {fmtTime(p.videoDuration || 0)}
                  </span>
                </button>
                <button
                  className="lm-icon-btn lm-icon-btn-danger"
                  title="Borrar"
                  onClick={() => onDelete(p.id)}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
