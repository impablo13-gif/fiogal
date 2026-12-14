import { useCallback, useEffect, useState } from 'react'
import { SELECCIONES, listarEventos, crearEvento, papeleraEvento, crearPartido } from './db.js'

const SEL = Object.fromEntries(SELECCIONES)
const TIPOS = [['entrenamiento', 'Entrenamiento'], ['concentracion', 'Concentración'], ['partido', 'Partido'], ['campeonato', 'Campeonato'], ['viaje', 'Viaje'], ['reunion', 'Reunión'], ['entrega', 'Entrega'], ['otro', 'Otro']]
const TIPO = Object.fromEntries(TIPOS)
const mes = (d) => new Date(d).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })

export default function Calendario({ uid, usuario, mensaje }) {
  const [d, setD] = useState({ eventos: [], avisos: [] })
  const [sel, setSel] = useState('')
  const [pasados, setPasados] = useState(false)
  const [aviso, setAviso] = useState('')
  const [n, setN] = useState({ seleccion: usuario.sel || (usuario.rol === 'Administración' ? '' : 'sub14'), tipo: 'partido', titulo: '', inicio: '', fin: '', lugar: '', rival: '' })
  // Solo el técnico de la selección puede crear fichas de partido; el resto crea el evento suelto, como antes.
  const conFicha = n.tipo === 'partido' && !!usuario.sel && n.seleccion === usuario.sel
  const cargar = useCallback(async () => setD(await listarEventos(uid)), [uid])
  useEffect(() => { cargar().catch((e) => setAviso(mensaje(e))) }, [cargar]) // eslint-disable-line react-hooks/exhaustive-deps
  const hacer = async (fn) => { try { await fn(); await cargar(); setAviso('') } catch (e) { setAviso(mensaje(e)) } }
  const poner = (k) => (e) => setN({ ...n, [k]: e.target.value })

  const desde = new Date(); desde.setHours(0, 0, 0, 0)
  const vivos = d.eventos.filter((e) => !e.borrado && (!sel || !e.seleccion_id || e.seleccion_id === sel) && (pasados || new Date(e.fin || e.inicio) >= desde))
  const meses = [...new Set(vivos.map((e) => mes(e.inicio)))]
  const conAviso = vivos.filter((e) => d.avisos.some((a) => a.evento_id === e.id)).length

  return (
    <section className="limites">
      <h2>Calendario</h2>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      <div className="filtros">
        <label>Categoría <select value={sel} onChange={(e) => setSel(e.target.value)}><option value="">Todas las que veo</option>{SELECCIONES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label className="chk"><input type="checkbox" checked={pasados} onChange={(e) => setPasados(e.target.checked)} /> Ver pasados</label>
      </div>
      {conAviso > 0 && <div className="aviso">⚠ {conAviso} eventos coinciden con otros.</div>}
      <details><summary>Nuevo evento</summary>
        <form className="rapida" onSubmit={(e) => { e.preventDefault(); hacer(async () => { await (conFicha ? crearPartido(uid, { ...n, local: 'casa' }) : crearEvento(uid, n)); setN({ ...n, titulo: '', rival: '' }) }) }}>
          <label>Categoría <select value={n.seleccion} onChange={poner('seleccion')}>{usuario.rol === 'Administración' && <option value="">Federativo (todas)</option>}{SELECCIONES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <label>Tipo <select value={n.tipo} onChange={poner('tipo')}>{TIPOS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          {conFicha
            ? <label>Rival (crea también la ficha del partido) <input required minLength={2} maxLength={80} value={n.rival} onChange={poner('rival')} /></label>
            : <label>Título <input required minLength={3} maxLength={120} value={n.titulo} onChange={poner('titulo')} /></label>}
          <label>Empieza <input type="datetime-local" required value={n.inicio} onChange={poner('inicio')} /></label>
          {!conFicha && <label>Termina (opcional) <input type="datetime-local" min={n.inicio} value={n.fin} onChange={poner('fin')} /></label>}
          <label>Lugar <input maxLength={120} value={n.lugar} onChange={poner('lugar')} /></label>
          <button className="primario" type="submit">Añadir</button>
        </form>
      </details>
      {!vivos.length && <p className="muted">No hay eventos{pasados ? '' : ' próximos'}.</p>}
      {meses.map((m) => <div key={m}><h3>{m}</h3><ul className="agenda">{vivos.filter((e) => mes(e.inicio) === m).map((e) => <li key={e.id}>
        <b>{new Date(e.inicio).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' })} · {new Date(e.inicio).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</b> {e.titulo}
        <div className="muted">{SEL[e.seleccion_id] || 'Federativo'} · {TIPO[e.tipo]}{e.lugar ? ' · ' + e.lugar : ''}</div>
        {d.avisos.filter((a) => a.evento_id === e.id).map((a) => <div key={a.motivo} className="bloquea">⚠ {a.motivo}</div>)}
        {!e.ligado && <button type="button" onClick={() => window.confirm('¿Mandar el evento a la papelera?') && hacer(() => papeleraEvento(uid, e.id, true))}>Quitar</button>}
      </li>)}</ul></div>)}
      {d.eventos.some((e) => e.borrado && !e.ligado) && <details><summary>Papelera</summary>
        <ul>{d.eventos.filter((e) => e.borrado && !e.ligado).map((e) => <li key={e.id}>{e.titulo} <button type="button" onClick={() => hacer(() => papeleraEvento(uid, e.id, false))}>Recuperar</button></li>)}</ul></details>}
    </section>
  )
}
