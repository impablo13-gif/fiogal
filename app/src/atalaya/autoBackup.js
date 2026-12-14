// Copias de seguridad automaticas del analisis activo. Dos destinos:
//   - versiones guardadas dentro del navegador (IndexedDB): una cada `snapshotEvery`
//     de actividad, se conservan las ultimas `keep`; protegen de un error o un
//     borrado accidental, NO de que el navegador limpie sus datos.
//   - un archivo .json en una carpeta del ordenador (si el usuario la eligio y el
//     navegador mantiene el permiso): ese si sobrevive a un borrado del navegador.
//
// Logica pura con dependencias inyectadas (reloj, temporizadores, destinos) para
// poder probarla sin navegador.

export const SNAPSHOT_EVERY_MS = 10 * 60 * 1000
export const FOLDER_EVERY_MS = 60 * 1000
export const SNAPSHOTS_KEPT = 12

// Version mas antigua a descartar para quedarse con las `keep` mas recientes (por proyecto).
export function snapshotsToPrune(all, keep = SNAPSHOTS_KEPT) {
  const byProject = new Map()
  for (const s of all) {
    if (!byProject.has(s.projectId)) byProject.set(s.projectId, [])
    byProject.get(s.projectId).push(s)
  }
  const drop = []
  for (const list of byProject.values()) {
    list.sort((a, b) => b.savedAt - a.savedAt)
    drop.push(...list.slice(keep))
  }
  return drop
}

// Nombre del archivo de copia de un analisis (uno por analisis, se sobrescribe).
export function backupFileName(project) {
  const base = String(project.name || 'analisis')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'analisis'
  return `Atalaya_${base}_${String(project.id).slice(0, 6)}.json`
}

export function createAutoBackup({
  now = Date.now,
  saveSnapshot,            // async (project) => void
  writeFolder,             // async (project) => void    (lanza si no hay permiso)
  folderReady = () => false,
  onStatus = () => {},
  snapshotEvery = SNAPSHOT_EVERY_MS,
  folderEvery = FOLDER_EVERY_MS,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
}) {
  const lastSnap = new Map()
  let latest = null
  let dirtyFolder = false
  let timer = null
  const status = { lastSnapshotAt: null, lastFolderAt: null, folderError: null }
  const emit = () => onStatus({ ...status })

  async function snapshotIfDue(project) {
    const last = lastSnap.get(project.id) ?? -Infinity
    if (now() - last < snapshotEvery) return
    lastSnap.set(project.id, now())
    try {
      await saveSnapshot(project)
      status.lastSnapshotAt = now()
      emit()
    } catch {
      lastSnap.set(project.id, last) // se reintenta en el siguiente cambio
    }
  }

  async function writeToFolder(project) {
    try {
      await writeFolder(project)
      dirtyFolder = false
      status.lastFolderAt = now()
      status.folderError = null
    } catch (err) {
      status.folderError = err?.message || String(err)
    }
    emit()
  }

  function scheduleFolder() {
    if (timer || !dirtyFolder || !folderReady()) return
    timer = setTimer(async () => {
      timer = null
      if (latest && dirtyFolder && folderReady()) await writeToFolder(latest)
    }, folderEvery)
  }

  return {
    // Llamar en cada cambio del analisis activo.
    note(project) {
      if (!project) return
      latest = project
      dirtyFolder = true
      snapshotIfDue(project)
      scheduleFolder()
    },
    // Copia a la carpeta ya (boton "Copiar ahora" / al cerrar el analisis).
    async flushFolder(project = latest) {
      if (!project || !folderReady()) return false
      if (timer) { clearTimer(timer); timer = null }
      await writeToFolder(project)
      return !status.folderError
    },
    async snapshotNow(project = latest) {
      if (!project) return
      lastSnap.set(project.id, now())
      await saveSnapshot(project)
      status.lastSnapshotAt = now()
      emit()
    },
    // La carpeta acaba de quedar disponible (se eligio o se reactivo el permiso).
    folderChanged() { status.folderError = null; scheduleFolder(); emit() },
    status: () => ({ ...status }),
  }
}
