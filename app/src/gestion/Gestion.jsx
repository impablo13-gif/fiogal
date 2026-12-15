import { useCallback, useEffect, useMemo, useState } from 'react'
import { Sun, CalendarDays, PenLine, Users, ClipboardCheck, Timer, Trophy, Shield, Network, Presentation, Video, Menu } from 'lucide-react'
import { USUARIOS, SELECCIONES, ESTADOS, listarJugadores, alternarSigo, reiniciarBD, copiaBD, restaurarBD, ANIO_REF, cargarLimites, fijarLimite } from './db.js'

import Convocatorias from './Convocatorias.jsx'
import Anotar from './Anotar.jsx'
import Audio from './Audio.jsx'
import Importar from './Importar.jsx'
import Pendiente from './Pendiente.jsx'
import Panel from './Panel.jsx'
import Calendario from './Calendario.jsx'
import Sesiones from './Sesiones.jsx'
import Convocatoria from './Convocatoria.jsx'
import Ficha from './Ficha.jsx'
import Hoy from './Hoy.jsx'
import Partidos from './Partidos.jsx'
import Rivales from './Rivales.jsx'
import Agenda from './Agenda.jsx'
import Puestos from './Puestos.jsx'
import Acuerdos from './Acuerdos.jsx'
import Accesos from './Accesos.jsx'

const ETIQ = Object.fromEntries(ESTADOS)
// Menú lateral (como Nexo): [grupo, [[entrada, icono, secciones]]]; la primera sección es la de la entrada, las demás son pestañas.
const NAV = [
  ['Operaciones', [['Hoy', Sun, ['hoy']], ['Calendario', CalendarDays, ['calendario']], ['Anotar', PenLine, ['anotar', 'audio']]]],
  ['Equipo', [['Jugadores', Users, ['jugadores', 'agenda', 'puestos']], ['Convocatorias', ClipboardCheck, ['convocatorias']]]],
  ['Metodología', [['Sesiones', Timer, ['sesiones']]]],
  ['Competición', [['Partidos', Trophy, ['partidos']], ['Rivales', Shield, ['rivales']]]],
  ['Gestión', [['Cuerpo técnico', Network, ['acuerdos', 'pendiente', 'panel', 'accesos']]]],
]
const NOMBRE = { hoy: 'Hoy', calendario: 'Calendario', anotar: 'Observación', audio: 'Audio', jugadores: 'Lista', agenda: 'Observar', puestos: 'Puestos', convocatorias: 'Convocatorias', sesiones: 'Sesiones', partidos: 'Partidos', rivales: 'Rivales', acuerdos: 'Acuerdos', pendiente: 'Pendiente', panel: 'Panel', accesos: 'Accesos' }
const ENTRADAS = NAV.flatMap(([, e]) => e)
const ABAJO = ['hoy', 'anotar', 'jugadores', 'sesiones'] // barra inferior del móvil; el resto, en «Más»
// Límite de referencia de la selección (confirmado por el usuario o supuesto «año − N»): nacidos en ese año o después.
const fueraDeEdad = (j, lim) => !!(j.seleccion && lim?.[j.seleccion] && Number(j.nacimiento.slice(0, 4)) < lim[j.seleccion].anio)
const ORDEN_ESTADO = Object.fromEntries(ESTADOS.map(([id], i) => [id, i]))
// Clave de ordenación de cada columna (los jugadores sin estado van al final).
const CLAVES = {
  nombre: (j) => `${j.apellidos} ${j.nombre}`, seleccion: (j) => j.seleccion || '', pos: (j) => j.demarcacion_principal || '',
  club: (j) => j.club_actual || '', terr: (j) => j.localidad || '', estado: (j) => (j.estado ? ORDEN_ESTADO[j.estado] : 99),
}
// Una celda de CSV: entre comillas, y neutralizada si empieza como una fórmula (=, +, -, @) para que no se ejecute al abrirla en Excel.
const celda = (v) => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"' }
const descargar = (blob, nombre) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000) }
const SEL = Object.fromEntries(SELECCIONES)
const VACIO = { q: '', seleccion: '', pos: '', estado: '', club: '', terr: '', solo: false, sinEstado: false }

// Mensajes comprensibles para los rechazos que decide la base de datos (no la pantalla).
function mensaje(e) {
  const m = String(e?.message || e)
  if (/row-level security|permission denied/.test(m)) return 'Tu rol no permite esta acción en esa selección. La decisión la toma la base de datos, no la pantalla.'
  if (/datos de salud/.test(m)) return 'La nota parece contener datos de salud: FíoGal no los almacena. Reformúlala sin ellos.'
  if (/pertenencia vigente/.test(m)) return 'El jugador no tiene pertenencia vigente en esa selección.'
  if (/limite_edad/.test(m)) return 'Un límite confirmado exige citar la fuente, y el año debe estar entre 1990 y 2040.'
  if (/dorsal_unico/.test(m)) return 'Hay un dorsal repetido en esa selección: no se ha dado de alta a nadie. Corrígelo en el fichero.'
  if (/check/i.test(m)) return 'Valor no válido (la nota admite hasta 500 caracteres).'
  return m
}

export default function Gestion() {
  const [uid, setUidEstado] = useState(() => USUARIOS.find((u) => u.id === localStorage.getItem('fiogal-usuario'))?.id || USUARIOS[3].id)
  const [ruta, setRuta] = useState(() => window.location.hash.slice(1) || 'hoy')
  const [js, setJs] = useState(null)
  const [f, setF] = useState(VACIO)
  const [aviso, setAviso] = useState('')
  const [menu, setMenu] = useState(false)
  const [orden, setOrden] = useState({ k: 'nombre', dir: 1 })
  const [lim, setLim] = useState({ mapa: {}, filas: [] })
  const [fl, setFl] = useState({ seleccion: 'sub14', competicion: '', anio: '', origen: 'confirmado', fuente: '' })
  const usuario = USUARIOS.find((u) => u.id === uid)

  const cargar = useCallback(async () => {
    try { setJs(await listarJugadores(uid)); setLim(await cargarLimites(uid)); setAviso('') } catch (e) { setJs([]); setAviso(mensaje(e)) }
  }, [uid])
  useEffect(() => { setJs(null); cargar() }, [cargar])
  useEffect(() => { const oir = () => { setRuta(window.location.hash.slice(1) || 'hoy'); setMenu(false); window.scrollTo(0, 0) }; window.addEventListener('hashchange', oir); return () => window.removeEventListener('hashchange', oir) }, [])
  const ir = (r) => { window.location.hash = r }
  const setUid = (id) => { localStorage.setItem('fiogal-usuario', id); setUidEstado(id) }
  const [vista, param] = ruta.split('/')
  const seccion = vista === 'jugador' ? 'jugadores' : vista
  const entrada = ENTRADAS.find(([, , ids]) => ids.includes(seccion)) || ENTRADAS[0]
  const pestanas = entrada[2].filter((k) => (k !== 'panel' || usuario.rol === 'Administración' || usuario.rol === 'Coordinación') && (k !== 'accesos' || usuario.rol === 'Administración'))

  const uniq = (k) => [...new Set((js || []).map((j) => j[k]).filter(Boolean))].sort()
  const lista = useMemo(() => (js || []).filter((j) =>
    (!f.q || `${j.nombre} ${j.apellidos}`.toLowerCase().includes(f.q.toLowerCase())) &&
    (!f.seleccion || j.seleccion === f.seleccion) && (!f.pos || j.demarcacion_principal === f.pos) &&
    (!f.estado || j.estado === f.estado) && (!f.club || j.club_actual === f.club) && (!f.terr || j.localidad === f.terr) &&
    (!f.solo || j.sigo) && (!f.sinEstado || !j.estado)).sort((a, b) => {
      const x = CLAVES[orden.k](a), y = CLAVES[orden.k](b)
      return (x < y ? -1 : x > y ? 1 : 0) * orden.dir
    }), [js, f, orden])
  const todos = js || []
  const porEstado = ESTADOS.map(([id, n]) => [id, n, todos.filter((j) => j.estado === id).length])
  const sinEstadoN = todos.filter((j) => !j.estado).length
  const porSel = SELECCIONES.map(([id, n]) => [id, n, todos.filter((j) => j.seleccion === id).length]).filter((x) => x[2])
  const ordenar = (k) => setOrden((o) => (o.k === k ? { k, dir: -o.dir } : { k, dir: 1 }))
  const flecha = (k) => (orden.k === k ? (orden.dir === 1 ? ' ▲' : ' ▼') : '')
  const siguiendo = (js || []).filter((j) => j.sigo).length
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  const seguir = async (j) => {
    try { await alternarSigo(uid, j.id, j.sigo); await cargar() } catch (e) { setAviso(mensaje(e)) }
  }
  const guardarLimite = async (ev) => {
    ev.preventDefault()
    try { await fijarLimite(uid, fl.seleccion, fl.competicion, Number(fl.anio), fl.origen, fl.fuente); setFl({ ...fl, competicion: '', anio: '', fuente: '' }); setAviso(''); await cargar() } catch (e) { setAviso(mensaje(e)) }
  }
  const puedeFijar = usuario.rol === 'Administración' || usuario.rol === 'Coordinación'
  const exportarCSV = () => {
    if (!lista.length) return
    if (!window.confirm(`Vas a exportar ${lista.length} jugadores con sus datos identificativos. En esta demo son inventados; con datos reales de menores un fichero así exige base jurídica y custodia. ¿Exportar?`)) return
    const cols = [['Nombre', (j) => j.nombre], ['Apellidos', (j) => j.apellidos], ['Nacimiento', (j) => j.nacimiento], ['Selección', (j) => SEL[j.seleccion]],
      ['Posición', (j) => j.demarcacion_principal], ['Club', (j) => j.club_actual], ['Territorio', (j) => j.localidad], ['Estado de seguimiento', (j) => ETIQ[j.estado]]]
    const txt = [cols.map((c) => celda(c[0])).join(';'), ...lista.map((j) => cols.map((c) => celda(c[1](j))).join(';'))].join('\r\n')
    descargar(new Blob(['﻿' + txt], { type: 'text/csv;charset=utf-8' }), `jugadores_${new Date().toISOString().slice(0, 10)}.csv`)
  }
  const copiaSeguridad = async () => {
    try { descargar(await copiaBD(), `fiogal-base-datos_${new Date().toISOString().slice(0, 10)}.tar.gz`); setAviso('') } catch (e) { setAviso('No se pudo crear la copia: ' + mensaje(e)) }
  }
  const restaurar = async (e) => {
    const fichero = e.target.files[0]; e.target.value = ''
    if (!fichero || !window.confirm('Se sustituyen TODOS los datos de este navegador por los de la copia. ¿Continuar?')) return
    setAviso('Restaurando la copia… puede tardar medio minuto. No cierres la página.')
    try { await restaurarBD(fichero); window.location.reload() } catch (err) { setAviso('No se pudo restaurar. Comprueba que el fichero es una copia de esta versión de FíoGal y recarga la página.'); console.error(err) }
  }
  const reiniciar = async () => {
    if (!window.confirm('Se borra la base de datos de pruebas de este navegador y se vuelve a crear con los datos sintéticos iniciales. ¿Continuar?')) return
    await reiniciarBD(); window.location.reload()
  }

  return (
    <div className="armazon">
      <header className="barra-movil">
        <span className="logo">FG</span><b>FíoGal</b>
      </header>
      <aside className={'lateral' + (menu ? ' abierto' : '')} aria-label="Navegación principal">
        <a className="marca" href="#hoy"><span className="logo">FG</span><span><b>FíoGal</b><small>Selecciones de fútbol sala</small></span></a>
        <div className="menu">
          {NAV.map(([g, es]) => <div key={g}>
            <div className="grp">{g}</div>
            {es.map(([n, Icono, ids]) => <a key={n} href={'#' + ids[0]} aria-current={entrada[0] === n ? 'page' : undefined}><Icono size={17} aria-hidden="true" />{n}</a>)}
            {g === 'Metodología' && <><a href="./pizarras/"><Presentation size={17} aria-hidden="true" />Pizarras ↗</a><a href="./pizarras/atalaya.html"><Video size={17} aria-hidden="true" />Vídeo ↗</a></>}
          </div>)}
        </div>
        <label className="pie-lateral">Entrar como <select value={uid} onChange={(e) => setUid(e.target.value)} aria-label="Usuario de prueba">{USUARIOS.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</select></label>
      </aside>
      {menu && <div className="velo" onClick={() => setMenu(false)} />}
      <div className="columna">
      {pestanas.length > 1 && <nav className="secciones" aria-label={'Secciones de ' + entrada[0]}>{pestanas.map((k) =>
        <a key={k} href={'#' + k} aria-current={seccion === k ? 'page' : undefined}>{NOMBRE[k]}</a>)}</nav>}
      <main className="pagina">
        <details className="aviso aviso-rojo"><summary><b>Pruebas: datos inventados.</b> {usuario.nombre}</summary>
          <p>No introduzcas datos reales. La base de datos (el mismo esquema y los mismos permisos que <code>sql/</code>) vive solo en este navegador; no hay servidor ni inicio de sesión real: eliges con qué usuario de prueba entras.</p>
          <div className="barra">
            {usuario.rol === 'Administración' && <button onClick={copiaSeguridad}>Copia de seguridad de la base</button>}
            {usuario.rol === 'Administración' && <label>Restaurar una copia <input type="file" accept=".gz,application/gzip" onChange={restaurar} /></label>}
            <button onClick={reiniciar} className="peligro">Reiniciar datos de prueba</button>
          </div>
        </details>
        {aviso && <div className="aviso" role="alert">{aviso}</div>}

        {vista === 'anotar' && <Anotar key={uid} uid={uid} usuario={usuario} jugadores={js} inicial={param} mensaje={mensaje} />}
        {vista === 'jugador' && <Ficha key={uid + param} uid={uid} jugador={js?.find((j) => j.id === param)} cargando={!js} fuera={(j) => fueraDeEdad(j, lim.mapa)} mensaje={mensaje} alCambiar={cargar} />}
        {vista === 'convocatorias' && <>
          <Convocatoria key={uid + param} inicial={param} uid={uid} usuario={usuario} jugadores={todos} mensaje={mensaje} />
          <Convocatorias uid={uid} jugadores={todos} fuera={(j) => fueraDeEdad(j, lim.mapa)} mensaje={mensaje} />
        </>}
        {vista === 'sesiones' && <Sesiones key={uid + param} inicial={param} uid={uid} usuario={usuario} jugadores={todos} mensaje={mensaje} />}
        {vista === 'calendario' && <Calendario key={uid} uid={uid} usuario={usuario} mensaje={mensaje} />}
        {vista === 'pendiente' && <Pendiente key={uid} uid={uid} jugadores={todos} mensaje={mensaje} />}
        {vista === 'panel' && <Panel key={uid} uid={uid} mensaje={mensaje} />}
        {vista === 'audio' && <Audio key={uid} uid={uid} usuario={usuario} jugadores={todos} mensaje={mensaje} />}
        {vista === 'hoy' && <Hoy key={uid} uid={uid} usuario={usuario} jugadores={todos} cargando={!js} mensaje={mensaje} />}
        {vista === 'partidos' && <Partidos key={uid + param} inicial={param} uid={uid} usuario={usuario} jugadores={todos} mensaje={mensaje} />}
        {vista === 'rivales' && <Rivales key={uid + param} inicial={param} uid={uid} usuario={usuario} mensaje={mensaje} />}
        {vista === 'agenda' && <Agenda key={uid} uid={uid} jugadores={todos} mensaje={mensaje} />}
        {vista === 'puestos' && <Puestos jugadores={todos} usuario={usuario} />}
        {vista === 'accesos' && <Accesos key={uid} uid={uid} mensaje={mensaje} />}
        {vista === 'acuerdos' && <Acuerdos key={uid} uid={uid} usuario={usuario} mensaje={mensaje} />}
        {vista === 'jugadores' && (<>
        <h1>Base de datos de jugadores</h1>
        <Importar key={uid} uid={uid} usuario={usuario} mensaje={mensaje} alImportar={cargar} />
        <section className="resumen" aria-label="Resumen de la base de datos">
          <div className="cifra"><b>{todos.length}</b><span>jugadores visibles</span></div>
          <div className="cifra"><b>{sinEstadoN}</b><span>sin estado de seguimiento</span></div>
          <div className="cifra"><b>{siguiendo}</b><span>en mi seguimiento</span></div>
          <div className="chips" aria-label="Jugadores por estado">{porEstado.map(([id, n, c]) =>
            <button key={id} className={'estado e-' + id + (f.estado === id ? ' sel' : '')} onClick={() => setF({ ...f, estado: f.estado === id ? '' : id })} aria-pressed={f.estado === id}>{n} · {c}</button>)}</div>
          <div className="chips" aria-label="Jugadores por selección">{porSel.map(([id, n, c]) =>
            <button key={id} className={'estado' + (f.seleccion === id ? ' sel' : '')} onClick={() => setF({ ...f, seleccion: f.seleccion === id ? '' : id })} aria-pressed={f.seleccion === id}>{n} · {c}</button>)}</div>
        </section>
        <div className="filtros">
          <input type="search" placeholder="Buscar por nombre" value={f.q} onChange={set('q')} aria-label="Buscar por nombre" />
          <label>Selección <select value={f.seleccion} onChange={set('seleccion')}><option value="">Todas</option>{SELECCIONES.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
          <label>Posición <select value={f.pos} onChange={set('pos')}><option value="">Todas</option>{uniq('demarcacion_principal').map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Seguimiento <select value={f.estado} onChange={set('estado')}><option value="">Todos</option>{ESTADOS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
          <label>Club <select value={f.club} onChange={set('club')}><option value="">Todos</option>{uniq('club_actual').map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Territorio <select value={f.terr} onChange={set('terr')}><option value="">Todos</option>{uniq('localidad').map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="chk"><input type="checkbox" checked={f.solo} onChange={set('solo')} /> Solo los que sigo</label>
          <label className="chk"><input type="checkbox" checked={f.sinEstado} onChange={set('sinEstado')} /> Sin estado</label>
          <button onClick={() => setF(VACIO)}>Limpiar</button>
          <button onClick={exportarCSV} disabled={!lista.length}>Exportar CSV ({lista.length})</button>
        </div>
        <p className="sub">{js ? <><b>{lista.length}</b> de {js.length} jugadores visibles para este usuario · {siguiendo} en mi seguimiento personal</> : 'Cargando la base de datos local…'}</p>

        <div className="tabla-marco"><table>
          <thead><tr>{[['nombre', 'Jugador'], ['seleccion', 'Selección'], ['pos', 'Posición'], ['club', 'Club'], ['terr', 'Territorio'], ['estado', 'Seguimiento']].map(([k, t]) =>
            <th key={k} aria-sort={orden.k === k ? (orden.dir === 1 ? 'ascending' : 'descending') : 'none'}><button className="ord" onClick={() => ordenar(k)}>{t}{flecha(k)}</button></th>)}<th></th></tr></thead>
          <tbody>
            {lista.map((j) => (
              <tr key={j.id} onClick={() => ir('jugador/' + j.id)}>
                <td><a href={'#jugador/' + j.id}><b>{j.nombre} {j.apellidos}</b></a>{fueraDeEdad(j, lim.mapa) && <span className="tag aviso-edad" title="Nació antes del límite de edad de su selección (regla de demostración)"> edad</span>}</td><td>{SEL[j.seleccion] || '—'}</td><td>{j.demarcacion_principal}</td><td>{j.club_actual}</td><td>{j.localidad}</td>
                <td>{j.estado ? <span className={'estado e-' + j.estado}>{ETIQ[j.estado]}</span> : <span className="muted">Sin estado</span>}</td>
                <td><button className={j.sigo ? 'on' : ''} aria-pressed={j.sigo} onClick={(e) => { e.stopPropagation(); seguir(j) }}>{j.sigo ? '★ Sigo' : '☆ Seguir'}</button></td>
              </tr>))}
            {js && !lista.length && <tr><td colSpan="7" className="muted">{js.length ? 'Ningún jugador cumple los filtros.' : 'Este usuario no puede ver ningún jugador.'}</td></tr>}
          </tbody>
        </table></div>

        <details className="limites">
          <summary>Límites de edad por competición</summary>
          <p className="muted"><b>U-N = «Under N»</b>: jugadores menores de N años (Sub-10 = menores de 15). Cada competición fija un año de nacimiento mínimo (nacidos en ese año o después). Mientras no haya uno confirmado se usa el supuesto «año en que se juega la competición − N» ({ANIO_REF} − N en la temporada 2026-27). Los fija administración o coordinación tras leer las bases, citando la fuente.</p>
          <div className="tabla-marco"><table>
            <thead><tr><th>Selección</th><th>Referencia (nacidos en … o después)</th><th>Competición</th><th>Origen</th><th>Fuente</th></tr></thead>
            <tbody>{SELECCIONES.map(([id, n]) => {
              const r = lim.mapa[id]; const filas = lim.filas.filter((x) => x.seleccion_id === id)
              return filas.length ? filas.map((x, i) => <tr key={id + x.competicion}><td>{i === 0 ? n : ''}</td><td>{i === 0 && r ? r.anio : ''}</td><td>{x.competicion} ({x.anio})</td><td>{x.origen}</td><td>{x.fuente || '—'}</td></tr>)
                : <tr key={id}><td>{n}</td><td>{r ? r.anio : '—'}</td><td className="muted">sin competición registrada</td><td>supuesto</td><td className="muted">—</td></tr>
            })}</tbody></table></div>
          {puedeFijar ? (
            <form onSubmit={guardarLimite} className="nuevo">
              <h3>Fijar el límite de una competición</h3>
              <label>Selección <select value={fl.seleccion} onChange={(e) => setFl({ ...fl, seleccion: e.target.value })}>{SELECCIONES.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
              <label>Competición <input value={fl.competicion} minLength={3} maxLength={120} required onChange={(e) => setFl({ ...fl, competicion: e.target.value })} /></label>
              <label>Nacidos en este año o después <input type="number" min="1990" max="2040" required value={fl.anio} onChange={(e) => setFl({ ...fl, anio: e.target.value })} /></label>
              <label>Origen <select value={fl.origen} onChange={(e) => setFl({ ...fl, origen: e.target.value })}><option value="confirmado">Confirmado (según las bases)</option><option value="supuesto">Supuesto</option></select></label>
              <label>Fuente (obligatoria si está confirmado) <input value={fl.fuente} maxLength={300} onChange={(e) => setFl({ ...fl, fuente: e.target.value })} placeholder="p. ej. Bases del campeonato, art. 5" /></label>
              <button className="primario" type="submit">Registrar límite</button>
            </form>) : <p className="muted">Solo administración y coordinación pueden fijar un límite.</p>}
        </details>
        </>)}
        <p className="pie">Las lecturas de listados y fichas quedan registradas por la base de datos. Persistencia: IndexedDB de este navegador (si se borran los datos del sitio, se pierden). Pendiente: conexión a un Supabase real (sin ella no se sincroniza entre dispositivos).</p>
      </main>
      </div>
      <nav className="inferior" aria-label="Accesos rápidos">
        {ABAJO.map((id) => { const [n, Icono] = ENTRADAS.find((e) => e[2][0] === id); return <a key={id} href={'#' + id} aria-current={entrada[0] === n ? 'page' : undefined}><Icono size={20} aria-hidden="true" />{n}</a> })}
        <button onClick={() => setMenu(!menu)} aria-expanded={menu}><Menu size={20} aria-hidden="true" />Más</button>
      </nav>
    </div>
  )
}
