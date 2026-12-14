import { useCallback, useEffect, useState } from 'react'
import { SELECCIONES, ESTADOS, ETIQUETAS, fichaJugador, registrarEstado, borrarObservacion } from './db.js'

const SEL = Object.fromEntries(SELECCIONES)
const ETIQ = Object.fromEntries(ESTADOS)
const TAG = Object.fromEntries(ETIQUETAS)
const enlace = (u) => u?.startsWith('https://') ? <a href={u} target="_blank" rel="noreferrer noopener">Ver clip</a> : null

// Todo lo de un jugador en una sola pantalla. Lo que no se puede ver según el rol llega ya filtrado por la base de datos.
export default function Ficha({ uid, jugador: j, cargando, fuera, mensaje, alCambiar }) {
  const [d, setD] = useState(null)
  const [aviso, setAviso] = useState('')
  const [est, setEst] = useState('observacion')
  const [nota, setNota] = useState('')
  const id = j?.id
  const cargar = useCallback(async () => { if (id) setD(await fichaJugador(uid, id)) }, [uid, id])
  useEffect(() => { cargar().catch((e) => setAviso(mensaje(e))) }, [cargar]) // eslint-disable-line react-hooks/exhaustive-deps
  const hacer = async (fn) => { try { await fn(); await cargar(); setAviso('') } catch (e) { setAviso(mensaje(e)) } }

  if (!j) return <p className="muted">{cargando ? 'Cargando…' : 'Este jugador no existe o no lo puedes ver.'}</p>
  const vivas = d?.observaciones.filter((o) => !o.borrada) || []
  const papelera = d?.observaciones.filter((o) => o.borrada) || []
  const clips = d ? [...vivas.filter((o) => o.clip_url).map((o) => ({ id: o.id, fecha: o.fecha, de: TAG[o.etiqueta], url: o.clip_url })),
    ...d.evaluaciones.filter((e) => e.evidencia_url).map((e) => ({ id: e.id, fecha: e.fecha, de: 'Evaluación', url: e.evidencia_url }))] : []

  return (
    <article className="ficha" aria-label="Ficha del jugador">
      <h2>{j.dorsal != null && `${j.dorsal} · `}{j.nombre} {j.apellidos}</h2>
      <p className="muted">{SEL[j.seleccion] || 'Sin selección'} · {j.demarcacion_principal} · {j.club_actual} · {j.localidad} · nacido el {j.nacimiento}{fuera(j) && <span className="tag aviso-edad"> fuera de edad</span>}</p>
      <a className="boton-enlace" href={'#anotar/' + j.id}>+ Observación</a>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      {!d ? <p className="muted">Cargando ficha…</p> : <>
        <section><h3>Observaciones ({vivas.length})</h3>
          {vivas.length ? <ul>{vivas.map((o) => <li key={o.id}><span className="tag">{TAG[o.etiqueta]}</span> <small>{o.fecha}{o.partido ? ' · ' + o.partido : ''} · {o.autor}</small><div>{o.texto}</div>{enlace(o.clip_url)}
            {o.mia && <div><button type="button" onClick={() => hacer(() => borrarObservacion(uid, o.id))}>Borrar</button></div>}</li>)}</ul>
            : <p className="muted">Sin observaciones visibles para este usuario.</p>}
          {papelera.length > 0 && <details><summary>Papelera ({papelera.length})</summary><ul>{papelera.map((o) => <li key={o.id} className="borrada"><small>{o.fecha} · {o.autor}</small><div>{o.texto}</div><button type="button" onClick={() => hacer(() => borrarObservacion(uid, o.id, true))}>Recuperar</button></li>)}</ul></details>}
        </section>
        <section><h3>Clips ({clips.length})</h3>
          {clips.length ? <ul>{clips.map((c) => <li key={c.id}><small>{c.fecha} · {c.de}</small> {enlace(c.url)}</li>)}</ul> : <p className="muted">Sin clips enlazados.</p>}</section>
        <section><h3>Convocatorias</h3>
          {d.listas.length + d.convocatorias.length ? <ul>
            {d.convocatorias.map((c) => <li key={c.id}>{c.titulo || 'Convocatoria'} <small>{c.fecha} · {SEL[c.seleccion_id]} · {c.estado}</small></li>)}
            {d.listas.map((l) => <li key={l.id}>Lista {l.tipo === 'definitiva' ? 'definitiva' : 'de preinscripción'} <small>{SEL[l.seleccion_id]} · límite {l.fecha_limite || 'sin fecha'}</small></li>)}
          </ul> : <p className="muted">No consta en ninguna.</p>}</section>
        <section><h3>Partidos</h3>
          {d.partidos.length ? <>
            <p>{d.partidos.length} partidos · {['minutos', 'goles', 'asistencias', 'faltas'].map((k) => `${d.partidos.reduce((t, p) => t + (p[k] || 0), 0)} ${k}`).join(' · ')}</p>
            <ul>{d.partidos.slice(0, 8).map((p) => <li key={p.partido_id}><a href={'#partidos/' + p.partido_id}>{p.rival || 'Sin rival'}</a> <small>{p.fecha} · {p.minutos ?? '—'} min · {p.goles} goles · {p.asistencias} asist. · {p.faltas} faltas</small></li>)}</ul>
          </> : <p className="muted">Sin partidos apuntados.</p>}</section>
        <section><h3>Asistencia</h3>
          {d.asistencia.length ? <>
            <p>{d.asistencia.filter((a) => a.estado === 'presente').length} de {d.asistencia.length} sesiones · {d.asistencia.filter((a) => a.estado === 'avisado').length} ausencias avisadas · {d.asistencia.filter((a) => a.estado === 'ausente').length} sin avisar</p>
            <ul>{d.asistencia.slice(0, 8).map((a) => <li key={a.id}>{a.titulo} <small>{a.fecha} · {a.estado}{a.motivo ? ' · ' + a.motivo : ''}</small></li>)}</ul>
          </> : <p className="muted">Sin asistencia apuntada.</p>}</section>
        <section><h3>Trayectoria</h3>
          <ul>{d.pertenencias.map((p, i) => <li key={i}>{SEL[p.seleccion_id]} {p.temporada_id} <small>{p.estado} · desde {p.desde}{p.hasta ? ' hasta ' + p.hasta : ''}</small></li>)}
            {d.seguimiento.map((h, i) => <li key={'s' + i}><span className={'estado e-' + h.estado}>{ETIQ[h.estado]}</span> <small>{SEL[h.seleccion_id]} · {h.en.slice(0, 16)}</small>{h.nota && <div>{h.nota}</div>}</li>)}</ul>
          <details><summary>Registrar estado de seguimiento</summary>
            <form className="nuevo" onSubmit={(e) => { e.preventDefault(); hacer(async () => { await registrarEstado(uid, j.id, j.seleccion, est, nota); setNota(''); await alCambiar() }) }}>
              <label>Estado <select value={est} onChange={(e) => setEst(e.target.value)}>{ESTADOS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
              <label>Nota (opcional, máx. 500) <textarea value={nota} maxLength={500} onChange={(e) => setNota(e.target.value)} /></label>
              <button className="primario" type="submit">Registrar</button>
              <p className="muted">El historial no se edita ni se borra: un cambio es un registro nuevo.</p>
            </form></details>
        </section>
      </>}
    </article>
  )
}
