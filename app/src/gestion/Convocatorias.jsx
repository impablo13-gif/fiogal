import { useCallback, useEffect, useState } from 'react'
import { SELECCIONES, listarListas, crearLista, borrarLista, detalleLista, ponerEnLista, quitarDeLista, marcarDocumento } from './db.js'

const SEL = Object.fromEntries(SELECCIONES)
const TIPO = { preinscripcion: 'Preinscripción', definitiva: 'Definitiva' }
const REGLA = { lista: 'Lista', tamano: 'Número de jugadores', cupo_club: 'Cupo por club', titulacion_tecnicos: 'Titulación técnica', documento_original: 'Documentación original' }
const ESTADO = { ok: '✓ Cumple', error: '✗ No cumple', pendiente: '… Pendiente', sin_parametro: '? Sin comprobar' }

// Listas de campeonato: la norma la comprueba la base de datos (validar_lista), no la pantalla.
export default function Convocatorias({ uid, jugadores, fuera, mensaje }) {
  const [listas, setListas] = useState([])
  const [id, setId] = useState('')
  const [det, setDet] = useState(null)
  const [nueva, setNueva] = useState({ seleccion: 'sub14', tipo: 'definitiva', fecha: '' })
  const [aviso, setAviso] = useState('')
  const lista = listas.find((l) => l.id === id)

  const cargar = useCallback(async (abrir) => {
    setListas(await listarListas(uid))
    setDet(abrir ? await detalleLista(uid, abrir) : null)
  }, [uid])
  useEffect(() => { setId(''); setAviso(''); cargar().catch((e) => setAviso(mensaje(e))) }, [cargar]) // eslint-disable-line react-hooks/exhaustive-deps

  const hacer = async (fn, abrir = id) => {
    try { const r = await fn(); const destino = typeof r === 'string' ? r : abrir; setId(destino); await cargar(destino); setAviso('') } catch (e) { setAviso(mensaje(e)) }
  }
  const dentro = new Map((det?.jugadores || []).map((x) => [x.jugador_id, x]))
  const candidatos = lista ? jugadores.filter((j) => j.seleccion === lista.seleccion_id).sort((a, b) => a.apellidos.localeCompare(b.apellidos)) : []

  return (
    <section className="limites">
      <details><summary>Listas de campeonato (inscripción oficial)</summary>
      <p className="muted">Solo para inscribir en un campeonato: preinscripción y lista definitiva, comprobadas contra la normativa. Para citar a un partido o concentración usa «Convocatorias», arriba.</p>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      <form className="filtros" onSubmit={(e) => { e.preventDefault(); hacer(() => crearLista(uid, nueva.seleccion, nueva.tipo, nueva.fecha)) }}>
        <label>Selección <select value={nueva.seleccion} onChange={(e) => setNueva({ ...nueva, seleccion: e.target.value })}>{SELECCIONES.map(([s, n]) => <option key={s} value={s}>{n}</option>)}</select></label>
        <label>Tipo <select value={nueva.tipo} onChange={(e) => setNueva({ ...nueva, tipo: e.target.value })}>{Object.entries(TIPO).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        <label>Fecha límite <input type="date" value={nueva.fecha} onChange={(e) => setNueva({ ...nueva, fecha: e.target.value })} /></label>
        <button className="primario" type="submit">Crear lista</button>
      </form>
      {listas.length ? (
        <label>Abrir lista <select value={id} onChange={(e) => hacer(async () => {}, e.target.value)}><option value="">—</option>
          {listas.map((l) => <option key={l.id} value={l.id}>{SEL[l.seleccion_id]} · {TIPO[l.tipo]} · {l.fecha_limite || 'sin fecha'} · {l.total} jugadores</option>)}</select></label>
      ) : <p className="muted">No hay listas visibles para este usuario.</p>}

      {lista && det && (<>
        <h3>Jugadores de la {SEL[lista.seleccion_id]}</h3>
        <ul>{candidatos.map((j) => { const x = dentro.get(j.id); return (
          <li key={j.id}>
            <label className="chk"><input type="checkbox" checked={!!x} onChange={() => hacer(() => x ? quitarDeLista(uid, id, j.id) : ponerEnLista(uid, id, j.id, j.club_actual))} /> {j.apellidos}, {j.nombre} · {j.demarcacion_principal} · {j.club_actual}{fuera(j) && <span className="tag aviso-edad"> fuera de edad</span>}</label>
            {x && <label className="chk"> <input type="checkbox" checked={x.documento_original_verificado} onChange={(e) => hacer(() => marcarDocumento(uid, id, j.id, e.target.checked))} /> documento original visto</label>}
          </li>) })}</ul>

        <h3>Comprobación de la norma</h3>
        <p className="muted">{det.norma ? `Según: ${det.norma}` : 'No hay ninguna normativa vigente cargada: las reglas que dependen de ella aparecen «sin comprobar». FíoGal no inventa cupos.'}</p>
        <div className="tabla-marco"><table><thead><tr><th>Regla</th><th>Resultado</th><th>Detalle</th></tr></thead>
          <tbody>{det.reglas.map((r) => <tr key={r.regla}><td>{REGLA[r.regla] || r.regla}</td><td>{ESTADO[r.estado] || r.estado}</td><td>{r.detalle}</td></tr>)}</tbody></table></div>

        <div className="barra">
          <button type="button" onClick={() => window.print()} disabled={!det.jugadores.length}>Imprimir lista</button>
          <button type="button" className="peligro" onClick={() => window.confirm('¿Borrar esta lista y sus jugadores?') && hacer(() => borrarLista(uid, id), '')}>Borrar lista</button>
        </div>

        <div className="imprimible">
          <h2>FíoGal · {SEL[lista.seleccion_id]} · Lista {TIPO[lista.tipo].toLowerCase()}{lista.fecha_limite ? ` · límite ${lista.fecha_limite}` : ''}</h2>
          <ol>{candidatos.filter((j) => dentro.has(j.id)).map((j) => <li key={j.id}>{j.apellidos}, {j.nombre} · {j.demarcacion_principal} · {j.club_actual}</li>)}</ol>
          <p>Documento interno con datos de menores: no difundir. Datos de prueba, inventados.</p>
        </div>
      </>)}
      </details>
    </section>
  )
}
