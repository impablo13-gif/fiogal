import { useEffect, useState } from 'react'
import { hoy } from './Anotar.jsx'
import { SELECCIONES, listarAcuerdos, listarTecnicos, crearAcuerdo, marcarAcuerdo } from './db.js'

const dia = (f) => new Date(f + 'T12:00').toLocaleDateString('es-ES')
export default function Acuerdos({ uid, usuario, mensaje }) {
  const [todos, setTodos] = useState(null)
  const [tecnicos, setTecnicos] = useState([])
  const [n, setN] = useState({ seleccion: usuario.sel || 'sub14', texto: '', responsable: '', para: '' })
  const [aviso, setAviso] = useState('')
  const cargar = async () => setTodos(await listarAcuerdos(uid))
  useEffect(() => { cargar().catch((e) => { setTodos([]); setAviso(mensaje(e)) }) }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { listarTecnicos(uid, n.seleccion).then(setTecnicos).catch(() => setTecnicos([])) }, [uid, n.seleccion])
  const hacer = async (fn) => { try { await fn(); await cargar(); setAviso('') } catch (e) { setAviso(mensaje(e)) } }
  const poner = (k) => (e) => setN({ ...n, [k]: e.target.value })
  const mios = (todos || []).filter((a) => a.seleccion_id === n.seleccion && !a.borrado)
  const abiertos = mios.filter((a) => !a.hecho), hechos = mios.filter((a) => a.hecho)
  const nombres = [...new Set([...tecnicos, ...mios.map((a) => a.responsable).filter(Boolean)])]
  const fila = (a) => <li key={a.id}><div className="fila">
    <label className="fila"><input type="checkbox" checked={a.hecho} onChange={() => hacer(() => marcarAcuerdo(uid, a.id, 'hecho', !a.hecho))} /> {a.texto}</label>
    <button type="button" className="derecha" onClick={() => window.confirm('¿Quitar este acuerdo?') && hacer(() => marcarAcuerdo(uid, a.id, 'borrado', true))}>Quitar</button></div>
    <div className={!a.hecho && a.para && a.para < hoy() ? 'bloquea' : 'muted'}>{a.responsable || 'Sin responsable'}{a.para ? ' · para el ' + dia(a.para) : ''} · decidido el {dia(a.fecha)}</div></li>

  return (
    <section className="limites">
      <h2>Acuerdos del cuerpo técnico</h2>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      <form className="rapida" onSubmit={(e) => { e.preventDefault(); hacer(async () => { await crearAcuerdo(uid, n); setN({ ...n, texto: '', para: '' }) }) }}>
        <label>Selección <select value={n.seleccion} onChange={poner('seleccion')}>{SELECCIONES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label>Qué se decidió <textarea required maxLength={300} value={n.texto} onChange={poner('texto')} /></label>
        <label>Quién lo hace <input maxLength={80} list="tecnicos" value={n.responsable} onChange={poner('responsable')} /></label>
        <datalist id="tecnicos">{nombres.map((x) => <option key={x} value={x} />)}</datalist>
        <label>Para cuándo <input type="date" value={n.para} onChange={poner('para')} /></label>
        <button className="primario" type="submit">Apuntar acuerdo</button>
      </form>
      <h3>Abiertos ({abiertos.length})</h3>
      <ul className="agenda">{abiertos.map(fila)}</ul>
      {todos && !abiertos.length && <p className="muted">Ninguno.</p>}
      {hechos.length > 0 && <details><summary>Hechos ({hechos.length})</summary><ul className="agenda">{hechos.map(fila)}</ul></details>}
    </section>
  )
}
