import { useEffect, useState } from 'react'
import { consultarAccesos } from './db.js'

const AMBITO = { ficha: 'abrió la ficha', evaluaciones: 'leyó evaluaciones', exportacion: 'exportó datos', consulta_registro: 'consultó este registro' }

export default function Accesos({ uid, mensaje }) {
  const [filas, setFilas] = useState(null)
  const [aviso, setAviso] = useState('')
  useEffect(() => { consultarAccesos(uid).then(setFilas).catch((e) => setAviso(mensaje(e))) }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="limites">
      <h2>Registro de accesos a datos de menores</h2>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      <p className="muted">Últimos 30 días, máximo 1000 lecturas. No se puede editar ni borrar.</p>
      {filas && !filas.length && <p className="muted">Sin lecturas registradas.</p>}
      <ul className="agenda">{filas?.map((a) => <li key={a.id}><b>{a.usuario || 'Usuario dado de baja'}</b> {AMBITO[a.ambito]}{a.jugador ? ' de ' + a.jugador : ''}<div className="muted">{new Date(a.en).toLocaleString('es-ES')}</div></li>)}</ul>
    </section>
  )
}
