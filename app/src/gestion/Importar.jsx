import { useState } from 'react'
import { SELECCIONES, duplicados, importarJugadores } from './db.js'
import { leerFichero } from './importar.js'

export default function Importar({ uid, usuario, mensaje, alImportar }) {
  const [sel, setSel] = useState(usuario.sel || 'sub14')
  const [filas, setFilas] = useState([])
  const [aviso, setAviso] = useState('')

  const leer = async (ev) => {
    const fichero = ev.target.files[0]; ev.target.value = ''
    if (!fichero) return
    try {
      const leidas = await leerFichero(fichero)
      const buenas = leidas.map((f, i) => ({ ...f, i })).filter((f) => !f.errores.length)
      const dup = buenas.length ? await duplicados(uid, sel, buenas) : []
      const repetidos = new Map(dup.map((d) => [buenas[d.fila - 1].i, d.detalle]))
      setFilas(leidas.map((f, i) => ({ ...f, duplicado: repetidos.get(i), incluir: !f.errores.length && !repetidos.has(i) })))
      setAviso(leidas.length ? '' : 'El fichero no tiene filas.')
    } catch (e) { setFilas([]); setAviso(mensaje(e)) }
  }
  const elegidas = filas.filter((f) => f.incluir)
  const dar = async () => {
    try {
      const n = await importarJugadores(uid, sel, elegidas)
      setFilas([]); setAviso(`${n} jugadores dados de alta.`); await alImportar()
    } catch (e) { setAviso(mensaje(e)) }
  }

  return (
    <details className="limites">
      <summary>Alta de jugadores desde Excel o CSV</summary>
      <p className="muted">Primera fila con cabeceras: <b>nombre, apellidos, nacimiento</b> y, opcionales, club, localidad, posición, dorsal. Las demás columnas se ignoran. El fichero se lee en este equipo. En esta demo, solo datos inventados.</p>
      <div className="rapida">
        <label>Selección <select value={sel} onChange={(e) => { setSel(e.target.value); setFilas([]) }}>{SELECCIONES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label>Fichero (.xlsx o .csv) <input type="file" accept=".csv,.xlsx,text/csv" onChange={leer} /></label>
      </div>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      {filas.length > 0 && <>
        <ul>{filas.map((f, i) => <li key={i}>
          <label className="fila"><input type="checkbox" checked={f.incluir} disabled={!!f.errores.length} onChange={() => setFilas(filas.map((x, k) => k === i ? { ...x, incluir: !x.incluir } : x))} /> {f.nombre} {f.apellidos} <small>{f.nacimiento || '¿fecha?'} · {f.club}{f.dorsal && ' · dorsal ' + f.dorsal}</small></label>
          {f.errores.map((e) => <div key={e} className="bloquea">✗ {e}</div>)}
          {f.duplicado && <div className="bloquea">⚠ Posible duplicado: {f.duplicado}</div>}
        </li>)}</ul>
        <button type="button" className="boton-enlace" disabled={!elegidas.length} onClick={dar}>Dar de alta {elegidas.length} jugadores</button>
      </>}
    </details>
  )
}
