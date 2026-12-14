import { useEffect, useRef, useState } from 'react'
import { SELECCIONES, ETIQUETAS, crearObservacion, borrarObservacion } from './db.js'

const SEL = Object.fromEntries(SELECCIONES)
export const hoy = () => new Date().toLocaleDateString('sv')   // AAAA-MM-DD en hora local
const sinTildes = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
// Un número busca por dorsal exacto; cualquier otro texto, por nombre y apellidos.
export const buscar = (jugadores, q) => /^\d{1,2}$/.test(q.trim()) ? jugadores.filter((j) => j.dorsal === Number(q))
  : q.trim() ? jugadores.filter((j) => sinTildes(`${j.nombre} ${j.apellidos}`).includes(sinTildes(q.trim()))) : []
const recordado = () => { try { const x = JSON.parse(localStorage.getItem('fiogal-partido')); return x?.fecha === hoy() ? x.partido : '' } catch { return '' } }

// Anotar en unos 10 segundos: dorsal o nombre → etiqueta → frase → guardar.
export default function Anotar({ uid, usuario, jugadores, inicial, mensaje }) {
  const [q, setQ] = useState('')
  const [id, setId] = useState(inicial || '')
  const [partido, setPartido] = useState(recordado)
  const [fecha, setFecha] = useState(hoy)
  const [etiqueta, setEtiqueta] = useState('')
  const [texto, setTexto] = useState('')
  const [clip, setClip] = useState('')
  const [aviso, setAviso] = useState('')
  const [ultima, setUltima] = useState(null)
  const campo = useRef(null)
  useEffect(() => { if (inicial) setId(inicial) }, [inicial])

  // Solo jugadores de las selecciones propias; la base de datos vuelve a comprobar el permiso.
  const mios = (jugadores || []).filter((j) => j.seleccion && (!usuario.sel || j.seleccion === usuario.sel))
  const elegido = mios.find((j) => j.id === id)
  const hallados = elegido ? [] : buscar(mios, q).slice(0, 8)
  const nombre = (j) => `${j.dorsal != null ? j.dorsal + ' · ' : ''}${j.nombre} ${j.apellidos}${usuario.sel ? '' : ' (' + SEL[j.seleccion] + ')'}`
  const elegir = (j) => { setId(j.id); setQ(''); setTimeout(() => campo.current?.focus(), 0) }

  const guardar = async (ev) => {
    ev.preventDefault()
    if (!elegido) return setAviso('Elige antes el jugador (dorsal o nombre).')
    if (!etiqueta) return setAviso('Elige una etiqueta.')
    try {
      const nueva = await crearObservacion(uid, { jugador: elegido.id, seleccion: elegido.seleccion, fecha, partido, etiqueta, texto, clip })
      localStorage.setItem('fiogal-partido', JSON.stringify({ fecha: hoy(), partido }))
      setUltima({ id: nueva, quien: nombre(elegido) }); setId(''); setEtiqueta(''); setTexto(''); setClip(''); setAviso('')
    } catch (e) { setAviso(mensaje(e)) }
  }
  const deshacer = async () => { try { await borrarObservacion(uid, ultima.id); setUltima(null) } catch (e) { setAviso(mensaje(e)) } }

  return (
    <>
      <h1>Observación rápida</h1>
      {ultima && <div className="aviso ok" role="status">Guardada: {ultima.quien}. <button type="button" onClick={deshacer}>Deshacer</button></div>}
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      <form className="rapida" onSubmit={guardar}>
        <label>Partido o sesión (se recuerda hoy) <input value={partido} maxLength={80} onChange={(e) => setPartido(e.target.value)} placeholder="p. ej. Amistoso contra Club Demo A" /></label>
        <label>Fecha <input type="date" value={fecha} max={hoy()} required onChange={(e) => setFecha(e.target.value)} /></label>
        {elegido
          ? <div className="opciones"><button type="button" aria-pressed="true" onClick={() => setId('')}>{nombre(elegido)} ✕</button></div>
          : <>
              <label>Dorsal o nombre <input type="search" value={q} autoComplete="off" autoFocus onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (hallados.length === 1) elegir(hallados[0]) } }} /></label>
              {q && <div className="opciones">{hallados.length ? hallados.map((j) => <button type="button" key={j.id} onClick={() => elegir(j)}>{nombre(j)}</button>) : <span className="muted">{jugadores ? 'Ningún jugador tuyo coincide.' : 'Cargando…'}</span>}</div>}
            </>}
        <div className="opciones" role="group" aria-label="Etiqueta">{ETIQUETAS.map(([k, n]) => <button type="button" key={k} aria-pressed={etiqueta === k} onClick={() => setEtiqueta(k)}>{n}</button>)}</div>
        <label>Qué has visto (una frase) <textarea ref={campo} required maxLength={300} value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
        <button className="primario" type="submit">Guardar observación</button>
        <label>Enlace a un clip (opcional, exige consentimiento de imagen) <input type="url" value={clip} maxLength={500} onChange={(e) => setClip(e.target.value)} placeholder="https://" /></label>
      </form>
    </>
  )
}
