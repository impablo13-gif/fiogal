// Persistencia local, todo en el navegador:
//   - IndexedDB: los analisis (jugadas, paneles, jugadores con fotos, dibujos),
//     el video (puede pesar varios GB), las versiones automaticas y la carpeta
//     de copias. Sin el limite de ~5 MB de localStorage.
//   - localStorage: solo cosas pequenas (plantillas de paneles, ultimo analisis,
//     periodos abiertos). Los analisis que estuvieran aqui (versiones antiguas)
//     se pasan a IndexedDB al arrancar, comprobando que han llegado antes de borrarlos.
// Si IndexedDB no esta disponible (p. ej. ventana privada de algun navegador)
// se sigue usando localStorage como antes.

import { createProjectStore } from './projectStore.js'
import { snapshotsToPrune } from './autoBackup.js'

const LS_PROJECTS_KEY = 'longonoia.projects.v1'
const LS_TEMPLATES_KEY = 'longonoia.panelTemplates.v1'
const LS_LAST_PROJECT_KEY = 'longonoia.lastProjectId.v1'
const LS_PERIODS_PREFIX = 'atalaya.openPeriods.'
const IDB_NAME = 'longonoia-videos'
const IDB_VERSION = 2
const S_VIDEOS = 'videos'
const S_PROJECTS = 'projects'
const S_SNAPS = 'snapshots'
const S_SNAP_DATA = 'snapshotData'
const S_META = 'meta'

// ---------- IndexedDB ----------

let dbPromise = null
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION)
      req.onupgradeneeded = () => {
        const d = req.result
        for (const name of [S_VIDEOS, S_PROJECTS, S_SNAP_DATA, S_META]) if (!d.objectStoreNames.contains(name)) d.createObjectStore(name)
        if (!d.objectStoreNames.contains(S_SNAPS)) d.createObjectStore(S_SNAPS, { keyPath: 'key' })
      }
      req.onsuccess = () => {
        req.result.onversionchange = () => { req.result.close(); dbPromise = null }
        resolve(req.result)
      }
      req.onerror = () => reject(req.error)
      req.onblocked = () => reject(new Error('IndexedDB bloqueada por otra pestaña'))
    }).catch((err) => { dbPromise = null; throw err })
  }
  return dbPromise
}

// Una transaccion: `work(stores)` recibe los almacenes pedidos y devuelve (o no) una peticion.
async function tx(names, mode, work) {
  const d = await db()
  return new Promise((resolve, reject) => {
    const t = d.transaction(names, mode)
    const stores = names.map((n) => t.objectStore(n))
    let out
    try { out = work(...stores) } catch (err) { t.abort(); reject(err); return }
    t.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined)
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error || new Error('transacción cancelada'))
  })
}
const getAllOf = (name) => tx([name], 'readonly', (s) => s.getAll())

// ---------- Proyectos ----------

const lsRead = () => {
  try { return JSON.parse(localStorage.getItem(LS_PROJECTS_KEY) || '[]') } catch { return [] }
}
const lsBackend = {
  async loadAll() { return lsRead() },
  async putMany(list) {
    const all = lsRead()
    for (const p of list) {
      const i = all.findIndex((x) => x.id === p.id)
      if (i >= 0) all[i] = p
      else all.push(p)
    }
    localStorage.setItem(LS_PROJECTS_KEY, JSON.stringify(all)) // lanza si se llena
  },
  async remove(id) { localStorage.setItem(LS_PROJECTS_KEY, JSON.stringify(lsRead().filter((p) => p.id !== id))) },
}
const idbBackend = {
  loadAll: () => getAllOf(S_PROJECTS),
  putMany: (list) => tx([S_PROJECTS], 'readwrite', (s) => { for (const p of list) s.put(p, p.id) }),
  remove: (id) => tx([S_PROJECTS], 'readwrite', (s) => { s.delete(id) }),
}

let store = createProjectStore({ backend: lsBackend }) // hasta que initStorage() decida
let usingIdb = false
let initReport = { backend: 'localStorage', migrated: 0, kept: false, error: null }

// Hay que esperarla antes de pintar la app. Nunca lanza: si falla, queda localStorage.
export async function initStorage() {
  try {
    if (typeof indexedDB === 'undefined') throw new Error('sin IndexedDB')
    await db()
    store = createProjectStore({
      backend: idbBackend,
      legacy: { read: lsRead, clear: () => localStorage.removeItem(LS_PROJECTS_KEY) },
    })
    const rep = await store.init()
    usingIdb = true
    initReport = { backend: 'IndexedDB', ...rep }
  } catch (err) {
    console.warn('IndexedDB no disponible, se usa localStorage', err)
    store = createProjectStore({ backend: lsBackend })
    await store.init()
    initReport = { backend: 'localStorage', migrated: 0, kept: false, error: err?.message || String(err) }
  }
  try { navigator.storage?.persist?.() } catch { /* el navegador decide */ }
  if (typeof window !== 'undefined') {
    const flush = () => { store.flush() }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
  }
  return initReport
}
export const storageInfo = () => ({ ...initReport, usingIdb })

export const loadProjects = () => store.list()

// Devuelve una promesa con true/false (false = no se pudo guardar). La cache se
// actualiza al instante; la escritura a disco se agrupa unos 300 ms.
export function upsertProject(project) {
  try { localStorage.setItem(LS_LAST_PROJECT_KEY, project.id) } catch { /* sin espacio */ }
  return store.upsert(project)
}

export function deleteProject(id) {
  store.remove(id).catch(() => {})
  deleteVideoBlob(id).catch(() => {})
  deleteSnapshotsOf(id).catch(() => {})
  try { localStorage.removeItem(LS_PERIODS_PREFIX + id) } catch { /* nada */ }
}

export const flushProjects = () => store.flush()

export function getLastProjectId() {
  try { return localStorage.getItem(LS_LAST_PROJECT_KEY) } catch { return null }
}

// ---------- Periodos abiertos (botones de corte manual pulsados y sin cerrar) ----------

export function loadOpenPeriods(projectId) {
  try { return JSON.parse(localStorage.getItem(LS_PERIODS_PREFIX + projectId) || 'null') } catch { return null }
}
export function saveOpenPeriods(projectId, periods) {
  try {
    if (periods && Object.keys(periods).length) localStorage.setItem(LS_PERIODS_PREFIX + projectId, JSON.stringify(periods))
    else localStorage.removeItem(LS_PERIODS_PREFIX + projectId)
  } catch { /* sin almacenamiento: no se recuerda */ }
}

// ---------- Plantillas de paneles reutilizables ----------

export function loadPanelTemplates() {
  try {
    const raw = localStorage.getItem(LS_TEMPLATES_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

export function savePanelTemplate(panel) {
  const all = loadPanelTemplates()
  const idx = all.findIndex((p) => p.id === panel.id)
  const copy = { ...panel, savedAt: Date.now() }
  if (idx >= 0) all[idx] = copy
  else all.push(copy)
  localStorage.setItem(LS_TEMPLATES_KEY, JSON.stringify(all))
}

export function deletePanelTemplate(id) {
  localStorage.setItem(
    LS_TEMPLATES_KEY,
    JSON.stringify(loadPanelTemplates().filter((p) => p.id !== id)),
  )
}

// ---------- Video ----------

export async function saveVideoBlob(projectId, file) {
  await tx([S_VIDEOS], 'readwrite', (s) => { s.put(file, projectId) })
}

export async function loadVideoBlob(projectId) {
  return (await tx([S_VIDEOS], 'readonly', (s) => s.get(projectId))) || null
}

export async function deleteVideoBlob(projectId) {
  await tx([S_VIDEOS], 'readwrite', (s) => { s.delete(projectId) })
}

// ---------- Versiones automaticas (dentro del navegador) ----------

export async function saveSnapshot(project) {
  if (!usingIdb) return
  const savedAt = Date.now()
  const key = `${project.id}:${savedAt}`
  const meta = { key, projectId: project.id, savedAt, name: project.name, events: project.events?.length || 0 }
  await tx([S_SNAPS, S_SNAP_DATA], 'readwrite', (m, d) => { m.put(meta); d.put(project, key) })
  const drop = snapshotsToPrune(await getAllOf(S_SNAPS))
  if (drop.length) await tx([S_SNAPS, S_SNAP_DATA], 'readwrite', (m, d) => { for (const s of drop) { m.delete(s.key); d.delete(s.key) } })
}

export async function listSnapshots(projectId) {
  if (!usingIdb) return []
  const all = await getAllOf(S_SNAPS)
  return all.filter((s) => !projectId || s.projectId === projectId).sort((a, b) => b.savedAt - a.savedAt)
}

// Al borrar un analisis se borran tambien sus versiones automaticas
async function deleteSnapshotsOf(projectId) {
  if (!usingIdb) return
  const mine = (await getAllOf(S_SNAPS)).filter((s) => s.projectId === projectId)
  if (mine.length) await tx([S_SNAPS, S_SNAP_DATA], 'readwrite', (m, d) => { for (const s of mine) { m.delete(s.key); d.delete(s.key) } })
}

export async function loadSnapshot(key) {
  return (await tx([S_SNAP_DATA], 'readonly', (s) => s.get(key))) || null
}

// ---------- Carpeta de copias (File System Access: Chrome / Edge) ----------

export const canUseBackupFolder = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function'

const getMeta = (key) => tx([S_META], 'readonly', (s) => s.get(key))
const setMeta = (key, value) => tx([S_META], 'readwrite', (s) => { s.put(value, key) })

// { handle, name, permission: 'granted' | 'prompt' | 'denied' } o null si no hay carpeta elegida
export async function getBackupFolder() {
  if (!usingIdb || !canUseBackupFolder()) return null
  let handle
  try { handle = await getMeta('backupDir') } catch { return null }
  if (!handle) return null
  let permission = 'prompt'
  try { permission = await handle.queryPermission({ mode: 'readwrite' }) } catch { /* sin permiso */ }
  return { handle, name: handle.name, permission }
}

export async function chooseBackupFolder() {
  const handle = await window.showDirectoryPicker({ id: 'atalaya-copias', mode: 'readwrite' })
  await setMeta('backupDir', handle)
  return { handle, name: handle.name, permission: 'granted' }
}

// Hay que llamarla desde un clic: pide de nuevo el permiso a la carpeta ya elegida.
export async function reactivateBackupFolder() {
  const handle = await getMeta('backupDir')
  if (!handle) return null
  const permission = await handle.requestPermission({ mode: 'readwrite' })
  return { handle, name: handle.name, permission }
}

export async function forgetBackupFolder() {
  await tx([S_META], 'readwrite', (s) => { s.delete('backupDir') })
}

export async function writeFileToFolder(handle, fileName, text) {
  const file = await handle.getFileHandle(fileName, { create: true })
  const w = await file.createWritable()
  try { await w.write(new Blob([text], { type: 'application/json' })) } finally { await w.close() }
}

// ---------- Dialogo de codificacion al cerrar un corte manual ----------
// Opcion personal (de este navegador): activada de serie; se puede desactivar desde la botonera o desde el propio dialogo.
const LS_CUT_DIALOG = 'atalaya.cutDialog'
export function loadCutDialog() {
  try { return localStorage.getItem(LS_CUT_DIALOG) !== '0' } catch { return true }
}
export function saveCutDialog(on) {
  try { localStorage.setItem(LS_CUT_DIALOG, on ? '1' : '0') } catch { /* sin almacenamiento: no se recuerda */ }
}
