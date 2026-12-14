import { useEffect, useRef, useState } from 'react'
import { SELECCIONES, ETIQUETAS, crearObservacion, marcarAsistencia, convocar, responder, crearEvento, crearRecordatorio, listarSesiones, listarConvocatorias, frasesSensibles } from './db.js'
import { proponer, frases } from './extraer.js'
import { hoy } from './Anotar.jsx'
import { transcribir } from './transcribir.js'

const SEL = Object.fromEntries(SELECCIONES)
const TIPOS = [['observacion', 'Observación'], ['asistencia', 'Asistencia'], ['convocatoria', 'Convocatoria'], ['calendario', 'Calendario'], ['tarea', 'Tarea mía'], ['nada', 'No guardar']]
const ASIS = [['presente', 'Vino'], ['avisado', 'Avisó'], ['ausente', 'Faltó']]
const CONV = [['convocado', 'Añadir a la lista'], ['confirmado', 'Confirma'], ['no_disponible', 'No puede']]
const EVENTO = [['partido', 'Partido'], ['entrenamiento', 'Entrenamiento'], ['concentracion', 'Concentración'], ['campeonato', 'Campeonato'], ['viaje', 'Viaje'], ['reunion', 'Reunión'], ['otro', 'Otro']]
const opciones = (l) => l.map(([k, t]) => <option key={k} value={k}>{t}</option>)

// Grabar o subir → escribir lo dicho → propuestas → revisar → guardar lo marcado. El audio no se guarda ni sale del equipo.
export default function Audio({ uid, usuario, jugadores, mensaje }) {
  const [url, setUrl] = useState('')
  const [grabando, setGrabando] = useState(false)
  const [texto, setTexto] = useState('')
  const [props, setProps] = useState([])
  const [sesiones, setSesiones] = useState([])
  const [convs, setConvs] = useState([])
  const [aviso, setAviso] = useState('')
  const grabadora = useRef(null)
  const [audio, setAudio] = useState(null)
  const [idioma, setIdioma] = useState('spanish')
  const [transcribiendo, setTranscribiendo] = useState(false)
  const cargarAudio = (blob) => { setAudio(blob); setUrl(URL.createObjectURL(blob)) }
  const pasarATexto = async () => {
    setTranscribiendo(true); setAviso('')
    try {
      const t = await transcribir(audio, idioma)
      if (t) setTexto((antes) => (antes ? antes + ' ' : '') + t)
      else setAviso('No se ha entendido nada en el audio.')
    } catch (e) { setAviso(mensaje(e)) }
    setTranscribiendo(false)
  }
  useEffect(() => { listarSesiones(uid).then((s) => setSesiones(s.filter((x) => !x.borrada))).catch(() => {}); listarConvocatorias(uid).then((c) => setConvs(c.filter((x) => !x.borrada))).catch(() => {}) }, [uid])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  useEffect(() => () => grabadora.current?.stream.getTracks().forEach((t) => t.stop()), [])

  const grabar = async () => {
    if (grabando) { grabadora.current.stop(); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }), trozos = [], g = new MediaRecorder(stream)
      g.ondataavailable = (e) => trozos.push(e.data)
      g.onstop = () => { stream.getTracks().forEach((t) => t.stop()); setGrabando(false); cargarAudio(new Blob(trozos, { type: g.mimeType })) }
      grabadora.current = g; g.start(); setGrabando(true); setAviso('')
    } catch { setAviso('No se pudo usar el micrófono (permiso denegado o no disponible).') }
  }

  const mios = jugadores.filter((j) => j.seleccion && (!usuario.sel || j.seleccion === usuario.sel))
  const nombre = (j) => `${j.dorsal != null ? j.dorsal + ' · ' : ''}${j.nombre} ${j.apellidos}${usuario.sel ? '' : ' (' + SEL[j.seleccion] + ')'}`
  const extraer = async () => {
    try {
      const sensibles = await frasesSensibles(uid, frases(texto)), ahora = new Date()
      const ultima = sesiones.find((s) => new Date(s.inicio) <= ahora), proxima = [...convs].reverse().find((c) => new Date(c.inicio) >= ahora)
      const r = proponer(texto, mios, { sensible: (f) => sensibles.has(frases(texto).indexOf(f)) }).map((p) => ({ ...p,
        sesion: ultima?.id || '', convocatoria: proxima?.id || '', seleccion: usuario.sel || 'sub14', guardar: false, hecho: false }))
      setProps(r.map((p) => ({ ...p, guardar: !falta(p) })))
      setAviso(r.length ? '' : 'No hay nada que proponer.')
    } catch (e) { setAviso(mensaje(e)) }
  }
  // Qué le falta a una propuesta para poder guardarse: si no se sabe de quién habla, se pregunta.
  const falta = (p) => p.salud ? 'menciona datos de salud: FíoGal no los guarda'
    : p.tipo === 'nada' ? 'no se guardará'
    : ['observacion', 'asistencia', 'convocatoria'].includes(p.tipo) && !p.jugador ? (p.candidatos.length > 1 ? '¿De cuál de ellos hablas?' : '¿De qué jugador hablas?')
    : p.tipo === 'asistencia' && !p.sesion ? '¿En qué sesión? Créala antes en «Sesiones».'
    : p.tipo === 'convocatoria' && !p.convocatoria ? '¿En qué convocatoria? Créala antes en «Convocatorias».'
    : p.tipo === 'calendario' && !p.fecha ? '¿Qué día?' : ''

  const cambiar = (i, cambio) => setProps((l) => l.map((p) => { if (p.i !== i) return p; const n = { ...p, ...cambio }; if ('guardar' in cambio) return n; return { ...n, guardar: !falta(n) } }))
  const escribir = async (p) => {
    const j = mios.find((x) => x.id === p.jugador)
    if (p.tipo === 'observacion') return crearObservacion(uid, { jugador: j.id, seleccion: j.seleccion, fecha: p.fecha && p.fecha < hoy() ? p.fecha : hoy(), etiqueta: p.etiqueta, texto: p.texto })
    if (p.tipo === 'asistencia') return marcarAsistencia(uid, p.sesion, [j.id], p.estado || 'presente')
    if (p.tipo === 'convocatoria') return (p.estado || 'convocado') === 'convocado' ? convocar(uid, p.convocatoria, j.id) : responder(uid, p.convocatoria, j.id, p.estado)
    if (p.tipo === 'calendario') return crearEvento(uid, { seleccion: p.seleccion, tipo: p.evento || 'otro', titulo: p.texto.slice(0, 120), inicio: `${p.fecha}T${p.hora || '10:00'}` })
    return crearRecordatorio(uid, p.texto.slice(0, 200), p.fecha)
  }
  const marcadas = props.filter((p) => p.guardar && !p.hecho && !falta(p))
  const guardar = async () => {
    let fallos = 0
    for (const p of marcadas) {
      try { await escribir(p); setProps((l) => l.map((x) => x.i === p.i ? { ...x, hecho: true, error: '' } : x)) }
      catch (e) { fallos++; setProps((l) => l.map((x) => x.i === p.i ? { ...x, error: mensaje(e) } : x)) }
    }
    setAviso(fallos ? `${fallos} no se pudieron guardar: revisa el motivo en cada una.` : 'Guardado lo marcado.')
  }

  return (
    <section className="limites">
      <h2>Nota de audio</h2>
      <div className="rapida">
        <button type="button" className={grabando ? '' : 'primario'} onClick={grabar}>{grabando ? '■ Parar grabación' : '● Grabar'}</button>
        <label>o subir un audio <input type="file" accept="audio/*" onChange={(e) => { const f = e.target.files[0]; if (f) cargarAudio(f) }} /></label>
        {url && <audio controls src={url} />}
        {audio && <>
          <label>Idioma del audio <select value={idioma} onChange={(e) => setIdioma(e.target.value)}><option value="spanish">Castellano</option><option value="galician">Galego</option></select></label>
          <button type="button" disabled={transcribiendo} onClick={pasarATexto}>{transcribiendo ? 'Transcribiendo… (la primera vez tarda más)' : 'Transcribir en este equipo'}</button>
        </>}
        <p className="muted">El audio se transcribe en este equipo y no se guarda ni se envía. El texto puede salir con errores, sobre todo en nombres: revísalo antes de proponer. El dictado del teclado del móvil, en cambio, sí puede enviar la voz a Google o Apple.</p>
        <label>Transcripción <textarea rows={6} maxLength={4000} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="El 5 elige bien el pase. Diego no vino y avisó. Hay que pedir el pabellón mañana." /></label>
        <button type="button" disabled={!texto.trim()} onClick={extraer}>Proponer anotaciones</button>
      </div>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      {props.length > 0 && <>
        <p className="muted">Nada se ha guardado todavía. Revisa cada propuesta.</p>
        {props.map((p) => { const porque = falta(p); const lista = p.candidatos.length > 1 ? p.candidatos : mios; return (
          <div key={p.i} className={'tarjeta rapida propuesta' + (p.hecho ? ' borrada' : '')}>
            <label className="fila"><input type="checkbox" checked={p.hecho || (p.guardar && !porque)} disabled={!!porque || p.hecho} onChange={() => cambiar(p.i, { guardar: !p.guardar })} /> {p.hecho ? 'Guardado' : 'Guardar'}</label>
            <div>«{p.frase}»</div>
            {p.salud ? <div className="bloquea">✗ {porque}</div> : !p.hecho && <>
              <label>Anotar como <select value={p.tipo} onChange={(e) => cambiar(p.i, { tipo: e.target.value, estado: undefined })}>{opciones(TIPOS)}</select></label>
              {['observacion', 'asistencia', 'convocatoria'].includes(p.tipo) && <label>Jugador <select value={p.jugador || ''} onChange={(e) => cambiar(p.i, { jugador: e.target.value || null })}><option value="">— elegir —</option>{lista.map((j) => <option key={j.id} value={j.id}>{nombre(j)}</option>)}</select></label>}
              {p.tipo === 'observacion' && <label>Etiqueta <select value={p.etiqueta} onChange={(e) => cambiar(p.i, { etiqueta: e.target.value })}>{opciones(ETIQUETAS)}</select></label>}
              {p.tipo === 'asistencia' && <><label>Sesión <select value={p.sesion} onChange={(e) => cambiar(p.i, { sesion: e.target.value })}><option value="">—</option>{sesiones.map((s) => <option key={s.id} value={s.id}>{new Date(s.inicio).toLocaleDateString('es-ES')} · {s.titulo}</option>)}</select></label>
                <label>Estado <select value={p.estado || 'presente'} onChange={(e) => cambiar(p.i, { estado: e.target.value })}>{opciones(ASIS)}</select></label></>}
              {p.tipo === 'convocatoria' && <><label>Convocatoria <select value={p.convocatoria} onChange={(e) => cambiar(p.i, { convocatoria: e.target.value })}><option value="">—</option>{convs.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}</select></label>
                <label>Qué <select value={p.estado || 'convocado'} onChange={(e) => cambiar(p.i, { estado: e.target.value })}>{opciones(CONV)}</select></label></>}
              {p.tipo === 'calendario' && <><label>Categoría <select value={p.seleccion} onChange={(e) => cambiar(p.i, { seleccion: e.target.value })}>{opciones(SELECCIONES)}</select></label>
                <label>Tipo <select value={p.evento || 'otro'} onChange={(e) => cambiar(p.i, { evento: e.target.value })}>{opciones(EVENTO)}</select></label>
                <label>Hora <input type="time" value={p.hora || '10:00'} onChange={(e) => cambiar(p.i, { hora: e.target.value })} /></label></>}
              {['calendario', 'tarea'].includes(p.tipo) && <label>Día <input type="date" value={p.fecha || ''} onChange={(e) => cambiar(p.i, { fecha: e.target.value })} /></label>}
              {['observacion', 'calendario', 'tarea'].includes(p.tipo) && <label>Texto <input maxLength={p.tipo === 'observacion' ? 300 : p.tipo === 'tarea' ? 200 : 120} value={p.texto} onChange={(e) => cambiar(p.i, { texto: e.target.value })} /></label>}
              {porque && p.tipo !== 'nada' && <div className="advierte">{porque}</div>}
              {p.error && <div className="bloquea">{p.error}</div>}
            </>}
          </div>) })}
        <button type="button" className="boton-enlace" disabled={!marcadas.length} onClick={guardar}>Guardar {marcadas.length} marcadas</button>
      </>}
    </section>
  )
}
