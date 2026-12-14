import { useEffect, useState } from 'react'
import { panelCategorias } from './db.js'

// Recuentos por categoría, sin nombres. Orden fijo por categoría: no es una clasificación.
const FILAS = [['jugadores', 'Jugadores'], ['sin_observar', 'Sin observar en 2 meses'], ['sesiones', 'Sesiones (90 días)'], ['asistencia', 'Asistencia (90 días)'], ['contenidos', 'Contenidos distintos (90 días)'], ['convocatorias', 'Convocatorias próximas'], ['documentos', 'Documentos sin revisar']]

export default function Panel({ uid, mensaje }) {
  const [p, setP] = useState([])
  const [aviso, setAviso] = useState('')
  useEffect(() => { panelCategorias(uid).then(setP).catch((e) => setAviso(mensaje(e))) }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="limites">
      <h2>Coordinación por categorías</h2>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      <div className="rejilla">{p.map((c) => <div className="tarjeta" key={c.seleccion_id}><h3>{c.nombre}</h3>
        <dl className="datos">{FILAS.map(([k, t]) => <div key={k}><dt>{t}</dt><dd>{c[k] == null ? '—' : c[k] + (k === 'asistencia' ? ' %' : '')}</dd></div>)}</dl></div>)}</div>
    </section>
  )
}
