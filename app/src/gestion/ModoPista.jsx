import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Pista } from './Plan.jsx'
import { reloj } from './plan.js'
import { hoy } from './Anotar.jsx'
import { ETIQUETAS, crearObservacion } from './db.js'

// Pantalla para dirigir el entreno: tarea actual, cronómetro y anotación con un toque sobre el jugador.
export default function ModoPista({ uid, s, tareas, jugadores, mensaje, cerrar }) {
  const [i, setI] = useState(0)
  const segundos = (n) => (Number(tareas[n]?.min) || 0) * 60
  const [resto, setResto] = useState(() => segundos(0))
  const [fin, setFin] = useState(null)        // momento en que acaba; contar contra el reloj aguanta la app en segundo plano
  const [jugador, setJugador] = useState(null)
  const [etiqueta, setEtiqueta] = useState('')
  const [texto, setTexto] = useState('')
  const [aviso, setAviso] = useState('')
  const audio = useRef(null)
  const t = tareas[i]

  useEffect(() => {
    if (!fin) return
    const id = setInterval(() => {
      const r = Math.max(0, Math.ceil((fin - Date.now()) / 1000))
      setResto(r)
      if (r) return
      setFin(null)
      navigator.vibrate?.([400, 150, 400, 150, 400])
      const c = audio.current
      if (c) for (const k of [0, 1, 2]) { const o = c.createOscillator(); o.frequency.value = 2200; o.connect(c.destination); o.start(c.currentTime + k * 0.4); o.stop(c.currentTime + k * 0.4 + 0.25) }
    }, 250)
    return () => clearInterval(id)
  }, [fin])

  // La pantalla no se apaga mientras el modo pista está abierto (si el navegador lo permite).
  useEffect(() => {
    let candado, fuera = false
    const pedir = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((c) => fuera ? c.release() : (candado = c)).catch(() => {}) }
    pedir()
    document.addEventListener('visibilitychange', pedir)
    return () => { fuera = true; document.removeEventListener('visibilitychange', pedir); candado?.release() }
  }, [])

  const ir = (n) => { setI(n); setFin(null); setResto(segundos(n)) }
  const empezar = () => {
    audio.current ||= window.AudioContext ? new AudioContext() : null    // el sonido solo puede nacer de un toque
    audio.current?.resume()
    setFin(Date.now() + (resto || segundos(i)) * 1000)
  }
  const anotar = async (e) => {
    e.preventDefault()
    if (!etiqueta) return setAviso('Elige una etiqueta.')
    try {
      await crearObservacion(uid, { jugador: jugador.id, seleccion: s.seleccion_id, fecha: hoy(), partido: s.titulo.slice(0, 80), etiqueta, texto })
      setAviso(`Anotado: ${jugador.nombre}.`); setJugador(null); setTexto(''); setEtiqueta('')
    } catch (err) { setAviso(mensaje(err)) }
  }

  return createPortal(
    <div className="modo-pista" role="dialog" aria-modal="true" aria-label="Modo pista">
      <div className="barra"><b>{i + 1} / {tareas.length} · {t.titulo || 'Sin nombre'}</b><button type="button" onClick={cerrar}>Salir</button></div>
      <div className="rapida">
        <div className={'crono' + (resto === 0 ? ' acabado' : '')} role="timer">{reloj(resto)}</div>
        <div className="dos3">
          <button type="button" disabled={!i} onClick={() => ir(i - 1)}>‹ Anterior</button>
          <button type="button" className="primario" onClick={() => fin ? setFin(null) : empezar()}>{fin ? 'Pausa' : 'Empezar'}</button>
          <button type="button" disabled={i === tareas.length - 1} onClick={() => ir(i + 1)}>Siguiente ›</button>
        </div>
        <Pista titulo={'Tarea ' + (i + 1)} zonas={t.zonas} />
        {t.desc && <p>{t.desc}</p>}
        {aviso && <div className="aviso" role="status">{aviso}</div>}
        <div className="opciones" role="group" aria-label="Anotar sobre un jugador">{jugadores.map((j) => <button type="button" key={j.id} aria-pressed={jugador?.id === j.id} onClick={() => { setJugador(jugador?.id === j.id ? null : j); setAviso('') }}>{j.dorsal != null ? j.dorsal + ' · ' : ''}{j.nombre}</button>)}</div>
        {jugador && <form className="rapida" onSubmit={anotar}>
          <div className="opciones" role="group" aria-label="Etiqueta">{ETIQUETAS.map(([k, n]) => <button type="button" key={k} aria-pressed={etiqueta === k} onClick={() => setEtiqueta(k)}>{n}</button>)}</div>
          <label>Qué has visto en {jugador.nombre} <textarea required maxLength={300} value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
          <button className="primario" type="submit">Guardar observación</button>
        </form>}
      </div>
    </div>, document.body)
}
