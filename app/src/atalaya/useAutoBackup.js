import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { backupFileName, createAutoBackup } from './autoBackup.js'
import { buildProjectBackup } from './projectBackup.js'
import {
  canUseBackupFolder, chooseBackupFolder, forgetBackupFolder, getBackupFolder, reactivateBackupFolder,
  saveSnapshot, writeFileToFolder,
} from './storage.js'

// Copias automaticas del analisis activo (versiones en el navegador + archivo en una carpeta).
export function useAutoBackup() {
  const [folder, setFolder] = useState(null) // { name, permission }
  const [status, setStatus] = useState({ lastSnapshotAt: null, lastFolderAt: null, folderError: null })
  const [muted, setMuted] = useState(false)
  const handleRef = useRef(null)
  const permRef = useRef('prompt')
  const abRef = useRef(null)

  if (!abRef.current) {
    abRef.current = createAutoBackup({
      saveSnapshot,
      writeFolder: async (p) => {
        if (!handleRef.current) throw new Error('No hay carpeta de copias elegida')
        try {
          await writeFileToFolder(handleRef.current, backupFileName(p), JSON.stringify(buildProjectBackup(p)))
        } catch (err) {
          if (err?.name === 'NotAllowedError' || err?.name === 'SecurityError') {
            permRef.current = 'prompt'
            setFolder((f) => (f ? { ...f, permission: 'prompt' } : f))
          }
          throw err
        }
      },
      folderReady: () => !!handleRef.current && permRef.current === 'granted',
      onStatus: setStatus,
    })
  }
  const ab = abRef.current

  const adopt = useCallback((f) => {
    handleRef.current = f?.handle || null
    permRef.current = f?.permission || 'prompt'
    setFolder(f ? { name: f.name, permission: f.permission } : null)
    ab.folderChanged()
  }, [ab])

  useEffect(() => { getBackupFolder().then((f) => { if (f) adopt(f) }).catch(() => {}) }, [adopt])

  const api = useMemo(() => ({
    note: (p) => ab.note(p),
    snapshotNow: (p) => ab.snapshotNow(p),
    flushFolder: (p) => ab.flushFolder(p),
    canUseFolder: canUseBackupFolder(),
    async chooseFolder(project) {
      try {
        adopt(await chooseBackupFolder())
        setMuted(false)
        if (project) await ab.flushFolder(project)
        return true
      } catch (err) {
        if (err?.name === 'AbortError') return false
        throw err
      }
    },
    async reactivate() {
      const f = await reactivateBackupFolder()
      if (f) adopt(f)
      if (f?.permission === 'granted') await ab.flushFolder() // copia ya lo ultimo que se vio
    },
    async forgetFolder() {
      await forgetBackupFolder()
      adopt(null)
    },
    mute: () => setMuted(true),
  }), [ab, adopt])

  let indicator = { kind: 'none', text: 'Sin carpeta de copias' }
  if (folder) {
    if (folder.permission !== 'granted') indicator = { kind: muted ? 'paused' : 'reactivate', text: 'Copia en carpeta en pausa' }
    else if (status.folderError) indicator = { kind: 'error', text: `Error al copiar: ${status.folderError}` }
    else indicator = { kind: 'ok', text: status.lastFolderAt ? 'Copia en carpeta al día' : 'Copia en carpeta activa' }
  }

  return { ...api, folder, status, indicator }
}
