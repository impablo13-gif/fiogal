import { useCallback, useEffect, useState } from 'react'
import Plan from './Plan.jsx'
import { SELECCIONES, listarSesiones, crearSesion, detalleSesion, marcarAsistencia, alternarContenido, ponerMotivo, papeleraSesion, duplicarSesion, listarContenidos, contenidosTrabajados } from './db.js'

const SEL = Object.fromEntries(SELECCIONES)
const ESTADO = [['presente', 'Vino'], ['avisado', 'Avisó'], ['ausente', 'Faltó']]
const sinTildes = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
export default function Sesiones({ uid, usuario, jugadores, mensaje, inicial = '' }) {
  const [todas, setTodas] = useState([])
  const [cont, setCont] = useState([])
  const [resumen, setResumen] = useState([])
  const [id, setId] = useState(inicial)
  const [d, setD] = useState(null)
  const [aviso, setAviso] = useState('')
  const [q, setQ] = useState('')
  const [copia, setCopia] = useState('')
  const [n, setN] = useState({ seleccion: usuario.sel || 'sub14', titulo: 'Entrenamiento', inicio: '', duracion: 90, lugar: '', objetivo: '' })
  const s = todas.find((x) => x.id === id && !x.borrada)

  const cargar = useCallback(async (abrir) => {
    setTodas(await listarSesiones(uid)); setResumen(await contenidosTrabajados(uid))
    setD(abrir ? await detalleSesion(uid, abrir) : null)
  }, [uid])
  useEffect(() => { listarContenidos(uid).then(setCont).then(() => cargar(inicial)).catch((e) => setAviso(mensaje(e))) }, [cargar]) // eslint-disable-line react-hooks/exhaustive-deps
  const hacer = async (fn, abrir = id) => {
    try { const r = await fn(); const destino = typeof r === 'string' ? r : abrir; setId(destino); await cargar(destino); setAviso('') } catch (e) { setAviso(mensaje(e)) }
  }
  const poner = (k) => (e) => setN({ ...n, [k]: e.target.value })
  const plantilla = s ? jugadores.filter((j) => j.seleccion === s.seleccion_id).sort((a, b) => a.apellidos.localeCompare(b.apellidos)) : []
  const marcado = new Map((d?.asistencia || []).map((x) => [x.jugador_id, x.estado]))
  const motivo = new Map((d?.asistencia || []).map((x) => [x.jugador_id, x.motivo || '']))
  const puestos = new Set(d?.contenidos || [])
  // El rechazo sale junto al campo: con la plantilla entera, el aviso de arriba queda fuera de la pantalla.
  const guardarMotivo = async (campo, jid) => {
    const v = campo.value.trim()
    campo.setCustomValidity('')
    if (v === motivo.get(jid)) return
    try { await ponerMotivo(uid, id, jid, v); await cargar(id) } catch (e) { campo.setCustomValidity(mensaje(e)); campo.reportValidity() }
  }
  const hallados = q.trim() ? cont.filter((c) => sinTildes(c.titulo).includes(sinTildes(q.trim()))).slice(0, 12) : []
  const chip = (c) => <button type="button" key={c.id} aria-pressed={puestos.has(c.id)} onClick={() => hacer(() => alternarContenido(uid, id, c.id, puestos.has(c.id)))}>{c.titulo}{puestos.has(c.id) ? ' ✓' : ''}</button>

  return (
    <section className="limites">
      <h2>Sesiones y asistencia</h2>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      <div className="rapida"><label>Abrir <select value={s ? id : ''} onChange={(e) => hacer(async () => {}, e.target.value)}><option value="">—</option>
        {todas.filter((x) => !x.borrada).map((x) => <option key={x.id} value={x.id}>{new Date(x.inicio).toLocaleDateString('es-ES')} · {SEL[x.seleccion_id]} · {x.titulo} · {x.presentes} presentes</option>)}</select></label></div>
      <details><summary>Nueva sesión</summary>
        <form className="rapida" onSubmit={(e) => { e.preventDefault(); hacer(() => crearSesion(uid, n)) }}>
          <label>Selección <select value={n.seleccion} onChange={poner('seleccion')}>{SELECCIONES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <label>Título <input required minLength={3} maxLength={120} value={n.titulo} onChange={poner('titulo')} /></label>
          <label>Día y hora <input type="datetime-local" required value={n.inicio} onChange={poner('inicio')} /></label>
          <label>Duración (minutos) <input type="number" min={15} max={480} value={n.duracion} onChange={poner('duracion')} /></label>
          <label>Lugar <input maxLength={120} value={n.lugar} onChange={poner('lugar')} /></label>
          <label>Objetivo principal <input maxLength={300} value={n.objetivo} onChange={poner('objetivo')} /></label>
          <button className="primario" type="submit">Crear</button>
        </form>
      </details>

      {s && d?.id === s.id && <div className="ficha">
        <h3>{s.titulo} · {SEL[s.seleccion_id]}</h3>
        <p className="muted">{new Date(s.inicio).toLocaleString('es-ES', { dateStyle: 'full', timeStyle: 'short' })} · {s.duracion_min} min{s.lugar ? ' · ' + s.lugar : ''}{s.objetivo_principal ? ' · ' + s.objetivo_principal : ''}</p>
        <h3>Asistencia</h3>
        <button type="button" onClick={() => hacer(() => marcarAsistencia(uid, id, plantilla.filter((j) => !marcado.has(j.id)).map((j) => j.id), 'presente'))}>Marcar presentes los que faltan por apuntar</button>
        <ul>{plantilla.map((j) => <li key={j.id}><div className="fila"><span>{j.dorsal != null && `${j.dorsal} · `}{j.nombre} {j.apellidos}</span>
          <span className="opciones derecha">{ESTADO.map(([k, t]) => <button type="button" key={k} aria-pressed={marcado.get(j.id) === k} onClick={() => hacer(() => marcarAsistencia(uid, id, [j.id], marcado.get(j.id) === k ? null : k))}>{t}</button>)}</span></div>
          {['avisado', 'ausente'].includes(marcado.get(j.id)) && <div className="rapida"><input key={id + j.id} aria-label={`Motivo de ${j.nombre} ${j.apellidos}`} placeholder="Motivo" maxLength={200} defaultValue={motivo.get(j.id)}
            onInput={(e) => e.target.setCustomValidity('')} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} onBlur={(e) => guardarMotivo(e.target, j.id)} /></div>}</li>)}</ul>
        <h3>Contenidos ({puestos.size})</h3>
        <div className="rapida"><div className="opciones">{cont.filter((c) => puestos.has(c.id)).map(chip)}</div>
          <label>Buscar contenido <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="p. ej. finta, presión, transición" /></label>
          <div className="opciones">{hallados.filter((c) => !puestos.has(c.id)).map(chip)}</div></div>
        <p className="muted">Estructura de apuntes RFEF Nacional B, pendiente de validación; no es el modelo de juego de las selecciones.</p>
        <Plan key={uid + s.id} uid={uid} s={s} plan={d.plan} reporte={d.reporte} plantilla={plantilla} marcado={marcado} motivo={motivo}
          contenidos={cont.filter((c) => puestos.has(c.id)).map((c) => c.titulo)} mensaje={mensaje} alGuardar={(c) => setD((x) => x && { ...x, ...c })} />
        <form className="rapida" onSubmit={(e) => { e.preventDefault(); hacer(async () => { const nueva = await duplicarSesion(uid, s.id, copia); setCopia(''); window.scrollTo(0, 0); return nueva }) }}>
          <label>Repetir esta sesión el día <input type="datetime-local" required value={copia} onChange={(e) => setCopia(e.target.value)} /></label>
          <button type="submit">Duplicar sesión</button>
        </form>
        <div className="barra"><button type="button" className="peligro" onClick={() => window.confirm('¿Mandar la sesión a la papelera? Se puede recuperar.') && hacer(() => papeleraSesion(uid, id, true), '')}>A la papelera</button></div>
      </div>}

      {todas.some((x) => x.borrada) && <details><summary>Papelera ({todas.filter((x) => x.borrada).length})</summary>
        <ul>{todas.filter((x) => x.borrada).map((x) => <li key={x.id}>{x.titulo} · {SEL[x.seleccion_id]} <button type="button" onClick={() => hacer(() => papeleraSesion(uid, x.id, false), x.id)}>Recuperar</button></li>)}</ul></details>}

      <h3>Contenidos trabajados por categoría</h3>
      {resumen.length ? SELECCIONES.filter(([k]) => resumen.some((r) => r.seleccion_id === k)).map(([k, t]) => <details key={k} open><summary>{t}</summary>
        <ul>{resumen.filter((r) => r.seleccion_id === k).map((r) => <li key={r.titulo}>{r.titulo} <small>{r.veces} {r.veces === 1 ? 'sesión' : 'sesiones'} · última {r.ultima}</small></li>)}</ul></details>)
        : <p className="muted">Todavía no hay sesiones pasadas con contenidos.</p>}
    </section>
  )
}
