import { useEffect, useState } from 'react'
import { hoy, buscar } from './Anotar.jsx'
import { SELECCIONES, listarCitas, crearCita, marcarCita, listarPendientes } from './db.js'

const SEL = Object.fromEntries(SELECCIONES)
const dia = (f) => new Date(f + 'T12:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })
const VACIA = { jugador: '', fecha: '', lugar: '', nota: '' }

// A quién ir a ver y cuándo, y a quién hace tiempo que no se observa (mismo criterio que «Pendiente»).
export default function Agenda({ uid, jugadores, mensaje }) {
  const [citas, setCitas] = useState(null)
  const [olvidados, setOlvidados] = useState([])
  const [n, setN] = useState(VACIA)
  const [q, setQ] = useState('')
  const [aviso, setAviso] = useState('')
  const cargar = async () => { setCitas(await listarCitas(uid)); setOlvidados((await listarPendientes(uid)).filter((p) => p.tipo === 'observar')) }
  useEffect(() => { cargar().catch((e) => { setCitas([]); setAviso(mensaje(e)) }) }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps
  const hacer = async (fn) => { try { await fn(); await cargar(); setAviso('') } catch (e) { setAviso(mensaje(e)) } }

  const de = new Map(jugadores.map((j) => [j.id, j]))
  const nombre = (id) => { const j = de.get(id); return j ? `${j.nombre} ${j.apellidos}` : '' }
  const elegido = de.get(n.jugador)
  const abiertas = (citas || []).filter((c) => !c.hecha)
  const conCita = new Set(abiertas.map((c) => c.jugador_id))
  const elegir = (id) => { setN({ ...n, jugador: id }); setQ(''); document.getElementById('planificar')?.scrollIntoView({ block: 'start' }) }

  return (
    <section className="limites">
      <h2>Agenda de observación</h2>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      <h3>Por ver ({abiertas.length})</h3>
      <ul className="agenda">{abiertas.map((c) => <li key={c.id}>
        <b className={c.fecha < hoy() ? 'bloquea' : ''}>{dia(c.fecha)}</b> · <a href={'#jugador/' + c.jugador_id}>{nombre(c.jugador_id)}</a>
        <div className="muted">{[SEL[c.seleccion_id], c.lugar, c.nota].filter(Boolean).join(' · ')}</div>
        <div className="opciones"><a className="boton-enlace" href={'#anotar/' + c.jugador_id}>Anotar</a>
          <button type="button" onClick={() => hacer(() => marcarCita(uid, c.id, 'hecha', true))}>Visto</button>
          <button type="button" onClick={() => hacer(() => marcarCita(uid, c.id, 'borrada', true))}>Quitar</button></div></li>)}</ul>
      {citas && !abiertas.length && <p className="muted">No hay visitas planificadas.</p>}

      <h3 id="planificar">Planificar una visita</h3>
      <form className="rapida" onSubmit={(e) => { e.preventDefault(); if (!elegido) return setAviso('Elige antes el jugador.'); hacer(async () => { await crearCita(uid, { ...n, seleccion: elegido.seleccion }); setN(VACIA) }) }}>
        {elegido ? <div className="opciones"><button type="button" aria-pressed="true" onClick={() => setN({ ...n, jugador: '' })}>{nombre(n.jugador)} ✕</button></div>
          : <><label>Jugador (dorsal o nombre) <input type="search" value={q} autoComplete="off" onChange={(e) => setQ(e.target.value)} /></label>
              <div className="opciones">{buscar(jugadores.filter((j) => j.seleccion), q).slice(0, 8).map((j) => <button type="button" key={j.id} onClick={() => elegir(j.id)}>{nombre(j.id)} ({SEL[j.seleccion]})</button>)}</div></>}
        <label>Día <input type="date" required value={n.fecha} onChange={(e) => setN({ ...n, fecha: e.target.value })} /></label>
        <label>Dónde <input maxLength={120} value={n.lugar} onChange={(e) => setN({ ...n, lugar: e.target.value })} /></label>
        <label>Qué mirar <textarea maxLength={300} value={n.nota} onChange={(e) => setN({ ...n, nota: e.target.value })} /></label>
        <button className="primario" type="submit">Apuntar visita</button>
      </form>

      <h3>Sin observar en 2 meses ({olvidados.length})</h3>
      <ul className="agenda">{olvidados.map((o) => <li key={o.seleccion_id + o.jugador_id}><div className="fila">
        <span><a href={'#jugador/' + o.jugador_id}>{nombre(o.jugador_id)}</a><div className="muted">{SEL[o.seleccion_id]} · {o.texto}</div></span>
        {conCita.has(o.jugador_id) ? <span className="tag derecha">Ya planificado</span> : <button type="button" className="derecha" onClick={() => elegir(o.jugador_id)}>Planificar</button>}</div></li>)}</ul>
      {citas && !olvidados.length && <p className="muted">Nadie.</p>}
    </section>
  )
}
