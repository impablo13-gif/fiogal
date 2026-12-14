import { useState } from 'react'
import { Camera, Plus, Trash2, Users, X } from 'lucide-react'
import PlayerAvatar from './PlayerAvatar.jsx'
import RosterImportModal from './RosterImportModal.jsx'
import { FOTOS_PERMITIDAS } from '../privacidad.js'
import { createPlayer } from '../model.js'

export default function RosterEditor({ players, onChange, onClose }) {
  const [name, setName] = useState('')
  const [number, setNumber] = useState('')
  const [importing, setImporting] = useState(false)

  function addPlayer() {
    if (!name.trim()) return
    onChange([...players, createPlayer(name.trim(), number.trim())])
    setName('')
    setNumber('')
  }

  function updatePlayer(id, patch) {
    onChange(players.map((p) => (p.id === id ? { ...p, ...patch } : p)))
  }

  function removePlayer(id) {
    onChange(players.filter((p) => p.id !== id))
  }

  // Reduce la foto a 160 px (JPEG) para no llenar el almacenamiento del navegador
  function setPhoto(id, file) {
    if (!file) return
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const s = Math.min(1, 160 / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * s)
      c.height = Math.round(img.height * s)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      updatePlayer(id, { photo: c.toDataURL('image/jpeg', 0.82) })
      URL.revokeObjectURL(url)
    }
    img.src = url
  }

  const sorted = [...players].sort((a, b) => (Number(a.number) || 99) - (Number(b.number) || 99))

  return (
    <div className="lm-modal-backdrop" onClick={onClose}>
      <div className="lm-modal" onClick={(e) => e.stopPropagation()}>
        <div className="lm-modal-header">
          <h2>Jugadores</h2>
          <button className="lm-btn lm-btn-sm lm-btn-ghost" onClick={() => setImporting(true)} title="Importa la plantilla desde un archivo de NPA STATS (copia de seguridad .json), una lista JSON o un CSV"><Users size={13} /> Importar plantilla</button>
          <button className="lm-icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        <div className="lm-roster-add">
          <input
            className="lm-input lm-input-num"
            placeholder="Nº"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
          />
          <input
            className="lm-input"
            placeholder="Nombre del jugador"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addPlayer()}
          />
          <button className="lm-btn lm-btn-primary" onClick={addPlayer}>
            <Plus size={14} /> Añadir
          </button>
        </div>

        <div className="lm-roster-list">
          {sorted.length === 0 && <div className="lm-dashboard-empty">Sin jugadores todavia. Añade la plantilla arriba.</div>}
          {sorted.map((p) => (
            <div key={p.id} className="lm-roster-row">
              <label className="lm-roster-photo" title={FOTOS_PERMITIDAS ? (p.fromNpa ? 'Jugador de NPA STATS: cambiar foto' : 'Subir foto') : 'Las fotos de jugadores están desactivadas (menores)'}>
                <PlayerAvatar player={p} size={34} />
                {FOTOS_PERMITIDAS && <span className="lm-roster-photo-cam"><Camera size={10} /></span>}
                {FOTOS_PERMITIDAS && <input type="file" accept="image/*" hidden onChange={(e) => setPhoto(p.id, e.target.files?.[0])} />}
              </label>
              <input
                className="lm-input lm-input-num"
                value={p.number}
                onChange={(e) => updatePlayer(p.id, { number: e.target.value })}
              />
              <input
                className="lm-input"
                value={p.name}
                onChange={(e) => updatePlayer(p.id, { name: e.target.value })}
              />
              {p.position && <span className="lm-badge" title="Posición (NPA STATS)">{p.position}</span>}
              <button className="lm-icon-btn lm-icon-btn-danger" onClick={() => removePlayer(p.id)}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>
      {importing && <RosterImportModal players={players} onApply={onChange} onClose={() => setImporting(false)} />}
    </div>
  )
}
