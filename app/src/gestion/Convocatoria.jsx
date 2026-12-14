import { useCallback, useEffect, useState } from 'react'
import { SELECCIONES, listarConvocatorias, crearConvocatoria, detalleConvocatoria, convocar, desconvocar, responder, publicar, reabrir, papeleraConvocatoria } from './db.js'

const SEL = Object.fromEntries(SELECCIONES)
const RESPUESTA = [['convocado', 'Sin respuesta'], ['confirmado', 'Confirmado'], ['no_disponible', 'No puede'], ['reserva', 'Reserva']]
const cuando = (d) => new Date(d).toLocaleString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
const dia = (d) => new Date(d + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })

// Mensaje por club para copiar. Solo nombre y dorsal: ni fecha de nacimiento ni motivos. La plataforma no envía nada.
export const mensajeClub = (c, club, nombres) => `Buenos días, ${club}:
Desde la selección gallega ${SEL[c.seleccion_id]} de fútbol sala comunicamos la convocatoria «${c.titulo}», ${cuando(c.inicio)}${c.lugar ? ', en ' + c.lugar : ''}.
Jugadores de vuestro club: ${nombres.join(', ')}.
${c.responder_antes ? `Rogamos confirmación antes del ${dia(c.responder_antes)}.` : 'Rogamos confirmación de asistencia.'}
Gracias.`

export default function Convocatoria({ uid, usuario, jugadores, mensaje, inicial = '' }) {
  const [todas, setTodas] = useState([])
  const [id, setId] = useState(inicial)
  const [d, setD] = useState(null)
  const [aviso, setAviso] = useState('')
  const [copiado, setCopiado] = useState('')
  const [n, setN] = useState({ seleccion: usuario.sel || 'sub14', tipo: 'concentracion', titulo: '', inicio: '', lugar: '', antes: '' })
  const c = todas.find((x) => x.id === id && !x.borrada)

  const cargar = useCallback(async (abrir) => {
    setTodas(await listarConvocatorias(uid))
    setD(abrir ? await detalleConvocatoria(uid, abrir) : null)
  }, [uid])
  useEffect(() => { cargar(inicial).catch((e) => setAviso(mensaje(e))) }, [cargar]) // eslint-disable-line react-hooks/exhaustive-deps
  const hacer = async (fn, abrir = id) => {
    try { const r = await fn(); const destino = typeof r === 'string' ? r : abrir; setId(destino); await cargar(destino); setAviso('') } catch (e) { setAviso(mensaje(e)) }
  }
  const poner = (k) => (e) => setN({ ...n, [k]: e.target.value })

  const dentro = new Map((d?.convocados || []).map((x) => [x.jugador_id, x.estado]))
  const porJugador = (jid) => (d?.problemas || []).filter((p) => p.jugador_id === jid)
  const plantilla = c ? jugadores.filter((j) => j.seleccion === c.seleccion_id || dentro.has(j.id)).sort((a, b) => a.apellidos.localeCompare(b.apellidos)) : []
  const convocados = plantilla.filter((j) => dentro.has(j.id))
  const bloquean = (d?.problemas || []).filter((p) => p.nivel === 'bloquea' && dentro.has(p.jugador_id)).length
  const clubes = [...new Set(convocados.map((j) => j.club_actual || 'Sin club'))].sort()
  const nombre = (j) => `${j.nombre} ${j.apellidos}${j.dorsal != null ? ` (${j.dorsal})` : ''}`
  const copiar = async (club, texto) => { try { await navigator.clipboard.writeText(texto); setCopiado(club) } catch { setAviso('No se pudo copiar: selecciona el texto a mano.') } }
  const motivos = (jid) => porJugador(jid).map((p) => <div key={p.motivo} className={p.nivel === 'bloquea' ? 'bloquea' : 'advierte'}>{p.nivel === 'bloquea' ? '✗' : '!'} {p.motivo}</div>)

  return (
    <section className="limites">
      <h2>Convocatorias</h2>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      <div className="rapida">
        <label>Abrir <select value={c ? id : ''} onChange={(e) => hacer(async () => {}, e.target.value)}><option value="">—</option>
          {todas.filter((x) => !x.borrada).map((x) => <option key={x.id} value={x.id}>{SEL[x.seleccion_id]} · {x.titulo} · {new Date(x.inicio).toLocaleDateString('es-ES')} · {x.publicada ? 'publicada' : 'borrador'}</option>)}</select></label>
      </div>
      <details><summary>Nueva convocatoria</summary>
        <form className="rapida" onSubmit={(e) => { e.preventDefault(); hacer(async () => { const nueva = await crearConvocatoria(uid, n); setN({ ...n, titulo: '' }); return nueva }) }}>
          <label>Selección <select value={n.seleccion} onChange={poner('seleccion')}>{SELECCIONES.map(([s, t]) => <option key={s} value={s}>{t}</option>)}</select></label>
          <label>Tipo <select value={n.tipo} onChange={poner('tipo')}><option value="concentracion">Concentración</option><option value="entrenamiento">Entrenamiento</option><option value="partido">Partido</option><option value="campeonato">Campeonato</option></select></label>
          <label>Título <input required minLength={3} maxLength={120} value={n.titulo} onChange={poner('titulo')} /></label>
          <label>Día y hora <input type="datetime-local" required value={n.inicio} onChange={poner('inicio')} /></label>
          <label>Lugar <input maxLength={120} value={n.lugar} onChange={poner('lugar')} /></label>
          <label>Confirmar antes del <input type="date" value={n.antes} onChange={poner('antes')} /></label>
          <button className="primario" type="submit">Crear</button>
        </form>
      </details>

      {c && d && <div className="ficha">
        <h3>{c.titulo} · {SEL[c.seleccion_id]} {c.publicada ? <span className="tag">Publicada (versión {c.version})</span> : <span className="tag">Borrador</span>}</h3>
        <p className="muted">{cuando(c.inicio)}{c.lugar ? ' · ' + c.lugar : ''} · {convocados.length} convocados</p>
        {porJugador(null).map((p) => <div key={p.motivo} className="aviso">{p.motivo}</div>)}

        {!c.publicada ? <>
          <ul>{plantilla.map((j) => <li key={j.id}>
            <label className="fila"><input type="checkbox" checked={dentro.has(j.id)} onChange={() => hacer(() => (dentro.has(j.id) ? desconvocar : convocar)(uid, id, j.id))} /> {nombre(j)} <small>{j.demarcacion_principal} · {j.club_actual}</small></label>
            {motivos(j.id)}</li>)}</ul>
          <div className="barra">
            <button type="button" className="principal" disabled={!convocados.length || bloquean > 0} onClick={() => window.confirm(`¿Publicar con ${convocados.length} jugadores? La lista quedará cerrada.`) && hacer(() => publicar(uid, id))}>Publicar</button>
            {bloquean > 0 && <span className="bloquea">Hay {bloquean} incumplimientos que impiden publicar.</span>}
            <button type="button" className="peligro" onClick={() => window.confirm('¿Mandar a la papelera? Se puede recuperar.') && hacer(() => papeleraConvocatoria(uid, id, true), '')}>A la papelera</button>
          </div>
        </> : <>
          <h3>Confirmaciones</h3>
          <p>{RESPUESTA.map(([k, t]) => `${t}: ${[...dentro.values()].filter((x) => x === k).length}`).join(' · ')}</p>
          <ul>{convocados.map((j) => <li key={j.id}><label className="fila">{nombre(j)}
            <select value={dentro.get(j.id)} onChange={(e) => hacer(() => responder(uid, id, j.id, e.target.value))}>{RESPUESTA.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>{motivos(j.id)}</li>)}</ul>
          <h3>Mensajes para los clubes</h3>
          <p className="muted">Se copian y los envías tú. FíoGal no envía nada.</p>
          {clubes.map((club) => { const texto = mensajeClub(c, club, convocados.filter((j) => (j.club_actual || 'Sin club') === club).map(nombre)); return (
            <div key={club} className="rapida"><label>{club}<textarea readOnly rows={6} value={texto} /></label><button type="button" onClick={() => copiar(club, texto)}>{copiado === club ? 'Copiado ✓' : 'Copiar mensaje'}</button></div>) })}
          <div className="barra"><button type="button" onClick={() => window.confirm('Al reabrir se puede cambiar la lista y habrá que publicarla de nuevo. ¿Reabrir?') && hacer(() => reabrir(uid, id))}>Reabrir</button></div>
        </>}
      </div>}

      {todas.some((x) => x.borrada) && <details><summary>Papelera ({todas.filter((x) => x.borrada).length})</summary>
        <ul>{todas.filter((x) => x.borrada).map((x) => <li key={x.id}>{x.titulo} · {SEL[x.seleccion_id]} <button type="button" onClick={() => hacer(() => papeleraConvocatoria(uid, x.id, false), x.id)}>Recuperar</button></li>)}</ul></details>}
    </section>
  )
}
