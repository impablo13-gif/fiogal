import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CourtBackground } from '../pizarras/board2d/render.jsx'
import { BACKGROUNDS } from '../pizarras/board2d/boardModel.js'
import { BLOQUES, ZONAS, video } from './plan.js'
import ModoPista from './ModoPista.jsx'
import { SELECCIONES, guardarPlan, guardarReporte, listarBiblioteca, guardarEnBiblioteca, borrarDeBiblioteca } from './db.js'

const SEL = Object.fromEntries(SELECCIONES)
const COLOR = Object.fromEntries(BLOQUES.map(([k, , c]) => [k, c]))
const NOMBRE = Object.fromEntries(BLOQUES.map(([k, n]) => [k, n]))
const ESTADO = ['presente', 'avisado', 'ausente']
const CARAS = ['😞', '😕', '😐', '🙂', '🤩']
const TEXTOS = [['bien', 'Qué salió bien'], ['mejorar', 'Qué hay que mejorar'], ['retomar', 'Qué retomar en la próxima'], ['jugadores', 'Jugadores a destacar o seguir']]
const MATERIAL = ['Balones de fútbol sala (inflados)', 'Bomba y aguja', 'Petos (2-3 colores)', 'Conos y setas', 'Porterías ancladas y redes revisadas', 'Pizarra y rotulador', 'Cronómetro y silbato', 'Botiquín y hielo', 'Agua', 'Balones y petos contados al acabar']
const ANTES = ['Pabellón y horario confirmados', 'Llaves y vestuarios', 'Familias o clubes avisados de hora y lugar', 'Quién no puede salir en fotos o vídeo (consentimiento)', 'Cómo vuelve cada jugador']
const alternar = (lista = [], x) => lista.includes(x) ? lista.filter((v) => v !== x) : [...lista, x]

// Mapa de la pista: con onChange se tocan las zonas; sin él es solo dibujo (hoja impresa).
export function Pista({ zonas = [], onChange, titulo }) {
  const view = BACKGROUNDS.pista.view
  return (
    <svg className="pista" viewBox={view.join(' ')} role={onChange ? 'group' : 'img'} aria-label={titulo + (zonas.length ? ': zonas ' + zonas.join(', ') : ': sin zonas')}>
      <CourtBackground bg="pista" view={view} />
      {ZONAS.map((z) => { const si = zonas.includes(z.n); const tocar = onChange && (() => onChange(alternar(zonas, z.n)))
        return (
          <g key={z.n} {...(tocar ? { role: 'button', tabIndex: 0, 'aria-pressed': si, 'aria-label': 'Zona ' + z.n, onClick: tocar, onKeyDown: (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), tocar()) } : {})}>
            <rect x={z.x} y={z.y} width={z.w} height={z.h} fill="#ffd400" fillOpacity={si ? 0.6 : 0} stroke="#fff" strokeOpacity={0.35} strokeWidth={0.1} strokeDasharray="0.4 0.3" />
            <text x={z.x + z.w / 2} y={z.y + z.h / 2} fontSize={1.6} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill={si ? '#111' : '#fff'}>{z.n}</text>
          </g>) })}
    </svg>
  )
}

// El reproductor externo solo se carga al pedirlo: hasta entonces no se llama a ningún sitio.
function Video({ url }) {
  const [ver, setVer] = useState(false)
  const v = video(url)
  if (!v) return url ? <p className="bloquea">El enlace debe empezar por https://</p> : null
  if (v.tipo === 'archivo') return <video src={v.src} controls preload="none" playsInline />
  if (v.tipo === 'enlace') return <a href={v.url} target="_blank" rel="noreferrer">Abrir vídeo</a>
  return ver ? <iframe src={v.src} title="Vídeo de la acción" allow="fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" />
    : <button type="button" onClick={() => setVer(true)}>▶ Ver vídeo</button>
}

// Estado que se guarda al salir de un campo (o al tocar un botón). La última versión va en una referencia.
export function useGuardado(inicial, guardar, mensaje) {
  const [v, setV] = useState(inicial)
  const [aviso, setAviso] = useState('')
  const ref = useRef(inicial), guardado = useRef(JSON.stringify(inicial))
  const poner = (n) => { ref.current = n; setV(n) }
  const salvar = async () => {
    const txt = JSON.stringify(ref.current)
    if (txt === guardado.current) return
    try { await guardar(ref.current); guardado.current = txt; setAviso('') } catch (e) { setAviso(mensaje(e)) }
  }
  return [v, poner, salvar, (n) => { poner(n); salvar() }, aviso]
}

function Biblioteca({ uid, seleccion, version, usar, mensaje }) {
  const [lista, setLista] = useState(null)
  const [aviso, setAviso] = useState('')
  const [q, setQ] = useState('')
  const cargar = () => listarBiblioteca(uid, seleccion).then(setLista).catch((e) => setAviso(mensaje(e)))
  useEffect(() => { if (lista) cargar() }, [version]) // eslint-disable-line react-hooks/exhaustive-deps
  const halladas = (lista || []).filter((b) => b.nombre.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <details onToggle={(e) => e.target.open && cargar()}>
      <summary>Biblioteca de tareas</summary>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      <div className="rapida"><input type="search" aria-label="Buscar en la biblioteca" placeholder="Buscar tarea" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {lista && !halladas.length && <p className="muted">{lista.length ? 'Ninguna coincide.' : 'Vacía. Guarda una tarea para tenerla aquí.'}</p>}
      <ul>{halladas.map((b) => <li key={b.id}><div className="fila"><span><b>{b.nombre}</b> <small className="muted">{NOMBRE[b.plan?.bloque] || ''} · {b.duracion_min || '—'} min</small></span>
        <span className="opciones derecha"><button type="button" onClick={() => usar(b)}>Usar</button>
          {b.mia && <button type="button" onClick={() => window.confirm('¿Borrar esta tarea de la biblioteca?') && borrarDeBiblioteca(uid, b.id).then(cargar).catch((e) => setAviso(mensaje(e)))}>Borrar</button>}</span></div></li>)}</ul>
    </details>
  )
}

function Tareas({ uid, seleccion, mensaje, tareas, poner, salvar, ya, aviso, duracion }) {
  const [hecho, setHecho] = useState('')
  const [version, setVersion] = useState(0)
  const guardar = (t) => guardarEnBiblioteca(uid, seleccion, t).then(() => { setHecho(`«${t.titulo.trim()}» guardada en la biblioteca.`); setVersion((v) => v + 1) }).catch((e) => setHecho(mensaje(e)))
  const usar = (b) => ya([...tareas, { id: crypto.randomUUID(), titulo: b.nombre, bloque: b.plan?.bloque || 'principal', min: b.duracion_min || 15, desc: b.desarrollo || '', video: b.video_url || '', zonas: b.plan?.zonas || [] }])
  const set = (i, k, x, ahora) => (ahora ? ya : poner)(tareas.map((t, n) => n === i ? { ...t, [k]: x } : t))
  const mover = (i, d) => { const l = [...tareas]; [l[i], l[i + d]] = [l[i + d], l[i]]; ya(l) }
  const total = tareas.reduce((s, t) => s + (Number(t.min) || 0), 0)
  return (
    <div onBlur={salvar}>
      <h3>Tareas ({total} de {duracion} min)</h3>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      {total > 0 && <div className="tiempo" aria-hidden="true">{tareas.map((t, i) => <span key={t.id} style={{ flex: Number(t.min) || 0, background: COLOR[t.bloque] }}>{i + 1}</span>)}{total < duracion && <span style={{ flex: duracion - total }} />}</div>}
      {tareas.map((t, i) => (
        <article key={t.id} className="tarea" style={{ borderLeftColor: COLOR[t.bloque] }}>
          <div className="rapida">
            <label>Tarea {i + 1} <input value={t.titulo} maxLength={80} placeholder="p. ej. Rondo 4×1" onChange={(e) => set(i, 'titulo', e.target.value)} /></label>
            <div className="dos"><label>Bloque <select value={t.bloque} onChange={(e) => set(i, 'bloque', e.target.value, true)}>{BLOQUES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
              <label>Minutos <input type="number" min={1} max={180} value={t.min} onChange={(e) => set(i, 'min', e.target.value)} /></label></div>
            <Pista titulo={'Tarea ' + (i + 1)} zonas={t.zonas} onChange={(z) => set(i, 'zonas', z, true)} />
            <label>Cómo se hace <textarea value={t.desc} maxLength={500} onChange={(e) => set(i, 'desc', e.target.value)} /></label>
            <label>Vídeo de la acción (enlace https) <input type="url" value={t.video} maxLength={300} placeholder="https://" onChange={(e) => set(i, 'video', e.target.value)} /></label>
            <Video key={t.video} url={t.video} />
            <div className="opciones"><button type="button" disabled={!i} onClick={() => mover(i, -1)}>↑ Subir</button><button type="button" disabled={i === tareas.length - 1} onClick={() => mover(i, 1)}>↓ Bajar</button>
              <button type="button" onClick={() => window.confirm('¿Quitar esta tarea?') && ya(tareas.filter((_, n) => n !== i))}>Quitar</button>
              <button type="button" disabled={!t.titulo.trim()} onClick={() => guardar(t)}>★ Guardar en biblioteca</button></div>
          </div>
        </article>))}
      <button type="button" onClick={() => ya([...tareas, { id: crypto.randomUUID(), titulo: '', bloque: tareas.length ? 'principal' : 'calentamiento', min: 15, desc: '', video: '', zonas: [] }])}>+ Añadir tarea</button>
      {hecho && <div className="aviso" role="status">{hecho}</div>}
      <Biblioteca uid={uid} seleccion={seleccion} version={version} usar={usar} mensaje={mensaje} />
    </div>
  )
}

function Reporte({ r, tareas, poner, salvar, ya, aviso }) {
  return (
    <div onBlur={salvar}>
      <h3>Reporte post-entreno</h3>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      <div className="rapida">
        <div role="group" aria-label="Valoración de la sesión" className="opciones caras">{CARAS.map((c, i) => <button type="button" key={c} aria-label={`Valoración ${i + 1} de 5`} aria-pressed={r.nota === i + 1} onClick={() => ya({ ...r, nota: i + 1 })}>{c}</button>)}</div>
        <label>Intensidad percibida: <b>{r.intensidad || '—'}</b> / 10 <input type="range" min={1} max={10} value={r.intensidad || 5} onChange={(e) => poner({ ...r, intensidad: Number(e.target.value) })} onPointerUp={salvar} /></label>
        {tareas.length > 0 && <div className="opciones" role="group" aria-label="Tareas realizadas">{tareas.map((t, i) => <button type="button" key={t.id} aria-pressed={(r.hechas || []).includes(t.id)} onClick={() => ya({ ...r, hechas: alternar(r.hechas, t.id) })}>{(r.hechas || []).includes(t.id) ? '✓ ' : ''}{i + 1}. {t.titulo || 'Sin nombre'}</button>)}</div>}
        <span className="muted">Zonas a retomar</span>
        <Pista titulo="Zonas a retomar" zonas={r.zonas} onChange={(z) => ya({ ...r, zonas: z })} />
        {TEXTOS.map(([k, n]) => <label key={k}>{n} <textarea value={r[k] || ''} maxLength={600} onChange={(e) => poner({ ...r, [k]: e.target.value })} /></label>)}
      </div>
    </div>
  )
}

const Casillas = ({ lista }) => <ul className="casillas">{lista.map((x) => <li key={x}>☐ {x}</li>)}</ul>
const Lineas = ({ n }) => Array.from({ length: n }, (_, i) => <p key={i} className="raya" />)

// Hoja completa. Va colgada de <body> para que al imprimir no salga nada más.
function Hoja({ s, plantilla, marcado, motivo, contenidos, tareas, r }) {
  const raya = '______________________'
  return createPortal(
    <div className="imprimible hoja">
      <h2>FíoGal · Hoja de sesión · {SEL[s.seleccion_id]}</h2>
      <p><b>{s.titulo}</b> · {new Date(s.inicio).toLocaleString('es-ES', { dateStyle: 'full', timeStyle: 'short' })} · {s.duracion_min} min{s.objetivo_principal ? ' · Objetivo: ' + s.objetivo_principal : ''}</p>
      <p>Lugar: {s.lugar || raya} · Citación: ________ · Vestuario: ______</p>
      <p>Seleccionador: {raya} · Ayudante: {raya} · Prep. físico: {raya}</p>
      <h3>Emergencias</h3>
      <p>112 · Desfibrilador (DEA) en: {raya} · Centro de salud: {raya}<br />Responsable del pabellón y teléfono: {raya} · Teléfonos de familias: los lleva {raya}</p>
      <h3>Antes de salir</h3><Casillas lista={ANTES} />
      <h3>Material</h3><Casillas lista={MATERIAL} />
      <h3>Jugadores ({plantilla.length})</h3>
      <table><thead><tr><th>Dorsal</th><th>Jugador</th><th>Club</th><th>Vino</th><th>Avisó</th><th>Faltó</th><th>Motivo</th></tr></thead>
        <tbody>{plantilla.map((j) => <tr key={j.id}><td>{j.dorsal ?? ''}</td><td>{j.apellidos}, {j.nombre}</td><td>{j.club_actual}</td>
          {ESTADO.map((k) => <td key={k}>{marcado.get(j.id) === k ? '☒' : '☐'}</td>)}<td>{motivo.get(j.id)}</td></tr>)}</tbody></table>

      <h3 className="pagina-nueva">Tareas</h3>
      {tareas.length ? tareas.map((t, i) => { const v = video(t.video); return (
        <div key={t.id} className="tarea" style={{ borderLeftColor: COLOR[t.bloque] }}>
          <Pista titulo={'Tarea ' + (i + 1)} zonas={t.zonas} />
          <div><p><b>{i + 1}. {t.titulo || 'Sin nombre'}</b> · {NOMBRE[t.bloque]} · {t.min} min</p>
            <p>{t.desc}</p>{v && <p>Vídeo: <a href={v.url}>{v.url}</a></p>}<Lineas n={2} /></div>
        </div>) }) : <Lineas n={8} />}

      <h3>Contenidos</h3>
      {contenidos.length ? <Casillas lista={contenidos} /> : <Lineas n={4} />}

      <h3 className="pagina-nueva">Reporte post-entreno</h3>
      <p>Valoración: {CARAS.map((c, i) => <span key={c} className={r.nota === i + 1 ? 'elegida' : ''}>{c} </span>)} · Intensidad: {r.intensidad || '____'} / 10</p>
      {tareas.length > 0 && <p>Realizadas: {tareas.map((t, i) => `${(r.hechas || []).includes(t.id) ? '☒' : '☐'} ${i + 1}`).join('   ')}</p>}
      <p>Zonas a retomar:</p><Pista titulo="Zonas a retomar" zonas={r.zonas} />
      {TEXTOS.map(([k, n]) => <div key={k}><p><b>{n}</b></p>{r[k] ? <p>{r[k]}</p> : <Lineas n={3} />}</div>)}
      <p>Contiene datos de menores: no difundir y destruir cuando deje de hacer falta.</p>
    </div>, document.body)
}

export default function Plan({ uid, s, plan, reporte, plantilla, marcado, motivo, contenidos, mensaje, alGuardar }) {
  const [tareas, ponerT, salvarT, yaT, avisoT] = useGuardado(plan || [], (v) => guardarPlan(uid, s.id, v).then(() => alGuardar({ plan: v })), mensaje)
  const [r, ponerR, salvarR, yaR, avisoR] = useGuardado(reporte || {}, (v) => guardarReporte(uid, s.id, v).then(() => alGuardar({ reporte: v })), mensaje)
  const [enPista, setEnPista] = useState(false)
  return (
    <>
      <div className="barra"><button type="button" className="principal" disabled={!tareas.length} onClick={() => setEnPista(true)}>▶ Modo pista</button></div>
      {enPista && tareas.length > 0 && <ModoPista uid={uid} s={s} tareas={tareas} mensaje={mensaje} cerrar={() => setEnPista(false)}
        jugadores={plantilla.filter((j) => !['avisado', 'ausente'].includes(marcado.get(j.id)))} />}
      <Tareas uid={uid} seleccion={s.seleccion_id} mensaje={mensaje} tareas={tareas} poner={ponerT} salvar={salvarT} ya={yaT} aviso={avisoT} duracion={s.duracion_min || 90} />
      <Reporte r={r} tareas={tareas} poner={ponerR} salvar={salvarR} ya={yaR} aviso={avisoR} />
      <div className="barra"><button type="button" className="principal" onClick={() => window.print()}>Generar PDF de la sesión</button></div>
      <p className="muted">En el diálogo que se abre elige «Guardar como PDF».</p>
      <Hoja s={s} plantilla={plantilla} marcado={marcado} motivo={motivo} contenidos={contenidos} tareas={tareas} r={r} />
    </>
  )
}
