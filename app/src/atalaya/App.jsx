import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { createBoard } from '../pizarras/board3d/boardModel.js'
import { createBoard as createBoard2d } from '../pizarras/board2d/boardModel.js'
import ProjectSetup from './components/ProjectSetup.jsx'
import TopBar from './components/TopBar.jsx'
import VideoStage from './components/VideoStage.jsx'
import Timeline from './components/Timeline.jsx'
import DashboardPanel from './components/DashboardPanel.jsx'
import DashboardEditor from './components/DashboardEditor.jsx'
import EventEditorModal from './components/EventEditorModal.jsx'
import EventsList from './components/EventsList.jsx'
import PlaylistPanel from './components/PlaylistPanel.jsx'
import StatsPanel from './components/StatsPanel.jsx'
import ExportModal from './components/ExportModal.jsx'
import RosterEditor from './components/RosterEditor.jsx'
import QuickCodeBar from './components/QuickCodeBar.jsx'
import NpaImportModal from './components/NpaImportModal.jsx'
import TelestratorOverlay from './components/TelestratorOverlay.jsx'
import TelestratorPanel from './components/TelestratorPanel.jsx'
import TeleToolbar from './components/TeleToolbar.jsx'
import { PALETTE, TOOLS } from './teleTools.js'
import { trackVideoPoint } from './trackRunner.js'
import { keyframesFromTrack } from './tracker.js'
import { codedFields, createEvent, createProject, fieldKind, normalizeProject, suggestShotResult, uid } from './model.js'
import { DEFAULT_STYLE, addKeyframe, isVisible, moveInStack, renderFrameCanvas, resolvePoints } from './annotations.js'
import {
  loadProjects, upsertProject, deleteProject, getLastProjectId, flushProjects, loadCutDialog, saveCutDialog,
  saveVideoBlob, loadVideoBlob, loadOpenPeriods, saveOpenPeriods,
} from './storage.js'
import ExportClipsModal from './components/ExportClipsModal.jsx'
import BackupModal from './components/BackupModal.jsx'
import Splitter from './components/Splitter.jsx'
// la pizarra 3D (three.js) se carga solo al abrirla: no pesa en el arranque de la app
const Board3DModal = lazy(() => import('../pizarras/Board3DModal.jsx'))
const Board2DModal = lazy(() => import('../pizarras/Board2DModal.jsx'))
import { LAYOUT_PRESETS, useLayout } from './useLayout.js'
import { ChevronDown, ChevronUp } from 'lucide-react'
import DeleteEventModal from './components/DeleteEventModal.jsx'
import { eventRange } from './clipRanges.js'
import { clonesOf, periodEvent, propagateEdit, propagateTag, resolveHotkey, restoreOpenPeriods, withClones } from './tagging.js'
import { createHistory } from './history.js'
import { withGoalZone } from './tactics.js'
import { useAutoBackup } from './useAutoBackup.js'
import { buttonOf, eventsFor, playlistName } from './playlists.js'
import { resyncImported, migrateNpaEvents } from './npaImport.js'
import { parseProjectBackup } from './projectBackup.js'

const JUMPS = [1, 2, 3, 5, 10, 15, 30]
function loadJump() {
  try {
    const v = Number(localStorage.getItem('atalaya.jumpSeconds'))
    return JUMPS.includes(v) ? v : 5
  } catch { return 5 }
}

function download(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const HISTORY_LIMIT = 100

export default function App() {
  const [projects, setProjects] = useState(() => loadProjects())
  const [project, setProject] = useState(null)
  const [videoFile, setVideoFile] = useState(null)
  const [videoUrl, setVideoUrl] = useState(null)
  const [videoError, setVideoError] = useState('')
  const [saveError, setSaveError] = useState(false)

  const videoRef = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [rate, setRate] = useState(1)

  const [rightTab, setRightTab] = useState('events')
  const [selectedIds, setSelectedIds] = useState([])

  const [showPanelsEditor, setShowPanelsEditor] = useState(false)
  const [showRosterEditor, setShowRosterEditor] = useState(false)
  const [showExportModal, setShowExportModal] = useState(false)
  const [showNpaImport, setShowNpaImport] = useState(false)
  const [quickCodeId, setQuickCodeId] = useState(null) // jugada cuya barra de subcategorias esta abierta
  const [cutDialog, setCutDialogState] = useState(loadCutDialog) // abrir el dialogo de codificacion al cerrar un corte manual
  const setCutDialog = (on) => { setCutDialogState(on); saveCutDialog(on) }
  const [taggingDraft, setTaggingDraft] = useState(null) // { event, fields, zoneEnabled, goalZoneEnabled, playerEnabled }
  const [editingEvent, setEditingEvent] = useState(null) // { event, fields, zoneEnabled, goalZoneEnabled, playerEnabled }

  // Telestracion
  const [teleEditing, setTeleEditing] = useState(false)
  const [teleTool, setTeleTool] = useState('select')
  const [teleStyle, setTeleStyle] = useState(DEFAULT_STYLE)
  const [teleDuration, setTeleDuration] = useState(4) // segundos que se ve un dibujo nuevo (Infinity = hasta el final)
  const [teleSticky, setTeleSticky] = useState(true) // la herramienta se mantiene tras dibujar
  const [autoNumber, setAutoNumber] = useState(true) // dorsal +1 en cada marcador nuevo
  const [track, setTrack] = useState({ running: false, fraction: 0, message: '', warn: false })
  const trackCancel = useRef(false)
  const [selectedAnnId, setSelectedAnnId] = useState(null)
  const [annEventId, setAnnEventId] = useState(null) // jugada a la que se vinculan los dibujos nuevos
  const past = useRef([])
  const future = useRef([])
  const lastPatch = useRef({ id: null, ts: 0 })
  const [, bumpHistory] = useState(0)

  const [openPeriods, setOpenPeriods] = useState({}) // botones de periodo abiertos: { buttonId: { start, panelId } }
  const [exportJobs, setExportJobs] = useState(null) // listas de jugadas a exportar: [{ name, events }]
  const [playlistTitle, setPlaylistTitle] = useState(null) // nombre de la playlist actual (si viene de una lista generada)

  const sequenceRef = useRef(null) // { queue, index } para reproduccion de playlist

  const [deleteAsk, setDeleteAsk] = useState(null) // { event, clones } pendiente de decidir
  const [showBackups, setShowBackups] = useState(false)
  const [showBoard3d, setShowBoard3d] = useState(false)
  const [showBoard2d, setShowBoard2d] = useState(false)
  const [showBoardGk, setShowBoardGk] = useState(false)
  const [toast, setToast] = useState(null) // { text, id }
  const [jump, setJump] = useState(loadJump) // segundos que salta Mayús + flecha
  const eventHistory = useRef(createHistory()).current
  const prevEvents = useRef(null) // { projectId, events } de la version anterior
  const restoring = useRef(false)
  const saveSeq = useRef(0)
  const backup = useAutoBackup()
  const [layout, setLayout, resetLayout] = useLayout()
  const dragStart = useRef(null)
  const stageRef = useRef(null) // contenedor del video (para pantalla completa)
  const [fullscreen, setFullscreen] = useState(false)
  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])
  function toggleFullscreen() {
    const el = stageRef.current
    if (!el) return
    if (document.fullscreenElement) document.exitFullscreen?.()
    else el.requestFullscreen?.().catch(() => say('El navegador no permitió la pantalla completa'))
  }
  const viewApiRef = useRef(null) // zoom / desplazamiento de la vista del video (lo gestiona VideoStage)
  const dockRight = layout.tagsDock === 'right'
  const rightVisible = layout.rightOpen && !layout.focus
  const tagsVisible = layout.tagsOpen && !layout.focus && !dockRight
  const activePreset = layout.focus ? 'cine' : dockRight ? 'analizar' : 'etiquetar'
  function applyPreset(name) {
    setLayout(LAYOUT_PRESETS[name])
    if (name === 'analizar') setRightTab('tags')
    else if (rightTab === 'tags') setRightTab('events')
  }

  function say(text) {
    setToast({ text, id: Date.now() })
  }
  useEffect(() => {
    if (!toast) return undefined
    const t = setTimeout(() => setToast(null), 3200)
    return () => clearTimeout(t)
  }, [toast])

  // ---------- Carga inicial: reabrir el ultimo analisis si existe ----------
  useEffect(() => {
    const lastId = getLastProjectId()
    if (lastId) openProject(lastId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------- Persistir el proyecto activo en cada cambio ----------
  useEffect(() => {
    if (!project) return
    const seq = ++saveSeq.current
    upsertProject(project).then((ok) => { if (seq === saveSeq.current) setSaveError(!ok) })
    setProjects(loadProjects())
    backup.note(project)
  }, [project])

  // al cerrar o ocultar la pestaña se fuerza el guardado pendiente
  useEffect(() => {
    const bye = () => { flushProjects() }
    window.addEventListener('pagehide', bye)
    return () => window.removeEventListener('pagehide', bye)
  }, [])

  // ---------- Historial deshacer / rehacer de las jugadas ----------
  useEffect(() => {
    if (!project) { prevEvents.current = null; return }
    const prev = prevEvents.current
    if (!prev || prev.projectId !== project.id) {
      eventHistory.clear()
    } else if (prev.events !== project.events) {
      if (restoring.current) restoring.current = false
      else eventHistory.record(prev.events)
      bumpHistory((n) => n + 1)
    }
    prevEvents.current = { projectId: project.id, events: project.events }
  }, [project])

  function undoEvents() {
    const prev = project && eventHistory.undo(project.events)
    if (!prev) { say('Nada que deshacer'); return }
    restoring.current = true
    setProject((p) => ({ ...p, events: prev }))
    setQuickCodeId(null)
    say('Deshecho (Ctrl+Z). Rehacer: Ctrl+Mayús+Z')
  }
  function redoEvents() {
    const next = project && eventHistory.redo(project.events)
    if (!next) { say('Nada que rehacer'); return }
    restoring.current = true
    setProject((p) => ({ ...p, events: next }))
    say('Rehecho')
  }

  // Vuelve a una version guardada del mismo analisis (conserva su id y su video).
  // Antes se guarda el estado actual como version, para no perder nada.
  async function handleRestoreSnapshot(snap) {
    try { await backup.snapshotNow(project) } catch { /* si no se puede guardar, se sigue */ }
    setProject({ ...migrateNpaEvents(normalizeProject(snap)), id: project.id, videoName: project.videoName, videoDuration: project.videoDuration })
    setSelectedIds([])
    setQuickCodeId(null)
    say('Versión restaurada. La anterior queda en «Copias» · Deshacer: Ctrl+Z')
  }

  // ---------- Periodos abiertos: sobreviven a recargar la pagina ----------
  function writePeriods(next) {
    setOpenPeriods(next)
    if (project) saveOpenPeriods(project.id, next)
  }
  useEffect(() => {
    if (!project) { setOpenPeriods({}); return }
    const restored = restoreOpenPeriods(loadOpenPeriods(project.id), project.panels)
    setOpenPeriods(restored)
    const n = Object.keys(restored).length
    if (n) say(`Recuperado${n > 1 ? 's' : ''} ${n} corte${n > 1 ? 's' : ''} manual${n > 1 ? 'es' : ''} que estaba${n > 1 ? 'n' : ''} grabando`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id])

  function resetSession() {
    eventHistory.clear()
    prevEvents.current = null // el analisis que se abre empieza con historial limpio
    past.current = []
    future.current = []
    setSelectedIds([])
    setSelectedAnnId(null)
    setAnnEventId(null)
    setTeleEditing(false)
    setTeleTool('select')
    setRightTab(layout.tagsDock === 'right' ? 'tags' : 'events') // con la botonera a la derecha, esa es la pestaña inicial
    setVideoError('')
    setCurrentTime(0)
  }

  function openProject(id) {
    const meta = loadProjects().find((p) => p.id === id)
    if (!meta) return
    loadVideoBlob(id).then((blob) => {
      resetSession()
      setProject(migrateNpaEvents(normalizeProject(meta)))
      if (blob) {
        setVideoFile(blob)
        setVideoUrl(URL.createObjectURL(blob))
      } else {
        setVideoFile(null)
        setVideoUrl(null)
      }
    }).catch(() => {
      resetSession()
      setProject(migrateNpaEvents(normalizeProject(meta)))
      setVideoFile(null)
      setVideoUrl(null)
    })
  }

  function handleCreateProject(name, file) {
    const p = createProject(name)
    p.activePanelId = p.panels[0]?.id || null
    p.videoName = file.name
    resetSession()
    setProject(p)
    setVideoFile(file)
    setVideoUrl(URL.createObjectURL(file))
    saveVideoBlob(p.id, file).catch((err) => {
      console.warn('No se pudo guardar el video localmente', err)
      setVideoError('No se pudo guardar el vídeo en el navegador: tendrás que volver a seleccionarlo al reabrir el análisis.')
    })
  }

  // Vuelve a asociar un archivo de video al analisis (video no guardado o movido)
  function attachVideo(file) {
    if (!project || !file) return
    if (videoUrl) URL.revokeObjectURL(videoUrl)
    setVideoError('')
    setVideoFile(file)
    setVideoUrl(URL.createObjectURL(file))
    setProject((p) => ({ ...p, videoName: file.name }))
    saveVideoBlob(project.id, file).catch(() => {
      setVideoError('No se pudo guardar el vídeo en el navegador: tendrás que volver a seleccionarlo al reabrir el análisis.')
    })
  }

  async function handleImportProject(file) {
    if (!file) return
    try {
      const imported = parseProjectBackup(await file.text())
      upsertProject(imported)
      setProjects(loadProjects())
      openProject(imported.id)
    } catch (err) {
      alert('No se pudo importar: ' + err.message)
    }
  }

  function handleDeleteProject(id) {
    if (!confirm('¿Borrar este analisis y su video guardado?')) return
    deleteProject(id)
    setProjects(loadProjects())
    if (project?.id === id) {
      setProject(null)
      setVideoFile(null)
      setVideoUrl(null)
    }
  }

  function backToProjects() {
    backup.flushFolder(project).catch(() => {})
    flushProjects()
    setProject(null)
    setVideoFile(null)
    if (videoUrl) URL.revokeObjectURL(videoUrl)
    setVideoUrl(null)
    setProjects(loadProjects())
  }

  // ---------- Video ----------
  function handleLoadedMetadata() {
    const d = videoRef.current?.duration || 0
    setDuration(d)
    setVideoError('')
    setProject((p) => (p ? { ...p, videoDuration: d, videoName: videoFile?.name || p.videoName } : p))
  }

  function handleVideoError() {
    setVideoError('El navegador no puede reproducir este vídeo (formato o códec no compatible, o archivo dañado). Prueba con un MP4 H.264.')
  }

  // Avanza por los tramos de una playlist (o repite un corte en bucle)
  function checkSequence() {
    const seq = sequenceRef.current
    const video = videoRef.current
    if (!seq || !video) return
    const seg = seq.queue[seq.index]
    if (!seg || !(video.currentTime >= seg.end || video.ended)) return
    const next = seq.index + 1
    if (next < seq.queue.length) {
      sequenceRef.current = { ...seq, index: next }
      video.currentTime = seq.queue[next].start
    } else if (seq.loop) {
      sequenceRef.current = { ...seq, index: 0 }
      video.currentTime = seq.queue[0].start
      video.play()
    } else {
      sequenceRef.current = null
      video.pause()
    }
  }

  function handleTimeUpdate() {
    setCurrentTime(videoRef.current?.currentTime || 0)
    checkSequence()
  }

  // timeupdate solo llega ~4 veces por segundo: durante la reproduccion de una
  // playlist se comprueba el final del tramo cada 30 ms para cortar con precision
  useEffect(() => {
    if (!playing) return undefined
    const id = setInterval(checkSequence, 30)
    return () => clearInterval(id)
  }, [playing])

  function togglePlay() {
    if (!videoRef.current) return
    if (videoRef.current.paused) videoRef.current.play()
    else videoRef.current.pause()
  }

  function seekBy(delta) {
    if (!videoRef.current) return
    sequenceRef.current = null // un salto a mano saca al video de la reproduccion de playlist
    videoRef.current.currentTime = Math.max(0, Math.min(duration, videoRef.current.currentTime + delta))
  }

  function changeJump(s) {
    setJump(s)
    try { localStorage.setItem('atalaya.jumpSeconds', String(s)) } catch { /* no se recuerda */ }
  }

  function seekTo(time) {
    if (!videoRef.current) return
    sequenceRef.current = null
    videoRef.current.currentTime = Math.max(0, Math.min(duration, time))
  }

  function setPlaybackRate(r) {
    setRate(r)
    if (videoRef.current) videoRef.current.playbackRate = r
  }

  // ---------- Paneles / etiquetado ----------
  const activePanel = project?.panels.find((p) => p.id === project.activePanelId) || project?.panels[0]

  function selectPanel(id) {
    setProject((p) => ({ ...p, activePanelId: id }))
  }

  // Añade una jugada y, si su boton tiene botones CLON enlazados, tambien sus clones
  // (mismo instante, en la lista de reproduccion de los otros botones).
  function addEvents(ev) {
    setProject((p) => {
      const { primary, clones } = withClones(ev, p.panels)
      return { ...p, events: [...p.events, primary, ...clones] }
    })
  }

  function cancelPeriod(buttonId) {
    const next = { ...openPeriods }
    delete next[buttonId]
    writePeriods(next)
  }

  function handleTag(panel, button) {
    const now = videoRef.current?.currentTime || 0
    let ev
    if (button.type === 'period') {
      // boton de periodo: la primera pulsacion lo abre, la segunda lo cierra
      const open = openPeriods[button.id]
      if (!open) {
        writePeriods({ ...openPeriods, [button.id]: { start: now, panelId: panel.id } })
        return
      }
      cancelPeriod(button.id)
      ev = periodEvent({ panelId: open.panelId, button, a: open.start, b: now })
    } else {
      ev = createEvent({ panelId: panel.id, button, time: now })
    }
    if (button.type === 'period' && cutDialog) {
      // un corte manual recien cerrado abre el dialogo con todo (nombre, subcategorias, jugador, zona, notas) si la opcion esta activa
      videoRef.current?.pause()
      setTaggingDraft({
        event: ev, fields: button.fields, zoneEnabled: button.zoneEnabled, goalZoneEnabled: button.goalZoneEnabled,
        playerEnabled: button.playerEnabled, categoryName: button.name, isCut: true,
      })
    } else if (button.quick && codedFields(button).length > 0) {
      // codificacion rapida: la jugada se crea ya, sin pausar el video, y la
      // barra de subcategorias permite codificarla con un toque / tecla 1-9
      addEvents(ev)
      setQuickCodeId(ev.id)
    } else if (button.fields.length === 0 && !button.zoneEnabled && !button.goalZoneEnabled && !button.playerEnabled) {
      addEvents(ev)
    } else {
      videoRef.current?.pause()
      setTaggingDraft({
        event: ev, fields: button.fields, zoneEnabled: button.zoneEnabled,
        goalZoneEnabled: button.goalZoneEnabled, playerEnabled: button.playerEnabled, categoryName: button.name,
      })
    }
  }

  // Fija (o quita, con value null) una subcategoria de una jugada
  function setEventTag(eventId, fieldId, value) {
    setProject((p) => {
      const events = p.events.map((e) => {
        if (e.id !== eventId) return e
        const tags = { ...e.tags }
        if (value == null || (Array.isArray(value) && value.length === 0)) delete tags[fieldId]
        else tags[fieldId] = value
        return { ...e, tags }
      })
      // la subcategoria se traslada tambien a los clones de esta jugada
      return { ...p, events: propagateTag(events, p.panels, eventId, fieldId, value) }
    })
  }

  // Marca el disparo en la porteria. Si la subcategoria de resultado aun no esta
  // elegida, la sugiere el punto (dentro = a puerta, poste = al palo, fuera = fuera);
  // si ya estaba elegida (p. ej. Gol) no se toca.
  function setGoalZone(eventId, zone) {
    setProject((p) => {
      const prev = p.events.find((e) => e.id === eventId)
      let next = null
      let events = p.events.map((e) => {
        if (e.id !== eventId) return e
        next = withGoalZone(e, zone)
        const button = buttonOf(e, p.panels)
        const suggestion = suggestShotResult(zone)
        const field = button && codedFields(button).find((f) => fieldKind(f) === 'select' && f.options.some((o) => o.toLowerCase() === (suggestion || '').toLowerCase()))
        if (field && suggestion && !e.tags[field.id]) {
          next.tags = { ...e.tags, [field.id]: field.options.find((o) => o.toLowerCase() === suggestion.toLowerCase()) }
        }
        return next
      })
      if (next) {
        events = propagateEdit(events, prev, next)
        if (next.tags !== prev.tags) for (const [fid, v] of Object.entries(next.tags)) if (prev.tags[fid] !== v) events = propagateTag(events, p.panels, eventId, fid, v)
      }
      return { ...p, events }
    })
  }

  function saveTaggingDraft(updated) {
    addEvents(updated)
    setTaggingDraft(null)
  }

  function cancelTagging() {
    setTaggingDraft(null)
  }

  function findFieldsForEvent(ev) {
    const panel = project.panels.find((p) => p.id === ev.panelId)
    const button = panel?.buttons.find((b) => b.id === ev.buttonId)
    return {
      fields: button?.fields || [],
      zoneEnabled: button?.zoneEnabled || false,
      goalZoneEnabled: button?.goalZoneEnabled || false,
      playerEnabled: button?.playerEnabled || false,
      categoryName: button?.name || ev.label,
    }
  }

  function openEditEvent(ev) {
    const { fields, zoneEnabled, goalZoneEnabled, playerEnabled, categoryName } = findFieldsForEvent(ev)
    setEditingEvent({ event: ev, fields, zoneEnabled, goalZoneEnabled, playerEnabled, categoryName })
  }

  function saveEditedEvent(updated) {
    setProject((p) => {
      const old = p.events.find((e) => e.id === updated.id)
      let next = updated
      // mover a mano una jugada importada de NPA STATS la fija como ancla de sincronizacion
      if (old?.source?.kind === 'npa-stats' && Math.abs(old.time - updated.time) > 0.001 && !updated.timeLocked) {
        next = { ...updated, timeLocked: true }
      }
      let proj = { ...p, events: propagateEdit(p.events.map((e) => (e.id === updated.id ? next : e)), old, next) }
      if (next.source?.kind === 'npa-stats') proj = resyncImported(proj, next.source.matchKey, videoRef.current?.duration || 0).project
      return proj
    })
    setEditingEvent(null)
  }

  function removeEvents(ids) {
    const gone = new Set(ids)
    // los dibujos vinculados se conservan, pero dejan de estar asociados a la jugada borrada
    setProject((p) => ({
      ...p,
      events: p.events.filter((e) => !gone.has(e.id)),
      annotations: p.annotations.map((a) => (gone.has(a.eventId) ? { ...a, eventId: null } : a)),
    }))
    setSelectedIds((s) => s.filter((x) => !gone.has(x)))
    setQuickCodeId((q) => (gone.has(q) ? null : q))
    setTaggingDraft(null)
    setEditingEvent(null)
    setDeleteAsk(null)
  }

  // Si la jugada tiene clones enlazados se pregunta que hacer con ellos
  function deleteEvent(id) {
    const ev = project.events.find((e) => e.id === id)
    const clones = ev ? clonesOf(project.events, id) : []
    if (clones.length) {
      setEditingEvent(null)
      setDeleteAsk({ event: ev, clones })
      return
    }
    removeEvents([id])
    say('Jugada borrada · Deshacer: Ctrl+Z')
  }

  // ---------- Telestracion: anotaciones con historial deshacer/rehacer ----------
  const annotations = project?.annotations || []
  const selectedAnn = annotations.find((a) => a.id === selectedAnnId) || null

  function snapshot() {
    past.current.push(project.annotations)
    if (past.current.length > HISTORY_LIMIT) past.current.shift()
    future.current = []
    bumpHistory((n) => n + 1)
  }

  // Cambio con una entrada de historial
  function commitAnnotations(fn) {
    snapshot()
    setProject((p) => ({ ...p, annotations: fn(p.annotations) }))
  }

  // Cambios durante un arrastre: una sola entrada de historial por gesto
  function beginGesture() { snapshot() }
  function liveUpdate(id, fn) {
    setProject((p) => ({ ...p, annotations: p.annotations.map((a) => (a.id === id ? fn(a) : a)) }))
  }

  function undoAnn() {
    if (!past.current.length) return
    future.current.push(project.annotations)
    const prev = past.current.pop()
    setProject((p) => ({ ...p, annotations: prev }))
    if (selectedAnnId && !prev.some((a) => a.id === selectedAnnId)) setSelectedAnnId(null)
    bumpHistory((n) => n + 1)
  }

  function redoAnn() {
    if (!future.current.length) return
    past.current.push(project.annotations)
    const next = future.current.pop()
    setProject((p) => ({ ...p, annotations: next }))
    if (selectedAnnId && !next.some((a) => a.id === selectedAnnId)) setSelectedAnnId(null)
    bumpHistory((n) => n + 1)
  }

  function createAnn(ann) {
    commitAnnotations((anns) => [...anns, ann])
    setSelectedAnnId(ann.id)
    setTrack((t) => ({ ...t, message: '' }))
    if (ann.type === 'marker' && autoNumber && /^\d{1,2}$/.test(ann.style.label || '')) {
      setTeleStyle((st) => ({ ...st, label: String(Number(ann.style.label) + 1) }))
    }
    if (!teleSticky) setTeleTool('select')
  }

  // Cambia campos de UNA anotacion con su entrada de historial (p. ej. editar un texto en el sitio)
  function patchAnnotation(id, patch) {
    commitAnnotations((anns) => anns.map((a) => (a.id === id ? { ...a, ...patch } : a)))
  }

  function eraseAnnotation(id) {
    commitAnnotations((anns) => anns.filter((a) => a.id !== id))
    if (selectedAnnId === id) setSelectedAnnId(null)
  }

  // Orden de capas: 'front' | 'back' | 'up' | 'down'
  function reorderAnnotation(id, where) {
    commitAnnotations((anns) => moveInStack(anns, id, where))
  }

  // Borra los dibujos que se ven en el instante actual
  function clearVisibleAnnotations() {
    const t = videoRef.current?.currentTime || 0
    commitAnnotations((anns) => anns.filter((a) => !isVisible(a, t)))
    setSelectedAnnId(null)
  }

  // Seguimiento: la figura seleccionada acompana al objeto desde el instante actual hasta donde acaba su visibilidad
  async function runTracking(presetId) {
    const ann = selectedAnn
    const video = videoRef.current
    if (!ann || !video || track.running) return
    const t0 = video.currentTime
    if (t0 < ann.t0 - 1e-3 || t0 > ann.t1 + 1e-3) {
      setTrack({ running: false, fraction: 0, warn: true, message: 'Colócate en un instante en que se vea el dibujo (entre su inicio y su fin) y vuelve a pulsar.' })
      return
    }
    const to = Math.min(ann.t1, video.duration || ann.t1)
    if (to - t0 < 0.3) {
      setTrack({ running: false, fraction: 0, warn: true, message: 'Al dibujo no le queda tramo visible desde aquí: amplía «Visible hasta» en el panel Dibujo.' })
      return
    }
    const startPts = resolvePoints(ann, t0)
    // tamano aproximado del objeto (px de un fotograma de 480 de ancho), a partir de la figura
    const vw = video.videoWidth || 1
    const vh = video.videoHeight || 1
    const objectRadius = ann.type === 'marker' ? ((ann.style.size || 20) / 1000) * 480
      : ['target', 'circle', 'cross', 'spotlight', 'magnifier'].includes(ann.type) && startPts[1]
        ? Math.hypot((startPts[1].x - startPts[0].x) * 480, (startPts[1].y - startPts[0].y) * 480 * (vh / vw)) : 0
    trackCancel.current = false
    setTrack({ running: true, fraction: 0, message: '', warn: false })
    let res
    try {
      res = await trackVideoPoint({
        video, start: startPts[0], from: t0, to, preset: presetId, objectRadius,
        onProgress: ({ fraction }) => setTrack((t) => ({ ...t, fraction })),
        shouldCancel: () => trackCancel.current,
      })
    } catch (err) {
      setTrack({ running: false, fraction: 0, warn: true, message: 'No se pudo seguir: ' + (err?.message || err) })
      return
    }
    const last = res.samples[res.samples.length - 1]
    if (res.samples.length < 2) {
      setTrack({ running: false, fraction: 0, warn: true, message: 'No se pudo seguir ni un instante: el objeto no se distingue bien de su entorno o se mueve muy rápido. Prueba con otro tipo («Balón», «Grupo») o dibuja en un fotograma más claro.' })
      return
    }
    const tracked = keyframesFromTrack(startPts, res.samples)
    let before = (ann.keyframes || []).filter((k) => k.t < t0 - 0.001)
    if (!before.length && t0 > ann.t0 + 0.001) before = [{ t: ann.t0, points: ann.points }]
    const endT = res.lostAt != null || res.cancelled ? last.t : ann.t1
    commitAnnotations((anns) => anns.map((a) => (a.id === ann.id ? { ...a, keyframes: [...before, ...tracked], t1: Math.max(endT, a.t0 + 0.5) } : a)))
    const fmt = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`
    setTrack({
      running: false, fraction: 1,
      warn: res.lostAt != null,
      message: res.lostAt != null
        ? `Seguido hasta ${fmt(last.t)}: ahí perdí al objeto (se tapó o cambió mucho). El dibujo termina ahí; corrige a mano o repite desde otro instante.`
        : res.cancelled ? `Seguimiento parado en ${fmt(last.t)}.` : `Seguido hasta ${fmt(last.t)}. Reprodúcelo para comprobarlo; si se desvía, mueve la figura en ese instante y se corrige.`,
    })
  }

  function patchSelected(patch) {
    if (!selectedAnn) return
    // ajustes seguidos del mismo elemento (p. ej. un deslizador) comparten una entrada de historial
    const now = Date.now()
    if (!(lastPatch.current.id === selectedAnn.id && now - lastPatch.current.ts < 800)) snapshot()
    lastPatch.current = { id: selectedAnn.id, ts: now }
    setProject((p) => ({
      ...p,
      annotations: p.annotations.map((a) => (a.id === selectedAnn.id ? { ...a, ...patch } : a)),
    }))
  }

  function changeSelected(next) {
    commitAnnotations((anns) => anns.map((a) => (a.id === next.id ? next : a)))
  }

  function deleteSelectedAnn() {
    if (!selectedAnn) return
    commitAnnotations((anns) => anns.filter((a) => a.id !== selectedAnn.id))
    setSelectedAnnId(null)
  }

  function duplicateSelectedAnn() {
    if (!selectedAnn) return
    const off = 0.025
    const shift = (pts) => pts.map((p) => ({ x: p.x + off, y: p.y + off }))
    const copy = {
      ...selectedAnn,
      id: uid(),
      points: shift(selectedAnn.points),
      keyframes: selectedAnn.keyframes.map((k) => ({ t: k.t, points: shift(k.points) })),
    }
    createAnn(copy)
  }

  function addKeyframeToSelected() {
    if (!selectedAnn) return
    changeSelected(addKeyframe(selectedAnn, videoRef.current?.currentTime || 0))
  }

  function clearAllAnnotations() {
    if (!confirm('¿Borrar todas las anotaciones de este análisis?')) return
    commitAnnotations(() => [])
    setSelectedAnnId(null)
  }

  function toggleTele(force) {
    const next = typeof force === 'boolean' ? force : !teleEditing
    setTeleEditing(next)
    if (next) {
      videoRef.current?.pause()
      if (layout.tagsDock !== 'right') setRightTab('draw') // con la botonera a la derecha no se le quita el sitio
    } else {
      setSelectedAnnId(null)
    }
  }

  function changeTool(id) {
    setTeleTool(id)
    if (id !== 'select') setSelectedAnnId(null)
  }

  // Abre la telestracion sobre una jugada: guarda antes sus cambios pendientes
  // y vincula a ella los dibujos nuevos.
  function drawOnEvent(evDraft) {
    if (taggingDraft && evDraft.id === taggingDraft.event.id) {
      addEvents(evDraft)
    } else if (editingEvent && evDraft.id === editingEvent.event.id) {
      setProject((p) => ({ ...p, events: p.events.map((e) => (e.id === evDraft.id ? evDraft : e)) }))
    }
    setTaggingDraft(null)
    setEditingEvent(null)
    seekTo(evDraft.time)
    setAnnEventId(evDraft.id)
    toggleTele(true)
  }

  function exportFramePng() {
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    const canvas = renderFrameCanvas(video, annotations, video.currentTime)
    canvas.toBlob((blob) => {
      if (blob) download(blob, `${project.name}_${Math.round(video.currentTime * 10) / 10}s.png`.replace(/\s+/g, '_'))
    }, 'image/png')
  }

  const contextEvent = annEventId ? project?.events.find((e) => e.id === annEventId) : null

  // ---------- Playlist ----------
  const selectedEvents = useMemo(
    () => selectedIds.map((id) => project?.events.find((e) => e.id === id)).filter(Boolean),
    [selectedIds, project],
  )

  // Pone en la playlist actual los cortes dados (p. ej. los de una lista generada)
  function loadPlaylist(ids, name = null) {
    setSelectedIds(ids)
    setPlaylistTitle(name)
    setRightTab('playlist')
  }

  function savePlaylists(criteriaList) {
    setProject((p) => {
      const have = new Set(p.playlists.map((pl) => pl.criteria.dim + '|' + pl.criteria.value))
      const add = criteriaList
        .filter((c) => !have.has(c.dim + '|' + c.value))
        .map((c) => ({ id: uid(), name: playlistName(c, { panels: p.panels, players: p.players, teams: p.teams }), criteria: c }))
      return add.length ? { ...p, playlists: [...p.playlists, ...add] } : p
    })
  }

  function deletePlaylist(id) {
    setProject((p) => ({ ...p, playlists: p.playlists.filter((pl) => pl.id !== id) }))
  }

  function toggleSelect(id) {
    setPlaylistTitle(null)
    setSelectedIds((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  }

  // Abre el dialogo de exportacion con las listas dadas ([{ name, events }])
  const openExport = (jobs) => setExportJobs(jobs.filter((j) => j.events.length))
  const savedListsAsJobs = () => project.playlists.map((pl) => ({
    name: pl.name,
    events: eventsFor(pl.criteria, project.events, { panels: project.panels, players: project.players, teams: project.teams }),
  }))

  function playSequential() {
    if (selectedEvents.length === 0) return
    const queue = selectedEvents.map((ev) => eventRange(ev, duration))
    sequenceRef.current = { queue, index: 0, loop: false }
    videoRef.current.currentTime = queue[0].start
    videoRef.current.play()
  }

  // Repite un corte en bucle (para revisar una accion una y otra vez)
  function loopEvent(ev) {
    const r = eventRange(ev, duration)
    sequenceRef.current = { queue: [r], index: 0, loop: true }
    videoRef.current.currentTime = r.start
    videoRef.current.play()
  }

  // ---------- Atajos de teclado ----------
  useEffect(() => {
    function onKeyDown(e) {
      const el = document.activeElement
      const tag = el?.tagName
      // escribiendo en un campo de texto o eligiendo en un desplegable: las teclas son suyas
      if (tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return
      const onInput = tag === 'INPUT'
      if (onInput && !['range', 'checkbox', 'radio', 'button'].includes(el.type)) return
      if (taggingDraft || editingEvent || showPanelsEditor || showRosterEditor || showExportModal || exportJobs || deleteAsk || showBackups || showBoard3d || showBoard2d || showBoardGk) return
      const ctrl = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()

      // saltos: Mayús + flecha = salta `jump` segundos; flecha sola = un fotograma (~25 fps)
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        seekBy((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? jump : 0.04))
        return
      }
      // sobre un deslizador, casilla o boton solo valen las flechas (arriba); el resto es suyo
      if (onInput) return

      if (e.code === 'Space') {
        e.preventDefault()
        togglePlay()
        return
      }

      if (!teleEditing && ctrl && (key === 'z' || key === 'y')) {
        e.preventDefault()
        if (key === 'y' || e.shiftKey) redoEvents()
        else undoEvents()
        return
      }

      if (teleEditing) {
        if (ctrl && key === 'z') { e.preventDefault(); if (e.shiftKey) redoAnn(); else undoAnn(); return }
        if (ctrl && key === 'y') { e.preventDefault(); redoAnn(); return }
        if (ctrl && key === 'd') { e.preventDefault(); duplicateSelectedAnn(); return }
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelectedAnn(); return }
        if (e.key === 'Escape') {
          // primero se suelta lo que haya (herramienta / seleccion); con nada que soltar, se sale del modo dibujo
          if (teleTool !== 'select' || selectedAnnId) { changeTool('select'); setSelectedAnnId(null) } else toggleTele(false)
          return
        }
        if (!ctrl && /^[1-8]$/.test(e.key)) {
          const color = PALETTE[Number(e.key) - 1]
          setTeleStyle((st) => ({ ...st, color }))
          if (selectedAnn) patchSelected({ style: { ...selectedAnn.style, color } })
          return
        }
        const t = !ctrl && TOOLS.find((x) => x.key === key)
        if (t) changeTool(t.id)
        return
      }
      if (ctrl && key === 'd') { e.preventDefault(); toggleTele(true); return } // entrar en modo dibujo

      // tecla de un boton: primero los del panel activo, luego los de los demas paneles
      const hit = resolveHotkey(project?.panels || [], activePanel?.id, e)
      if (hit) { e.preventDefault(); handleTag(hit.panel, hit.button) }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  if (!project) {
    return (
      <ProjectSetup
        projects={projects}
        onCreate={handleCreateProject}
        onOpen={openProject}
        onDelete={handleDeleteProject}
        onImport={handleImportProject}
      />
    )
  }

  const dashboard = (
    <DashboardPanel
      panels={project.panels}
      activePanelId={project.activePanelId}
      onSelectPanel={selectPanel}
      onTag={handleTag}
      onEditPanels={() => setShowPanelsEditor(true)}
      teams={project.teams}
      openPeriods={openPeriods}
      onCancelPeriod={cancelPeriod}
      currentTime={currentTime}
      onChangePanels={(panels) => setProject((p) => ({ ...p, panels }))}
      scale={layout.tagScale}
      onScale={(v) => setLayout({ tagScale: v })}
      cutDialog={cutDialog}
      onCutDialog={setCutDialog}
    />
  )
  const videoMissing = !videoUrl
  const quickEvent = quickCodeId ? project.events.find((e) => e.id === quickCodeId) : null
  const quickButton = quickEvent ? buttonOf(quickEvent, project.panels) : null

  return (
    <div className="lm-app">
      <TopBar
        projectName={project.name}
        onRename={(name) => setProject((p) => ({ ...p, name }))}
        onBackToProjects={backToProjects}
        onOpenExport={() => setShowExportModal(true)}
        onEditPanels={() => setShowPanelsEditor(true)}
        onEditRoster={() => setShowRosterEditor(true)}
        onImportNpa={() => setShowNpaImport(true)}
        onUndo={undoEvents}
        onRedo={redoEvents}
        canUndo={eventHistory.canUndo()}
        canRedo={eventHistory.canRedo()}
        onOpenBackups={() => setShowBackups(true)}
        onOpenBoard2d={() => {
          if (!project.boards2d?.length) setProject((p) => ({ ...p, boards2d: [createBoard2d('Pizarra 1')] }))
          setShowBoard2d(true)
        }}
        onOpenBoardGk={() => {
          if (!project.boardsGk?.length) setProject((p) => ({ ...p, boardsGk: [createBoard2d('Pizarra 1', 'porteria')] }))
          setShowBoardGk(true)
        }}
        onOpenBoard3d={() => {
          // la primera vez se crea una pizarra con los dos equipos ya colocados
          if (!project.boards3d?.length) setProject((p) => ({ ...p, boards3d: [createBoard('Pizarra 1')] }))
          setShowBoard3d(true)
        }}
        backupState={backup.indicator}
      />

      {saveError && (
        <div className="lm-banner lm-banner-danger">
          No se pudo guardar el análisis en este navegador (almacenamiento lleno o bloqueado). Pulsa
          «Copias» → «Descargar copia» para no perder el trabajo y libera espacio borrando análisis antiguos.
        </div>
      )}
      {backup.indicator.kind === 'reactivate' && (
        <div className="lm-banner lm-banner-warn">
          La copia automática en tu carpeta está en pausa (el navegador pide permiso de nuevo cada vez que lo abres).
          <button className="lm-btn lm-btn-sm" onClick={backup.reactivate}>Reactivar copia en carpeta</button>
        </div>
      )}

      <div className={`lm-layout ${layout.focus ? 'lm-layout-focus' : ''}`}>
        <div className="lm-layout-left">
          <VideoStage
            stageRef={stageRef}
            preset={activePreset}
            onPreset={applyPreset}
            panMode={teleEditing && teleTool === 'pan'}
            viewApiRef={viewApiRef}
            fullscreen={fullscreen}
            onToggleFullscreen={toggleFullscreen}
            focus={layout.focus}
            onToggleFocus={() => setLayout((l) => ({ focus: !l.focus }))}
            rightOpen={layout.rightOpen}
            onToggleRight={() => setLayout((l) => ({ rightOpen: !l.rightOpen, focus: false }))}
            videoRef={videoRef}
            videoUrl={videoUrl}
            videoMissing={videoMissing}
            videoName={project.videoName}
            videoError={videoError}
            onPickVideo={attachVideo}
            onVideoError={handleVideoError}
            playing={playing}
            currentTime={currentTime}
            duration={duration}
            rate={rate}
            onTogglePlay={togglePlay}
            onSeekBy={seekBy}
            jump={jump}
            jumpOptions={JUMPS}
            onSetJump={changeJump}
            onSeekTo={seekTo}
            onSetRate={setPlaybackRate}
            onLoadedMetadata={handleLoadedMetadata}
            onTimeUpdate={handleTimeUpdate}
            onTogglePlayState={setPlaying}
            teleEditing={teleEditing}
            onToggleTele={() => toggleTele()}
            overlay={
              <TelestratorOverlay
                videoRef={videoRef}
                annotations={annotations}
                editing={teleEditing}
                tool={teleTool}
                style={teleStyle}
                defaultDuration={teleDuration}
                selectedId={selectedAnnId}
                eventId={annEventId}
                playing={playing}
                onSelect={setSelectedAnnId}
                onCreate={createAnn}
                onGestureStart={beginGesture}
                onLiveUpdate={liveUpdate}
                onPatch={patchAnnotation}
                onErase={eraseAnnotation}
              />
            }
            toolbar={teleEditing ? (
              <TeleToolbar
                tool={teleTool}
                onTool={changeTool}
                style={teleStyle}
                onStyle={(patch) => setTeleStyle((st) => ({ ...st, ...patch }))}
                selected={selectedAnn}
                onPatchSelected={patchSelected}
                duration={teleDuration}
                onDuration={setTeleDuration}
                sticky={teleSticky}
                onSticky={setTeleSticky}
                autoNumber={autoNumber}
                onAutoNumber={setAutoNumber}
                canUndo={past.current.length > 0}
                canRedo={future.current.length > 0}
                onUndo={undoAnn}
                onRedo={redoAnn}
                onExit={() => toggleTele(false)}
                onDeleteSelected={deleteSelectedAnn}
                onDuplicateSelected={duplicateSelectedAnn}
                onClearVisible={clearVisibleAnnotations}
                visibleCount={annotations.filter((a) => isVisible(a, currentTime)).length}
                track={track}
                onTrack={runTracking}
                onCancelTrack={() => { trackCancel.current = true }}
                compact={layout.tbCompact}
                onToggleCompact={() => setLayout((l) => ({ tbCompact: !l.tbCompact }))}
              />
            ) : null}
          />
          {quickEvent && quickButton && (
            <QuickCodeBar
              key={quickEvent.id}
              event={quickEvent}
              button={quickButton}
              onSet={setEventTag}
              onSetGoalZone={setGoalZone}
              onOpenForm={() => { setQuickCodeId(null); openEditEvent(quickEvent) }}
              onClose={() => setQuickCodeId(null)}
            />
          )}
          <Timeline
            duration={duration}
            currentTime={currentTime}
            events={project.events}
            onSeek={seekTo}
            onSelectEvent={openEditEvent}
            open={layout.timelineOpen}
            onToggle={() => setLayout((l) => ({ timelineOpen: !l.timelineOpen }))}
          />
          {tagsVisible && (
            <Splitter
              axis="y"
              onStart={() => { dragStart.current = layout.tagsH }}
              onResize={(d) => setLayout({ tagsH: dragStart.current - d })}
              onReset={() => setLayout({ tagsH: 260 })}
              title="Arrastra para dar más o menos sitio a las etiquetas (doble clic: restablecer)"
            />
          )}
          {!dockRight && (
          <div className={`lm-tags-wrap ${tagsVisible ? '' : 'lm-tags-wrap-min'}`} style={tagsVisible ? { height: layout.tagsH } : undefined}>
            <button
              className="lm-tags-toggle"
              onClick={() => setLayout((l) => ({ tagsOpen: layout.focus ? true : !l.tagsOpen, focus: false }))}
              title={tagsVisible ? 'Minimizar las etiquetas (más sitio para el vídeo)' : 'Mostrar las etiquetas'}
            >
              {tagsVisible ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
              Etiquetas{!tagsVisible ? ' (minimizadas: las teclas rápidas siguen funcionando)' : ''}
            </button>
            {tagsVisible && (
              <div className="lm-tags-scroll">
                {dashboard}
              </div>
            )}
          </div>
          )}
        </div>

        {rightVisible && (
          <Splitter
            axis="x"
            onStart={() => { dragStart.current = layout.rightW }}
            onResize={(d) => setLayout({ rightW: dragStart.current - d })}
            onReset={() => setLayout({ rightW: 460 })}
            title="Arrastra para ensanchar o estrechar el panel derecho (doble clic: restablecer)"
          />
        )}
        <div className="lm-layout-right" style={rightVisible ? { width: layout.rightW } : undefined} hidden={!rightVisible}>
          <div className="lm-right-tabs">
            {dockRight && <button className={`lm-tab ${rightTab === 'tags' ? 'lm-tab-active' : ''}`} onClick={() => setRightTab('tags')}>Botonera</button>}
            <button className={`lm-tab ${rightTab === 'events' ? 'lm-tab-active' : ''}`} onClick={() => setRightTab('events')}>Jugadas</button>
            <button className={`lm-tab ${rightTab === 'draw' ? 'lm-tab-active' : ''}`} onClick={() => setRightTab('draw')}>Dibujo</button>
            <button className={`lm-tab ${rightTab === 'playlist' ? 'lm-tab-active' : ''}`} onClick={() => setRightTab('playlist')}>
              Playlist{selectedEvents.length > 0 ? ` (${selectedEvents.length})` : ''}
            </button>
            <button className={`lm-tab ${rightTab === 'stats' ? 'lm-tab-active' : ''}`} onClick={() => setRightTab('stats')}>Stats</button>
          </div>

          {rightTab === 'tags' && dockRight && <div className="lm-tags-scroll lm-right-tags">{dashboard}</div>}
          {rightTab === 'events' && (
            <EventsList
              events={project.events}
              panels={project.panels}
              players={project.players}
              teams={project.teams}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelect}
              onSelectMany={(ids) => loadPlaylist(ids)}
              onSeek={seekTo}
              onEdit={openEditEvent}
              onLoop={loopEvent}
              onDelete={deleteEvent}
              onExport={openExport}
            />
          )}
          {rightTab === 'draw' && (
            <TelestratorPanel
              editing={teleEditing}
              onToggleEditing={() => toggleTele()}
              style={teleStyle}
              onStyle={(patch) => setTeleStyle((s) => ({ ...s, ...patch }))}
              defaultDuration={teleDuration}
              onDefaultDuration={setTeleDuration}
              annotations={annotations}
              selected={selectedAnn}
              onSelect={setSelectedAnnId}
              onSeek={seekTo}
              currentTime={currentTime}
              onPatchSelected={patchSelected}
              onChangeSelected={changeSelected}
              onDeleteSelected={deleteSelectedAnn}
              onDuplicateSelected={duplicateSelectedAnn}
              onAddKeyframe={addKeyframeToSelected}
              canUndo={past.current.length > 0}
              canRedo={future.current.length > 0}
              onUndo={undoAnn}
              onRedo={redoAnn}
              onExportFrame={exportFramePng}
              contextEvent={contextEvent}
              onClearContext={() => setAnnEventId(null)}
              onClearAll={clearAllAnnotations}
              onPatchAnnotation={patchAnnotation}
              onReorder={reorderAnnotation}
            />
          )}
          {rightTab === 'playlist' && (
            <PlaylistPanel
              selectedEvents={selectedEvents}
              onReorder={setSelectedIds}
              onRemove={(id) => { setPlaylistTitle(null); setSelectedIds((s) => s.filter((x) => x !== id)) }}
              onPlaySequential={playSequential}
              onExport={() => openExport([{ name: playlistTitle || 'Playlist', events: selectedEvents }])}
              panels={project.panels}
              onSetTag={setEventTag}
              generator={{
                events: project.events,
                panels: project.panels,
                players: project.players,
                teams: project.teams,
                playlists: project.playlists,
                onLoad: loadPlaylist,
                onSave: savePlaylists,
                onDeleteSaved: deletePlaylist,
                onExport: openExport,
              }}
            />
          )}
          {rightTab === 'stats' && <StatsPanel events={project.events} panels={project.panels} teams={project.teams} />}
        </div>
      </div>

      {showPanelsEditor && (
        <DashboardEditor
          panels={project.panels}
          teams={project.teams}
          onTeams={(teams) => setProject((p) => ({ ...p, teams }))}
          onChange={(panels) => setProject((p) => ({ ...p, panels }))}
          onClose={() => setShowPanelsEditor(false)}
        />
      )}

      {taggingDraft && (
        <EventEditorModal
          event={taggingDraft.event}
          fields={taggingDraft.fields}
          zoneEnabled={taggingDraft.zoneEnabled}
          goalZoneEnabled={taggingDraft.goalZoneEnabled}
          playerEnabled={taggingDraft.playerEnabled}
          categoryName={taggingDraft.categoryName}
          onAddPlayer={(pl) => setProject((p) => ({ ...p, players: [...p.players, pl] }))}
          isCut={!!taggingDraft.isCut}
          cutDialog={cutDialog}
          onCutDialog={setCutDialog}
          players={project.players}
          teams={project.teams}
          linkedDrawings={0}
          getVideoTime={() => videoRef.current?.currentTime || 0}
          onSave={saveTaggingDraft}
          onClose={cancelTagging}
          onDraw={drawOnEvent}
        />
      )}

      {editingEvent && (
        <EventEditorModal
          event={editingEvent.event}
          fields={editingEvent.fields}
          zoneEnabled={editingEvent.zoneEnabled}
          goalZoneEnabled={editingEvent.goalZoneEnabled}
          playerEnabled={editingEvent.playerEnabled}
          categoryName={editingEvent.categoryName}
          onAddPlayer={(pl) => setProject((p) => ({ ...p, players: [...p.players, pl] }))}
          players={project.players}
          teams={project.teams}
          linkedDrawings={annotations.filter((a) => a.eventId === editingEvent.event.id).length}
          getVideoTime={() => videoRef.current?.currentTime || 0}
          onSave={saveEditedEvent}
          onClose={() => setEditingEvent(null)}
          onDelete={deleteEvent}
          onDraw={drawOnEvent}
        />
      )}

      {showRosterEditor && (
        <RosterEditor
          players={project.players}
          onChange={(players) => setProject((p) => ({ ...p, players }))}
          onClose={() => setShowRosterEditor(false)}
        />
      )}

      {showNpaImport && (
        <NpaImportModal
          project={project}
          duration={duration}
          getVideoTime={() => videoRef.current?.currentTime || 0}
          onSeek={seekTo}
          onProjectChange={(fn) => setProject((p) => fn(p))}
          onClose={() => setShowNpaImport(false)}
        />
      )}

      {showExportModal && (
        <ExportModal
          project={project}
          onClose={() => setShowExportModal(false)}
          onExportClips={() => { setShowExportModal(false); openExport([{ name: 'Todas las jugadas', events: [...project.events].sort((a, b) => a.time - b.time) }]) }}
          onExportLists={() => { setShowExportModal(false); openExport(savedListsAsJobs()) }}
        />
      )}

      {deleteAsk && (
        <DeleteEventModal
          event={deleteAsk.event}
          clones={deleteAsk.clones}
          teams={project.teams}
          onOnly={() => { removeEvents([deleteAsk.event.id]); say('Jugada borrada (sus clones se conservan) · Deshacer: Ctrl+Z') }}
          onAll={() => { removeEvents([deleteAsk.event.id, ...deleteAsk.clones.map((c) => c.id)]); say(`Borradas la jugada y ${deleteAsk.clones.length} clon${deleteAsk.clones.length > 1 ? 'es' : ''} · Deshacer: Ctrl+Z`) }}
          onCancel={() => setDeleteAsk(null)}
        />
      )}

      {showBoard2d && project.boards2d?.length > 0 && (
        <Suspense fallback={<div className="lm-b3d lm-b3d-loading">Cargando la pizarra 2D…</div>}>
          <Board2DModal
            mode="2d"
            boards={project.boards2d}
            onChange={(boards2d) => setProject((p) => ({ ...p, boards2d }))}
            onClose={() => setShowBoard2d(false)}
          />
        </Suspense>
      )}

      {showBoardGk && project.boardsGk?.length > 0 && (
        <Suspense fallback={<div className="lm-b3d lm-b3d-loading">Cargando la pizarra de porteros…</div>}>
          <Board2DModal
            mode="porteros"
            boards={project.boardsGk}
            onChange={(boardsGk) => setProject((p) => ({ ...p, boardsGk }))}
            onClose={() => setShowBoardGk(false)}
          />
        </Suspense>
      )}

      {showBoard3d && project.boards3d?.length > 0 && (
        <Suspense fallback={<div className="lm-b3d lm-b3d-loading">Cargando la pizarra 3D…</div>}>
          <Board3DModal
            boards={project.boards3d}
            projectName={project.name}
            onChange={(boards3d) => setProject((p) => ({ ...p, boards3d }))}
            onClose={() => setShowBoard3d(false)}
          />
        </Suspense>
      )}

      {showBackups && (
        <BackupModal
          project={project}
          backup={backup}
          onRestore={(restored) => { setShowBackups(false); handleRestoreSnapshot(restored) }}
          onClose={() => setShowBackups(false)}
        />
      )}

      {toast && <div key={toast.id} className="lm-toast" role="status">{toast.text}</div>}

      {exportJobs && (
        <ExportClipsModal
          project={project}
          videoFile={videoFile}
          annotations={annotations}
          duration={duration}
          jobs={exportJobs}
          onClose={() => setExportJobs(null)}
        />
      )}
    </div>
  )
}
