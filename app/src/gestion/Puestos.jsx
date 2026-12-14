import { useState } from 'react'
import { cobertura } from './puestos.js'
import { SELECCIONES, ESTADOS } from './db.js'

const ETIQ = Object.fromEntries(ESTADOS)
export default function Puestos({ jugadores, usuario }) {
  const [sel, setSel] = useState(usuario.sel || 'sub14')
  const [min, setMin] = useState(() => Number(localStorage.getItem('fiogal-minimo-puesto')) || 3)
  const filas = cobertura(jugadores, sel)
  const cortos = filas.filter((f) => f.seguidos < min && f.puesto !== 'Sin posición')
  return (
    <section className="limites">
      <h2>Cobertura por puestos</h2>
      <div className="rapida">
        <label>Selección <select value={sel} onChange={(e) => setSel(e.target.value)}>{SELECCIONES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label>Quiero seguir al menos estos por puesto <input type="number" min={1} max={20} value={min} onChange={(e) => { const v = Number(e.target.value) || 1; setMin(v); localStorage.setItem('fiogal-minimo-puesto', v) }} /></label>
      </div>
      <p className={cortos.length ? 'bloquea' : 'muted'}>{cortos.length ? 'Faltan jugadores seguidos en: ' + cortos.map((f) => f.puesto).join(', ') + '.' : 'Todos los puestos llegan al mínimo.'}</p>
      <ul className="agenda">{filas.map((f) => <li key={f.puesto}>
        <details><summary>{f.puesto}: <b className={cortos.includes(f) ? 'bloquea' : ''}>{f.seguidos} seguidos</b> <small className="muted">de {f.lista.length} en la selección</small></summary>
          <ul>{f.lista.map((j) => <li key={j.id}><a href={'#jugador/' + j.id}>{j.nombre} {j.apellidos}</a> <small className="muted">{ETIQ[j.estado] || 'sin seguimiento'}</small></li>)}</ul></details></li>)}</ul>
      <p className="muted">«Seguido» es quien tiene un estado de seguimiento distinto de «Histórico».</p>
    </section>
  )
}
