import { useEffect, useState } from 'react'
import PlanPartido from './PlanPartido.jsx'
import { SELECCIONES, listarPartidos, listarRivales, crearPartido, guardarResultado, estadisticasPartido, guardarEstadisticas, temporadaSeleccion } from './db.js'

const SEL = Object.fromEntries(SELECCIONES)
const ESTADO = [['programado', 'Programado'], ['jugado', 'Jugado'], ['suspendido', 'Suspendido']]
const CAMPOS = [['minutos', 'Min', 60], ['goles', 'Goles', 30], ['asistencias', 'Asist.', 30], ['faltas', 'Faltas', 30]]
const fecha = (f) => new Date(f + 'T12:00').toLocaleDateString('es-ES')
const marcador = (p) => p.estado === 'jugado' && p.goles_favor != null ? `${p.goles_favor}–${p.goles_contra}` : ESTADO.find((e) => e[0] === p.estado)[1].toLowerCase()
const alfa = (a, b) => a.apellidos.localeCompare(b.apellidos)   // siempre por apellidos: sin clasificación de jugadores

function Resultado({ p, guardar }) {
  const [r, setR] = useState({ estado: p.estado, favor: p.goles_favor ?? '', contra: p.goles_contra ?? '', resumen: p.resumen || '' })
  const poner = (k) => (e) => setR({ ...r, [k]: e.target.value })
  const goles = (k) => (e) => setR({ ...r, [k]: e.target.value, estado: 'jugado' })
  return (
    <form className="rapida" onSubmit={(e) => { e.preventDefault(); guardar(r) }}>
      <h3>Resultado</h3>
      <label>Estado <select value={r.estado} onChange={poner('estado')}>{ESTADO.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      <div className="dos"><label>Goles a favor <input type="number" inputMode="numeric" min={0} max={99} required={r.estado === 'jugado'} value={r.favor} onChange={goles('favor')} /></label>
        <label>En contra <input type="number" inputMode="numeric" min={0} max={99} required={r.estado === 'jugado'} value={r.contra} onChange={goles('contra')} /></label></div>
      <label>Resumen del equipo <textarea maxLength={600} value={r.resumen} onChange={poner('resumen')} /></label>
      <button className="primario" type="submit">Guardar resultado</button>
    </form>
  )
}

function Estadisticas({ plantilla, iniciales, guardar }) {
  const [v, setV] = useState(() => Object.fromEntries(iniciales.map((f) => [f.jugador_id, f])))
  const num = (x) => x === '' || x == null ? null : Number(x)
  // Solo se guarda a quien tiene algún dato apuntado; en blanco los minutos quedan sin saber.
  const filas = () => plantilla.map((j) => ({ jugador: j.id, ...Object.fromEntries(CAMPOS.map(([k]) => [k, num(v[j.id]?.[k])])) }))
    .filter((f) => CAMPOS.some(([k]) => f[k] != null)).map((f) => ({ ...f, goles: f.goles || 0, asistencias: f.asistencias || 0, faltas: f.faltas || 0 }))
  return (
    <form className="rapida" onSubmit={(e) => { e.preventDefault(); guardar(filas()) }}>
      <h3>Por jugador</h3>
      <p className="muted">Deja en blanco a quien no jugó.</p>
      {plantilla.map((j) => <div key={j.id} role="group" aria-label={`${j.nombre} ${j.apellidos}`}>
        <b>{j.dorsal != null && `${j.dorsal} · `}{j.nombre} {j.apellidos}</b>
        <div className="cuatro">{CAMPOS.map(([k, n, max]) => <label key={k}>{n} <input type="number" inputMode="numeric" min={0} max={max} value={v[j.id]?.[k] ?? ''} onChange={(e) => setV({ ...v, [j.id]: { ...v[j.id], [k]: e.target.value } })} /></label>)}</div>
      </div>)}
      <button className="primario" type="submit">Guardar estadísticas</button>
    </form>
  )
}

export default function Partidos({ uid, usuario, jugadores, mensaje, inicial = '' }) {
  const [todos, setTodos] = useState(null)
  const [rivales, setRivales] = useState([])
  const [id, setId] = useState(inicial)
  const [est, setEst] = useState(null)
  const [sel, setSel] = useState(usuario.sel || 'sub14')
  const [temp, setTemp] = useState(null)
  const [aviso, setAviso] = useState('')
  const [hecho, setHecho] = useState('')
  const [n, setN] = useState({ seleccion: usuario.sel || 'sub14', rival: '', inicio: '', competicion: '', local: 'casa', lugar: '' })
  const p = todos?.find((x) => x.id === id)

  const cargar = async (abrir, seleccion = sel) => {
    const lista = await listarPartidos(uid)
    setTodos(lista); setRivales(await listarRivales(uid))
    const actual = lista.find((x) => x.id === abrir)
    setEst(actual ? { id: abrir, filas: await estadisticasPartido(uid, abrir) } : null)
    const s = actual?.seleccion_id || seleccion
    setSel(s); setTemp(await temporadaSeleccion(uid, s))
  }
  useEffect(() => { cargar(inicial).catch((e) => { setTodos([]); setAviso(mensaje(e)) }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const hacer = async (fn, ok = '') => {
    try { const r = await fn(); const destino = typeof r === 'string' ? r : id; setId(destino); await cargar(destino); setHecho(ok); setAviso('') } catch (e) { setHecho(''); setAviso(mensaje(e)) }
  }
  const poner = (k) => (e) => setN({ ...n, [k]: e.target.value })
  const verSeleccion = (s) => { setId(''); setHecho(''); cargar('', s).catch((e) => setAviso(mensaje(e))) }
  const plantilla = p ? jugadores.filter((j) => j.seleccion === p.seleccion_id || est?.filas.some((f) => f.jugador_id === j.id)).sort(alfa) : []
  const mios = (todos || []).filter((x) => x.seleccion_id === sel)
  const de = new Map(jugadores.map((j) => [j.id, j]))
  const tabla = (temp?.jugadores || []).filter((f) => de.has(f.jugador_id)).sort((a, b) => alfa(de.get(a.jugador_id), de.get(b.jugador_id)))

  return (
    <section className="limites">
      <h2>Partidos</h2>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      {hecho && <div className="aviso ok" role="status">{hecho}</div>}
      <div className="rapida">
        <label>Selección <select value={sel} onChange={(e) => verSeleccion(e.target.value)}>{SELECCIONES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label>Abrir partido <select value={p ? id : ''} onChange={(e) => hacer(async () => e.target.value)}><option value="">—</option>
          {mios.map((x) => <option key={x.id} value={x.id}>{fecha(x.fecha)} · {x.rival || 'Sin rival'} · {marcador(x)}</option>)}</select></label>
      </div>
      {todos && !mios.length && <p className="muted">Todavía no hay partidos de esta selección.</p>}
      <details><summary>Nuevo partido</summary>
        <form className="rapida" onSubmit={(e) => { e.preventDefault(); hacer(async () => { const nuevo = await crearPartido(uid, n); setN({ ...n, rival: '', inicio: '' }); return nuevo }, 'Partido creado. También sale en el calendario.') }}>
          <label>Selección <select value={n.seleccion} onChange={poner('seleccion')}>{SELECCIONES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <label>Rival <input required minLength={2} maxLength={80} list="rivales" value={n.rival} onChange={poner('rival')} /></label>
          <datalist id="rivales">{rivales.map((r) => <option key={r.id} value={r.nombre} />)}</datalist>
          <label>Día y hora <input type="datetime-local" required value={n.inicio} onChange={poner('inicio')} /></label>
          <label>Competición <input maxLength={80} value={n.competicion} onChange={poner('competicion')} /></label>
          <label>Jugamos <select value={n.local} onChange={poner('local')}><option value="casa">En casa</option><option value="fuera">Fuera</option></select></label>
          <label>Lugar <input maxLength={120} value={n.lugar} onChange={poner('lugar')} /></label>
          <button className="primario" type="submit">Crear</button>
        </form>
      </details>

      {p && est?.id === p.id && <div className="ficha">
        <h3>{p.rival || 'Sin rival'} · {marcador(p)}</h3>
        <p className="muted">{SEL[p.seleccion_id]} · {fecha(p.fecha)}{p.local == null ? '' : p.local ? ' · en casa' : ' · fuera'}{p.competicion ? ' · ' + p.competicion : ''}{p.lugar ? ' · ' + p.lugar : ''}</p>
        {p.rival_id && <p><a href={'#rivales/' + p.rival_id}>Ver lo que sabemos del rival</a></p>}
        <details><summary>Plan de partido y hoja en PDF</summary><PlanPartido key={p.id} uid={uid} p={p} mensaje={mensaje} /></details>
        <Resultado key={'r' + p.id} p={p} guardar={(r) => hacer(() => guardarResultado(uid, p.id, r), 'Resultado guardado.')} />
        <Estadisticas key={'e' + p.id} plantilla={plantilla} iniciales={est.filas} guardar={(filas) => hacer(() => guardarEstadisticas(uid, p.id, filas), `Estadísticas guardadas: ${filas.length} jugadores.`)} />
      </div>}

      {temp?.equipo && <>
        <h3>Temporada · {SEL[sel]}</h3>
        <p>{temp.equipo.jugados} jugados · {temp.equipo.ganados} ganados · {temp.equipo.empatados} empatados · {temp.equipo.perdidos} perdidos · goles {temp.equipo.goles_favor}–{temp.equipo.goles_contra}</p>
        {tabla.length > 0 && <div className="tabla-marco"><table><thead><tr><th>Jugador</th><th>Part.</th><th>Min</th><th>Goles</th><th>Asist.</th><th>Faltas</th></tr></thead>
          <tbody>{tabla.map((f) => <tr key={f.jugador_id} onClick={() => { window.location.hash = 'jugador/' + f.jugador_id }}><td>{de.get(f.jugador_id).nombre} {de.get(f.jugador_id).apellidos}</td><td>{f.partidos}</td><td>{f.minutos}</td><td>{f.goles}</td><td>{f.asistencias}</td><td>{f.faltas}</td></tr>)}</tbody></table></div>}
      </>}
    </section>
  )
}
