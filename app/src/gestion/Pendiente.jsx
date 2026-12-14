import { useEffect, useState } from 'react'
import { SELECCIONES, listarPendientes, listarRecordatorios, crearRecordatorio, marcarRecordatorio } from './db.js'

const SEL = Object.fromEntries(SELECCIONES)
const dia = (f) => f ? new Date(f + 'T12:00').toLocaleDateString('es-ES') : 'sin fecha'

export default function Pendiente({ uid, jugadores, mensaje }) {
  const [p, setP] = useState(null)
  const [aviso, setAviso] = useState('')
  useEffect(() => { listarPendientes(uid).then(setP).catch((e) => { setP([]); setAviso(mensaje(e)) }) }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps
  const [mias, setMias] = useState([])
  const [nueva, setNueva] = useState({ texto: '', fecha: '' })
  useEffect(() => { listarRecordatorios(uid).then(setMias).catch(() => setMias([])) }, [uid])
  const hacer = async (fn) => { try { await fn(); setMias(await listarRecordatorios(uid)); setAviso('') } catch (e) { setAviso(mensaje(e)) } }
  const vivas = mias.filter((r) => !r.borrado)
  const quien = (id) => { const j = jugadores.find((x) => x.id === id); return j ? `${j.nombre} ${j.apellidos}` : '' }
  const de = (t) => (p || []).filter((x) => x.tipo === t)
  const hoy = new Date().toLocaleDateString('sv')
  const observar = de('observar').sort((a, b) => quien(a.jugador_id).localeCompare(quien(b.jugador_id)))

  return (
    <section className="limites">
      <h2>Qué tengo pendiente</h2>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      <h3>Mis tareas ({vivas.filter((r) => !r.hecho).length})</h3>
      <ul className="agenda">{vivas.map((r) => <li key={r.id} className={r.hecho ? 'borrada' : ''}><div className="fila">
        <label className="fila"><input type="checkbox" checked={r.hecho} onChange={() => hacer(() => marcarRecordatorio(uid, r.id, 'hecho', !r.hecho))} /> {r.texto}{r.fecha && <small>{dia(r.fecha)}</small>}</label>
        <button type="button" className="derecha" onClick={() => hacer(() => marcarRecordatorio(uid, r.id, 'borrado', true))}>Quitar</button></div></li>)}</ul>
      <form className="rapida" onSubmit={(e) => { e.preventDefault(); hacer(async () => { await crearRecordatorio(uid, nueva.texto, nueva.fecha); setNueva({ texto: '', fecha: '' }) }) }}>
        <label>Nueva tarea <input required maxLength={200} value={nueva.texto} onChange={(e) => setNueva({ ...nueva, texto: e.target.value })} /></label>
        <label>Para el (opcional) <input type="date" value={nueva.fecha} onChange={(e) => setNueva({ ...nueva, fecha: e.target.value })} /></label>
        <button type="submit">Apuntar</button>
      </form>
      {mias.some((r) => r.borrado) && <details><summary>Papelera de tareas</summary><ul>{mias.filter((r) => r.borrado).map((r) => <li key={r.id}>{r.texto} <button type="button" onClick={() => hacer(() => marcarRecordatorio(uid, r.id, 'borrado', false))}>Recuperar</button></li>)}</ul></details>}
      {!p ? <p className="muted">Cargando…</p> : <>
        <h3>Plazos ({de('plazo').length})</h3>
        {de('plazo').length ? <ul className="agenda">{de('plazo').map((x, i) => <li key={i}>{x.texto}<div className={x.fecha < hoy ? 'bloquea' : 'muted'}>{SEL[x.seleccion_id]} · {x.fecha < hoy ? 'vencido el ' : ''}{dia(x.fecha)}</div></li>)}</ul> : <p className="muted">Nada.</p>}
        <h3>Documentos sin revisar ({de('documento').length})</h3>
        {de('documento').length ? <ul className="agenda">{de('documento').map((x, i) => <li key={i}><a href={'#jugador/' + x.jugador_id}>{quien(x.jugador_id)}</a><div className="muted">{SEL[x.seleccion_id]} · lista con límite {dia(x.fecha)}</div></li>)}</ul> : <p className="muted">Nada.</p>}
        <h3>Sin observar en 2 meses ({observar.length})</h3>
        {observar.length ? <ul className="agenda">{observar.map((x) => <li key={x.seleccion_id + x.jugador_id}><div className="fila"><a href={'#jugador/' + x.jugador_id}>{quien(x.jugador_id)}</a><a className="derecha" href={'#anotar/' + x.jugador_id}>Anotar</a></div><div className="muted">{SEL[x.seleccion_id]} · {x.texto}</div></li>)}</ul> : <p className="muted">Nada.</p>}
      </>}
    </section>
  )
}
