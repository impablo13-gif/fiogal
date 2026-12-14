import { useEffect, useState } from 'react'
import { SELECCIONES, listarRivales, crearRival, listarScouting, crearScouting, listarPartidos } from './db.js'

const SEL = Object.fromEntries(SELECCIONES)
// [columna, etiqueta, máximo de caracteres, opciones]. Información del equipo, nunca de personas.
export const CAMPOS_RIVAL = [
  ['fuente_observacion', 'Cómo lo hemos visto', 0, [['video', 'Vídeo'], ['presencial', 'Presencial'], ['estadisticas', 'Estadísticas'], ['otra', 'Otra']]],
  ['sistema', 'Sistema', 0, [['2-2', '2-2'], ['3-1', '3-1'], ['4-0', '4-0'], ['otro', 'Otro']]],
  ['defensa', 'Tipo de defensa', 0, [['individual', 'Individual'], ['zonal', 'Zonal'], ['mixta', 'Mixta'], ['alternativa', 'Alternativa']]],
  ['altura_defensa', 'Altura de la defensa', 0, [['alta', 'Alta'], ['media', 'Media'], ['baja', 'Baja']]],
  ['usa_portero_jugador', 'Usa portero-jugador', 0, [['true', 'Sí'], ['false', 'No']]],
  ['salida_presion', 'Salida de presión', 500], ['ataque_posicional', 'Ataque posicional', 500],
  ['transicion_ofensiva', 'Transición ofensiva', 500], ['transicion_defensiva', 'Transición defensiva', 500],
  ['abp_observadas', 'Balón parado a favor', 600], ['abp_defensivas', 'Balón parado en contra', 600],
  ['portero_jugador_uso', 'Cuándo y cómo usa portero-jugador', 400], ['ritmo_y_gestion', 'Ritmo y faltas', 400],
  ['fortalezas', 'Fortalezas', 500], ['debilidades', 'Debilidades', 500], ['recomendaciones', 'Recomendaciones', 600],
  ['individualidades', 'Individualidades (función o dorsal, sin nombres)', 800],
]
const valor = (s, k, op) => op ? op.find((o) => o[0] === String(s[k]))?.[1] : s[k]
export const Informe = ({ s }) => <dl className="informe">{CAMPOS_RIVAL.filter(([k]) => s[k] != null && s[k] !== '').map(([k, n, , op]) => <div key={k}><dt>{n}</dt><dd>{valor(s, k, op)}</dd></div>)}</dl>

export default function Rivales({ uid, usuario, mensaje, inicial = '' }) {
  const [rivales, setRivales] = useState(null)
  const [id, setId] = useState(inicial)
  const [informes, setInformes] = useState([])
  const [partidos, setPartidos] = useState([])
  const [nombre, setNombre] = useState('')
  const vacio = { seleccion_id: usuario.sel || 'sub14' }
  const [n, setN] = useState(vacio)
  const [aviso, setAviso] = useState('')
  const [hecho, setHecho] = useState('')
  const r = rivales?.find((x) => x.id === id)

  const cargar = async (abrir) => {
    setRivales(await listarRivales(uid)); setPartidos(await listarPartidos(uid))
    setInformes(abrir ? await listarScouting(uid, abrir) : [])
  }
  useEffect(() => { cargar(inicial).catch((e) => { setRivales([]); setAviso(mensaje(e)) }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const hacer = async (fn, ok = '') => {
    try { const res = await fn(); const destino = typeof res === 'string' ? res : id; setId(destino); await cargar(destino); setHecho(ok); setAviso('') } catch (e) { setHecho(''); setAviso(mensaje(e)) }
  }
  const contra = partidos.filter((p) => p.rival_id === id)

  return (
    <section className="limites">
      <h2>Rivales</h2>
      {aviso && <div className="aviso" role="alert">{aviso}</div>}
      {hecho && <div className="aviso ok" role="status">{hecho}</div>}
      <p className="muted">Solo información del equipo. Sin nombres de jugadores rivales; dorsales únicamente en «Individualidades».</p>
      <div className="rapida"><label>Abrir <select value={r ? id : ''} onChange={(e) => hacer(async () => e.target.value)}><option value="">—</option>{(rivales || []).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></label></div>
      <details><summary>Nuevo rival</summary>
        <form className="rapida" onSubmit={(e) => { e.preventDefault(); hacer(async () => { const nuevo = await crearRival(uid, nombre); setNombre(''); return nuevo }) }}>
          <label>Nombre del equipo <input required minLength={2} maxLength={80} value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
          <button type="submit">Añadir</button>
        </form></details>

      {r && <div className="ficha">
        <h3>{r.nombre}</h3>
        {contra.length > 0 && <ul>{contra.map((p) => <li key={p.id}><a href={'#partidos/' + p.id}>{new Date(p.fecha + 'T12:00').toLocaleDateString('es-ES')} · {SEL[p.seleccion_id]} · {p.estado === 'jugado' && p.goles_favor != null ? `${p.goles_favor}–${p.goles_contra}` : p.estado}</a></li>)}</ul>}
        <details><summary>Nuevo informe</summary>
          <form className="rapida" onSubmit={(e) => { e.preventDefault(); hacer(async () => { await crearScouting(uid, { ...n, rival_id: id }); setN(vacio) }, 'Informe guardado.') }}>
            <label>Selección <select value={n.seleccion_id} onChange={(e) => setN({ ...n, seleccion_id: e.target.value })}>{SELECCIONES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
            {CAMPOS_RIVAL.map(([k, t, max, op]) => <label key={k}>{t} {op
              ? <select value={n[k] || ''} onChange={(e) => setN({ ...n, [k]: e.target.value })}><option value="">—</option>{op.map(([v, x]) => <option key={v} value={v}>{x}</option>)}</select>
              : <textarea maxLength={max} value={n[k] || ''} onChange={(e) => setN({ ...n, [k]: e.target.value })} />}</label>)}
            <button className="primario" type="submit">Guardar informe</button>
          </form></details>
        <h3>Informes ({informes.length})</h3>
        {informes.map((s, i) => <details key={s.id} open={!i}><summary>{s.fecha} · {SEL[s.seleccion_id]}</summary><Informe s={s} /></details>)}
        {!informes.length && <p className="muted">Todavía no hay informes visibles.</p>}
      </div>}
    </section>
  )
}
