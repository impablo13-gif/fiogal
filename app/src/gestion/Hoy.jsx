import { useEffect, useState } from 'react'
import ModoPista from './ModoPista.jsx'
import { hoy } from './Anotar.jsx'
import { SELECCIONES, listarEventos, listarSesiones, listarConvocatorias, listarPartidos, detalleSesion, detalleConvocatoria, listarPendientes, listarRecordatorios, listarCitas, listarAcuerdos } from './db.js'

const SEL = Object.fromEntries(SELECCIONES)
const diaDe = (d) => new Date(d).toLocaleDateString('sv')
const largo = (f) => new Date(f + 'T12:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
const corto = (f) => new Date(f + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
const sumar = (dias) => { const d = new Date(); d.setDate(d.getDate() + dias); return d.toLocaleDateString('sv') }
const mismo = (e) => (y) => !y.borrada && y.titulo === e.titulo && y.seleccion_id === e.seleccion_id && String(y.inicio) === String(e.inicio)

// Lo del día (o lo siguiente), quién viene, lo pendiente y el modo pista a un toque.
export default function Hoy({ uid, usuario, jugadores, cargando, mensaje }) {
  const [d, setD] = useState(null)
  const [aviso, setAviso] = useState('')
  const [pista, setPista] = useState(null)
  const [copiado, setCopiado] = useState('')
  const mia = (x) => !usuario.sel || !x.seleccion_id || x.seleccion_id === usuario.sel

  useEffect(() => {
    let vivo = true
    ;(async () => {
      const [{ eventos }, sesiones, convocatorias, partidos] = await Promise.all([listarEventos(uid), listarSesiones(uid), listarConvocatorias(uid), listarPartidos(uid)])
      const suspendidos = new Set(partidos.filter((p) => p.estado === 'suspendido').map((p) => p.evento_id))
      const proximos = eventos.filter((e) => !e.borrado && mia(e) && !suspendidos.has(e.id) && diaDe(e.fin || e.inicio) >= hoy())
      const enSemana = proximos.filter((e) => diaDe(e.inicio) <= sumar(7))
      // Un evento de varios días que ya empezó cuenta como de hoy.
      const fecha = proximos.length ? [diaDe(proximos[0].inicio), hoy()].sort()[1] : null
      const delDia = []
      for (const e of proximos.filter((x) => diaDe(x.inicio) <= fecha)) {
        const x = { e }
        const s = sesiones.find(mismo(e))
        const c = convocatorias.find(mismo(e))
        if (s) { x.sesion = s; x.detalle = await detalleSesion(uid, s.id) }
        else if (c) { x.convocatoria = c; x.detalle = await detalleConvocatoria(uid, c.id) }
        x.partido = partidos.find((p) => p.evento_id === e.id)
        delDia.push(x)
      }
      const [pendientes, recordatorios, citas, acuerdos] = await Promise.all([listarPendientes(uid), listarRecordatorios(uid), listarCitas(uid), listarAcuerdos(uid)])
      if (vivo) setD({ fecha, delDia, enSemana, pendientes, recordatorios, citas, acuerdos })
    })().catch((e) => vivo && setAviso(mensaje(e)))
    return () => { vivo = false }
  }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps

  if (aviso) return <div className="aviso" role="alert">{aviso}</div>
  if (!d || cargando) return <p className="muted">Cargando…</p>

  const jug = new Map(jugadores.map((j) => [j.id, j]))
  const nombre = (id) => { const j = jug.get(id); return j ? `${j.dorsal != null ? j.dorsal + ' · ' : ''}${j.nombre} ${j.apellidos}` : '' }
  const plantilla = (s, det) => {
    const fuera = new Set(det.asistencia.filter((a) => a.estado !== 'presente').map((a) => a.jugador_id))
    return jugadores.filter((j) => j.seleccion === s.seleccion_id && !fuera.has(j.id))
  }
  const quienes = (ids) => ids.length > 0 && <details><summary>Ver quién ({ids.length})</summary><ul>{ids.map((i) => <li key={i}><a href={'#jugador/' + i}>{nombre(i)}</a></li>)}</ul></details>

  const tarjeta = ({ e, sesion, convocatoria, partido, detalle }) => {
    let cuerpo = null
    if (sesion) {
      const vienen = plantilla(sesion, detalle), faltan = detalle.asistencia.filter((a) => a.estado !== 'presente')
      const tareas = detalle.plan || []
      cuerpo = <>
        <p><b>{vienen.length}</b> vienen{faltan.length > 0 && <> · <b>{faltan.length}</b> no: {faltan.map((a) => jug.get(a.jugador_id)?.nombre).join(', ')}</>}</p>
        {quienes(vienen.map((j) => j.id))}
        <div className="barra">
          {tareas.length > 0 && <button type="button" className="principal" onClick={() => setPista({ s: sesion, tareas, jugadores: vienen })}>▶ Modo pista</button>}
          <a href={'#sesiones/' + sesion.id}>{tareas.length ? 'Abrir sesión y asistencia' : 'Preparar las tareas'}</a></div></>
    } else if (convocatoria) {
      const de = (k) => detalle.convocados.filter((c) => c.estado === k).length
      cuerpo = <>
        <p><b>{de('confirmado')}</b> confirmados · <b>{de('convocado')}</b> sin respuesta · <b>{de('no_disponible')}</b> no pueden</p>
        {quienes(detalle.convocados.filter((c) => c.estado !== 'no_disponible').map((c) => c.jugador_id))}
        <a href={'#convocatorias/' + convocatoria.id}>Abrir convocatoria</a></>
    }
    return (
      <article key={e.id} className="tarea">
        <h3>{new Date(e.inicio).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} · {e.titulo}</h3>
        <p className="muted">{SEL[e.seleccion_id] || 'Federación'}{e.lugar ? ' · ' + e.lugar : ''}</p>
        {cuerpo}
        {partido && <p><a href={'#partidos/' + partido.id}>Plan de partido, resultado y estadísticas</a></p>}
      </article>)
  }

  const semana = sumar(7)
  const acuerdos = d.acuerdos.filter((a) => !a.hecho && !a.borrado && mia(a) && (!a.para || a.para <= semana))
  const citas = d.citas.filter((c) => !c.hecha && mia(c) && c.fecha <= semana)
  const mias = d.recordatorios.filter((r) => !r.hecho && !r.borrado)
  const plazos = d.pendientes.filter((p) => p.tipo === 'plazo' && mia(p))
  const cuenta = (t) => d.pendientes.filter((p) => p.tipo === t && mia(p)).length
  const documentos = cuenta('documento'), sinVer = cuenta('observar')
  const vence = (f) => f && <small className={f < hoy() ? 'bloquea' : 'muted'}> {f < hoy() ? 'vencido ' : ''}{corto(f)}</small>

  // Sin nombres de jugadores: el texto sale de la app (correo, chat) y allí ya no manda ningún permiso.
  const resumen = async () => {
    const lineas = ['Semana FíoGal',
      ...d.enSemana.map((e) => `• ${corto(diaDe(e.inicio))} ${new Date(e.inicio).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })} ${e.titulo}${e.lugar ? ' (' + e.lugar + ')' : ''}`),
      ...acuerdos.map((a) => `• Acuerdo: ${a.texto}${a.responsable ? ' — ' + a.responsable : ''}${a.para ? ' para ' + corto(a.para) : ''}`),
      ...(citas.length ? [`• Visitas de observación previstas: ${citas.length}`] : [])]
    try { await navigator.clipboard.writeText(lineas.join('\n')); setCopiado('Resumen copiado.') } catch { setCopiado('El navegador no permite copiar aquí.') }
  }

  return (
    <>
      <section className="limites">
        <h2>{!d.fecha ? 'Nada programado' : d.fecha === hoy() ? 'Hoy' : 'Lo próximo: ' + largo(d.fecha)}</h2>
        {d.delDia.map(tarjeta)}
        {!d.fecha && <p className="muted">Crea una <a href="#sesiones">sesión</a>, una <a href="#convocatorias">convocatoria</a> o un <a href="#partidos">partido</a>.</p>}
      </section>
      <section className="limites">
        <h2>Pendiente</h2>
        <ul className="agenda">
          {plazos.map((p, i) => <li key={'p' + i}><a href="#pendiente">{p.texto}</a>{vence(p.fecha)}</li>)}
          {mias.map((r) => <li key={r.id}><a href="#pendiente">{r.texto}</a>{vence(r.fecha)}</li>)}
          {acuerdos.map((a) => <li key={a.id}><a href="#acuerdos">{a.texto}</a><small className="muted"> {a.responsable || 'sin responsable'}</small>{vence(a.para)}</li>)}
          {citas.map((c) => <li key={c.id}><a href="#agenda">Ir a ver a {nombre(c.jugador_id)}</a>{vence(c.fecha)}</li>)}
          {documentos > 0 && <li><a href="#pendiente">{documentos} documentos sin revisar</a></li>}
          {sinVer > 0 && <li><a href="#agenda">{sinVer} jugadores sin observar en 2 meses</a></li>}
        </ul>
        {!plazos.length && !mias.length && !acuerdos.length && !citas.length && !documentos && !sinVer && <p className="muted">Nada pendiente.</p>}
      </section>
      <div className="barra"><button type="button" onClick={resumen}>Copiar resumen de la semana</button><span role="status">{copiado}</span></div>
      {pista && <ModoPista uid={uid} s={pista.s} tareas={pista.tareas} jugadores={pista.jugadores} mensaje={mensaje} cerrar={() => setPista(null)} />}
    </>
  )
}
