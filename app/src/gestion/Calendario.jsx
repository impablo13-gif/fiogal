import { useCallback, useEffect, useState } from 'react'
import { SELECCIONES, listarEventos, crearEvento, papeleraEvento, crearPartido, moverEvento, sesionDeEvento, fichaDeEvento } from './db.js'
import { isoDia, local, sumar, lunes, semana, mesEnSemanas, diasDe, generarIcs } from './calendario.js'

const SEL = Object.fromEntries(SELECCIONES)
const TIPOS = [['entrenamiento', 'Entrenamiento'], ['concentracion', 'Concentración'], ['partido', 'Partido'], ['campeonato', 'Campeonato'], ['viaje', 'Viaje'], ['reunion', 'Reunión'], ['entrega', 'Entrega'], ['otro', 'Otro']]
const TIPO = Object.fromEntries(TIPOS)
const fecha = (d, o) => new Date(d).toLocaleDateString('es-ES', o)
const may = (t) => t[0].toUpperCase() + t.slice(1)
const hora = (d) => new Date(d).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })

export default function Calendario({ uid, usuario, mensaje }) {
  const hoy = isoDia(new Date())
  const [d, setD] = useState({ eventos: [], avisos: [] })
  const [sel, setSel] = useState('')
  const [vista, setVista] = useState('mes')
  const [dia, setDia] = useState(hoy) // día elegido; también manda qué mes o semana se ve
  const [pasados, setPasados] = useState(false)
  const [editando, setEditando] = useState(null) // { id, inicio, fin, lugar } o { id, rival }
  const [aviso, setAviso] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [n, setN] = useState({ seleccion: usuario.sel || (usuario.rol === 'Administración' ? '' : 'sub14'), tipo: 'entrenamiento', titulo: '', inicio: '', fin: '', hasta: '', lugar: '', rival: '' })
  // Solo el técnico de la selección puede crear fichas de partido; el resto crea el evento suelto.
  const conFicha = n.tipo === 'partido' && !!usuario.sel && n.seleccion === usuario.sel
  const cargar = useCallback(async () => setD(await listarEventos(uid)), [uid])
  useEffect(() => { cargar().catch((e) => setAviso(mensaje(e))) }, [cargar]) // eslint-disable-line react-hooks/exhaustive-deps
  const hacer = async (fn) => { try { await fn(); await cargar(); setAviso(''); return true } catch (e) { setAviso(mensaje(e)); return false } }
  const poner = (k) => (e) => setN({ ...n, [k]: e.target.value })
  const ed = (k) => (e) => setEditando({ ...editando, [k]: e.target.value })

  const vivos = d.eventos.filter((e) => !e.borrado && (!sel || !e.seleccion_id || e.seleccion_id === sel))
  const porDia = {}
  for (const e of vivos) for (const k of diasDe(e)) (porDia[k] ||= []).push(e)
  const proximos = vivos.filter((e) => diasDe(e).at(-1) >= hoy)
  const conAviso = proximos.filter((e) => d.avisos.some((a) => a.evento_id === e.id)).length
  const enFecha = new Date(dia + 'T12:00')

  const mover = (pasos) => setDia(isoDia(vista === 'semana' ? sumar(enFecha, 7 * pasos) : new Date(enFecha.getFullYear(), enFecha.getMonth() + pasos, 1, 12)))
  const nuevoEn = (k) => { setN({ ...n, inicio: k + 'T18:00', fin: '', hasta: '' }); setAbierto(true); setTimeout(() => document.getElementById('nuevo-evento')?.scrollIntoView({ block: 'start', behavior: 'smooth' })) }
  const anadir = async (ev) => {
    ev.preventDefault()
    if (await hacer(() => (conFicha ? crearPartido(uid, { ...n, local: 'casa' }) : crearEvento(uid, n)))) { setDia(n.inicio.slice(0, 10)); setN({ ...n, titulo: '', rival: '', hasta: '' }); setAbierto(false) }
  }
  const guardar = async (ev, e) => {
    ev.preventDefault()
    const ok = await hacer(() => ('rival' in editando
      ? fichaDeEvento(uid, e, editando.rival).then((id) => { window.location.hash = 'partidos/' + id })
      : moverEvento(uid, e.id, editando)))
    if (ok) { if (editando.inicio) setDia(editando.inicio.slice(0, 10)); setEditando(null) }
  }
  const preparar = (e) => hacer(async () => { window.location.hash = 'sesiones/' + await sesionDeEvento(uid, e.id) })
  const exportar = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([generarIcs(proximos)], { type: 'text/calendar;charset=utf-8' }))
    a.download = 'fiogal-calendario.ics'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  const tarjeta = (e, k) => {
    const dias = diasDe(e)
    const mio = !!usuario.sel && e.seleccion_id === usuario.sel
    const enlace = e.sesion_id ? ['sesiones/' + e.sesion_id, 'Abrir sesión'] : e.partido_id ? ['partidos/' + e.partido_id, 'Abrir partido'] : e.convocatoria_id ? ['convocatorias/' + e.convocatoria_id, 'Abrir convocatoria'] : null
    return (
      <li key={e.id} className={'ev ev-' + e.tipo}>
        <b>{dias.length > 1 ? `${fecha(e.inicio, { day: 'numeric', month: 'short' })} – ${fecha(dias.at(-1) + 'T12:00', { day: 'numeric', month: 'short' })}` : hora(e.inicio) + (e.fin ? '–' + hora(e.fin) : '')}</b> {e.titulo}
        <div className="muted">{k ? '' : fecha(e.inicio, { weekday: 'short', day: 'numeric' }) + ' · '}{SEL[e.seleccion_id] || 'Federativo'} · {TIPO[e.tipo]}{e.lugar ? ' · ' + e.lugar : ''}</div>
        {d.avisos.filter((a) => a.evento_id === e.id).map((a) => <div key={a.motivo} className="bloquea">⚠ {a.motivo}</div>)}
        <div className="acciones">
          {enlace && <a href={'#' + enlace[0]}>{enlace[1]}</a>}
          {!enlace && mio && e.tipo === 'entrenamiento' && <button type="button" onClick={() => preparar(e)}>Preparar sesión</button>}
          {!e.partido_id && mio && e.tipo === 'partido' && <button type="button" onClick={() => setEditando({ id: e.id, rival: '' })}>Crear ficha</button>}
          <button type="button" onClick={() => setEditando({ id: e.id, inicio: local(e.inicio), fin: e.fin ? local(e.fin) : '', lugar: e.lugar || '' })}>Cambiar</button>
          {!enlace && <button type="button" onClick={() => window.confirm('¿Mandar el evento a la papelera?') && hacer(() => papeleraEvento(uid, e.id, true))}>Quitar</button>}
        </div>
        {editando?.id === e.id && <form className="rapida" onSubmit={(ev) => guardar(ev, e)}>
          {'rival' in editando
            ? <label>Rival <input required minLength={2} maxLength={80} value={editando.rival} onChange={ed('rival')} autoFocus /></label>
            : <>
              <label>Empieza <input type="datetime-local" required value={editando.inicio} onChange={ed('inicio')} /></label>
              <label>Termina (opcional) <input type="datetime-local" min={editando.inicio} value={editando.fin} onChange={ed('fin')} /></label>
              <label>Lugar <input maxLength={120} value={editando.lugar} onChange={ed('lugar')} /></label>
            </>}
          <button className="primario" type="submit">Guardar</button>
          <button type="button" onClick={() => setEditando(null)}>Cancelar</button>
        </form>}
      </li>
    )
  }

  const delDia = (k) => (porDia[k]?.length ? <ul className="agenda">{porDia[k].map((e) => tarjeta(e, k))}</ul> : <p className="muted">Nada apuntado.</p>)
  const lista = vivos.filter((e) => pasados || diasDe(e).at(-1) >= hoy)
  const meses = [...new Set(lista.map((e) => fecha(e.inicio, { month: 'long', year: 'numeric' })))]
  const semanaVista = semana(enFecha)
  const titulo = vista === 'mes' ? fecha(enFecha, { month: 'long', year: 'numeric' }) : `${fecha(semanaVista[0], { day: 'numeric', month: 'short' })} – ${fecha(semanaVista[6], { day: 'numeric', month: 'short', year: 'numeric' })}`

  return (
    <section className="limites calendario">
      <h2>Calendario</h2>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      <div className="filtros">
        <label>Categoría <select value={sel} onChange={(e) => setSel(e.target.value)}><option value="">Todas las que veo</option>{SELECCIONES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        {[['mes', 'Mes'], ['semana', 'Semana'], ['lista', 'Lista']].map(([k, t]) => <button key={k} type="button" className={vista === k ? 'on' : ''} aria-pressed={vista === k} onClick={() => setVista(k)}>{t}</button>)}
        <button type="button" onClick={exportar} disabled={!proximos.length}>Llevar al móvil (.ics)</button>
      </div>
      {conAviso > 0 && <div className="aviso">⚠ {conAviso} eventos próximos coinciden con otros.</div>}

      {vista !== 'lista' && <div className="nav-cal">
        <button type="button" onClick={() => mover(-1)} aria-label={vista === 'mes' ? 'Mes anterior' : 'Semana anterior'}>‹</button>
        <b>{may(titulo)}</b>
        <button type="button" onClick={() => mover(1)} aria-label={vista === 'mes' ? 'Mes siguiente' : 'Semana siguiente'}>›</button>
        <button type="button" onClick={() => setDia(hoy)}>Hoy</button>
      </div>}

      {vista === 'mes' && <>
        <div className="mes">
          {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((x) => <span key={x} className="dow" aria-hidden="true">{x}</span>)}
          {mesEnSemanas(enFecha.getFullYear(), enFecha.getMonth()).flat().map((f) => {
            const k = isoDia(f), evs = porDia[k] || []
            const clases = ['celda', f.getMonth() !== enFecha.getMonth() && 'fuera', isoDia(lunes(f)) === isoDia(lunes(new Date())) && 'esta', k === hoy && 'es-hoy', k === dia && 'elegido'].filter(Boolean).join(' ')
            return <button key={k} type="button" className={clases} aria-pressed={k === dia} aria-label={`${fecha(f, { weekday: 'long', day: 'numeric', month: 'long' })}: ${evs.length} eventos`} onClick={() => setDia(k)}>
              <span className="num">{f.getDate()}</span>
              {evs.slice(0, 3).map((e) => <span key={e.id} className={'chip ev-' + e.tipo}>{e.titulo}</span>)}
              {evs.length > 3 && <span className="mas">+{evs.length - 3}</span>}
            </button>
          })}
        </div>
        <h3>{may(fecha(enFecha, { weekday: 'long', day: 'numeric', month: 'long' }))}</h3>
        {delDia(dia)}
        <button type="button" onClick={() => nuevoEn(dia)}>+ Añadir en este día</button>
      </>}

      {vista === 'semana' && semanaVista.map((f) => <div key={isoDia(f)} className={isoDia(f) === hoy ? 'dia es-hoy' : 'dia'}>
        <h3>{may(fecha(f, { weekday: 'long', day: 'numeric' }))} <button type="button" onClick={() => nuevoEn(isoDia(f))} aria-label={'Añadir el ' + fecha(f, { weekday: 'long', day: 'numeric' })}>+</button></h3>
        {porDia[isoDia(f)] && delDia(isoDia(f))}
      </div>)}

      {vista === 'lista' && <>
        <label className="chk"><input type="checkbox" checked={pasados} onChange={(e) => setPasados(e.target.checked)} /> Ver pasados</label>
        {!lista.length && <p className="muted">No hay eventos{pasados ? '' : ' próximos'}.</p>}
        {meses.map((m) => <div key={m}><h3>{may(m)}</h3><ul className="agenda">{lista.filter((e) => fecha(e.inicio, { month: 'long', year: 'numeric' }) === m).map((e) => tarjeta(e))}</ul></div>)}
      </>}

      <details id="nuevo-evento" open={abierto} onToggle={(e) => setAbierto(e.currentTarget.open)}><summary>Nuevo evento</summary>
        <form className="rapida" onSubmit={anadir}>
          <label>Categoría <select value={n.seleccion} onChange={poner('seleccion')}>{usuario.rol === 'Administración' && <option value="">Federativo (todas)</option>}{SELECCIONES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <label>Tipo <select value={n.tipo} onChange={poner('tipo')}>{TIPOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          {conFicha
            ? <label>Rival (crea también la ficha del partido) <input required minLength={2} maxLength={80} value={n.rival} onChange={poner('rival')} /></label>
            : <label>Título <input required minLength={3} maxLength={120} value={n.titulo} onChange={poner('titulo')} /></label>}
          <label>Empieza <input type="datetime-local" required value={n.inicio} onChange={poner('inicio')} /></label>
          {!conFicha && <label>Termina (opcional; otro día para una concentración) <input type="datetime-local" min={n.inicio} value={n.fin} onChange={poner('fin')} /></label>}
          {!conFicha && <label>Repetir cada semana hasta (opcional) <input type="date" min={n.inicio.slice(0, 10)} value={n.hasta} onChange={poner('hasta')} /></label>}
          <label>Lugar <input maxLength={120} value={n.lugar} onChange={poner('lugar')} /></label>
          <button className="primario" type="submit">Añadir</button>
        </form>
      </details>

      {d.eventos.some((e) => e.borrado && !e.sesion_id && !e.partido_id && !e.convocatoria_id) && <details><summary>Papelera</summary>
        <ul>{d.eventos.filter((e) => e.borrado && !e.sesion_id && !e.partido_id && !e.convocatoria_id).map((e) => <li key={e.id}>{fecha(e.inicio, { day: 'numeric', month: 'short' })} · {e.titulo} <button type="button" onClick={() => hacer(() => papeleraEvento(uid, e.id, false))}>Recuperar</button></li>)}</ul></details>}
    </section>
  )
}
