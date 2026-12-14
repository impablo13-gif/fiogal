import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { createBoard as createBoard3d } from './pizarras/board3d/boardModel.js'
import { createBoard as createBoard2d } from './pizarras/board2d/boardModel.js'
import { createProject, normalizeProject } from './pizarras/proyecto.js'
import { listar, guardar, borrar, exportarJSON, leerJSON } from './almacen.js'

// Las pizarras son pesadas (three.js): se cargan solo al abrirlas.
const Board2DModal = lazy(() => import('./pizarras/Board2DModal.jsx'))
const Board3DModal = lazy(() => import('./pizarras/Board3DModal.jsx'))

const TIPOS = [
  { id: '2d', clave: 'boards2d', titulo: 'Pizarra 2D', icono: '◫', crear: () => createBoard2d('Pizarra 1'),
    texto: 'Pista completa, media pista o pista blanca. Fichas con orientación corporal, muñecos articulados, flechas de pase, desplazamiento y tiro, y animación por fotogramas con exportación a PNG y vídeo.' },
  { id: 'gk', clave: 'boardsGk', titulo: 'Pizarra de porteros', icono: '◩', crear: () => createBoard2d('Pizarra 1', 'porteria'),
    texto: 'Plano de portería frontal, cenital y de perfil, con zonas de finalización, ángulo de tiro y marcas de gol y parada. Misma herramienta que la 2D, con sus fondos propios.' },
  { id: '3d', clave: 'boards3d', titulo: 'Pizarra 3D', icono: '◈', crear: () => createBoard3d('Pizarra 1'),
    texto: 'Pista de fútbol sala a escala real (40 × 20 m) con dos equipos de cinco, balón y conos; cámara libre, sistemas de partida (3-1, 4-0, 2-2, rombo), zonas 1-2-3 y animación con trayectorias.' },
]

function Logo({ className }) {
  return (
    <svg className={className} viewBox="0 0 480 140" role="img" aria-label="FíoGal">
      <defs><linearGradient id="gHilo" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#5ec8ff" /><stop offset=".55" stopColor="#7cf0b0" /><stop offset="1" stopColor="#ffd166" /></linearGradient></defs>
      <g fill="none" stroke="#fff" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round">
        <path d="M34 104V28h48M34 64h38" /><path d="M112 56v48" /><circle cx="182" cy="80" r="27" />
        <path d="M286 63A29 29 0 1 0 291 80H266" /><circle cx="346" cy="84" r="22" /><path d="M368 60v44" /><path d="M402 28v76" />
      </g>
      <path d="M104 28l17-15" fill="none" stroke="url(#gHilo)" strokeWidth="9" strokeLinecap="round" />
      <path d="M182 68l8.5 6.2-3.2 10h-10.6l-3.2-10z" fill="none" stroke="#bcd2f2" strokeWidth="3" strokeLinejoin="round" />
      <path d="M14 122C84 108 142 134 226 120S352 106 420 122 460 128 468 112" fill="none" stroke="url(#gHilo)" strokeWidth="5" strokeLinecap="round" />
      <circle cx="468" cy="112" r="6" fill="#ffd166" />
    </svg>
  )
}

export default function App() {
  const [docs, setDocs] = useState(null)       // null = cargando
  const [docId, setDocId] = useState(null)
  const [abierta, setAbierta] = useState(null) // id del tipo abierto
  const [aviso, setAviso] = useState('')
  const guardado = useRef(null)
  const doc = docs?.find((d) => d.id === docId) || null

  useEffect(() => {
    let vivo = true
    ;(async () => {
      try {
        let lista = (await listar()).map(normalizeProject)
        if (!lista.length) { const d = createProject('Mis pizarras'); await guardar(d); lista = [d] }
        lista.sort((a, b) => a.createdAt - b.createdAt)
        if (vivo) { setDocs(lista); setDocId(lista[0].id) }
      } catch (e) { if (vivo) { setDocs([]); setAviso('No se pudo abrir el almacén local del navegador: ' + e.message) } }
    })()
    return () => { vivo = false }
  }, [])

  // Guardado automático (a los 600 ms de dejar de tocar).
  const cambiar = useCallback((id, parche) => {
    setDocs((ds) => ds.map((d) => (d.id === id ? { ...d, ...parche } : d)))
    clearTimeout(guardado.current)
    guardado.current = setTimeout(() => {
      setDocs((ds) => { const d = ds.find((x) => x.id === id); if (d) guardar(d).catch((e) => setAviso('No se pudo guardar: ' + e.message)); return ds })
    }, 600)
  }, [])

  const abrir = (tipo) => {
    if (!doc[tipo.clave]?.length) cambiar(doc.id, { [tipo.clave]: [tipo.crear()] })
    setAbierta(tipo.id)
  }
  const nuevoDoc = async () => {
    const nombre = window.prompt('Nombre del documento de pizarras (por ejemplo «ABP · saque de esquina» o «Plan Sub-12 jornada 3»)', 'Mis pizarras')
    if (!nombre) return
    const d = createProject(nombre.slice(0, 80)); await guardar(d); setDocs((ds) => [...ds, d]); setDocId(d.id)
  }
  const eliminar = async () => {
    if (docs.length < 2) { setAviso('Debe quedar al menos un documento.'); return }
    if (!window.confirm('¿Borrar el documento «' + doc.name + '» con todas sus pizarras? No se puede deshacer.')) return
    await borrar(doc.id); const resto = docs.filter((d) => d.id !== doc.id); setDocs(resto); setDocId(resto[0].id)
  }
  const importar = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    try {
      const d = normalizeProject(await leerJSON(f)); d.id = createProject().id; d.name = (d.name || 'Importado') + ' (importado)'
      await guardar(d); setDocs((ds) => [...ds, d]); setDocId(d.id); setAviso('')
    } catch (err) { setAviso('No se pudo importar: ' + err.message) }
  }

  if (!docs) return <div className="cargando">Cargando…</div>
  if (!doc) return <div className="cargando">{aviso || 'Sin documentos.'}</div>
  const cerrar = () => setAbierta(null)
  const cargando = (t) => <div className="lm-b3d lm-b3d-loading">Cargando la {t}…</div>

  return (
    <>
      <header className="hdr">
        <Logo className="logo" />
        <div className="lema">Selecciones gallegas de fútbol sala<small>Pizarras tácticas</small></div>
      </header>
      <main className="pagina">
        <div className="aviso aviso-rojo"><b>Privacidad.</b> No escribas nombres de jugadores en las pizarras: usa dorsales o funciones (portero, cierre, ala, pívot). Las pizarras de este prototipo se guardan <b>solo en este navegador</b>; usa Exportar para tener una copia.</div>
        {aviso && <div className="aviso">{aviso}</div>}
        <div className="barra">
          <label>Documento <select id="selDoc" value={docId} onChange={(e) => setDocId(e.target.value)}>{docs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <button onClick={nuevoDoc}>+ Nuevo</button>
          <button onClick={() => exportarJSON(doc)}>Exportar</button>
          <label className="boton">Importar<input type="file" accept=".json,application/json" onChange={importar} hidden /></label>
          <button className="peligro" onClick={eliminar}>Borrar documento</button>
        </div>
        <h1>Pizarras</h1>
        <p className="sub">Las pizarras del flujo NPA STATS → Atalaya, ahora en FíoGal. Elige una para abrirla.</p>
        <div className="aviso" style={{borderLeftColor:"#0a7cff"}}><b>Análisis de vídeo.</b> Etiquetado por paneles, línea de tiempo, telestración, importación de NPA STATS y exportación de clips, todo en el navegador. <a href="atalaya.html"><b>Abrir el análisis de vídeo →</b></a></div>
        <div className="rejilla">
          {TIPOS.map((t) => (
            <article key={t.id} className="tarjeta" data-tipo={t.id}>
              <div className="icono">{t.icono}</div><h2>{t.titulo}</h2><p>{t.texto}</p>
              <p className="cuenta">{doc[t.clave]?.length || 0} pizarra{(doc[t.clave]?.length || 0) === 1 ? '' : 's'} en este documento</p>
              <button className="primario" onClick={() => abrir(t)}>Abrir {t.titulo.toLowerCase()}</button>
            </article>
          ))}
        </div>
        <p className="pie">Portadas de Atalaya (noia-longomatch). No incluyen seguimiento automático de jugadores ni calibración de la pista. Las poses de los muñecos de portero son genéricas y no están validadas por un entrenador de porteros.</p>
      </main>

      {abierta === '2d' && doc.boards2d?.length > 0 && (
        <Suspense fallback={cargando('pizarra 2D')}><Board2DModal mode="2d" boards={doc.boards2d} onChange={(boards2d) => cambiar(doc.id, { boards2d })} onClose={cerrar} /></Suspense>)}
      {abierta === 'gk' && doc.boardsGk?.length > 0 && (
        <Suspense fallback={cargando('pizarra de porteros')}><Board2DModal mode="porteros" boards={doc.boardsGk} onChange={(boardsGk) => cambiar(doc.id, { boardsGk })} onClose={cerrar} /></Suspense>)}
      {abierta === '3d' && doc.boards3d?.length > 0 && (
        <Suspense fallback={cargando('pizarra 3D')}><Board3DModal boards={doc.boards3d} projectName={doc.name} onChange={(boards3d) => cambiar(doc.id, { boards3d })} onClose={cerrar} /></Suspense>)}
    </>
  )
}
