import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useGuardado } from './Plan.jsx'
import { CAMPOS_RIVAL, Informe } from './Rivales.jsx'
import { SELECCIONES, leerPlan, guardarPlanPartido, cerrarPlan, listarScouting } from './db.js'

const SEL = Object.fromEntries(SELECCIONES)
// Las 18 secciones que admite la base (sql/15), en cuatro bloques.
const BLOQUES = [
  ['Antes', [['contexto', 'Contexto'], ['checklist', 'Lista previa'], ['rival', 'El rival'], ['objetivos', 'Objetivos']]],
  ['Juego', [['ataque', 'En ataque'], ['defensa', 'En defensa'], ['transiciones', 'Transiciones'], ['abp', 'Balón parado'], ['situaciones_especiales', 'Situaciones especiales']]],
  ['Durante', [['quintetos', 'Quintetos (por funciones)'], ['individualidades', 'Individualidades (función o dorsal, sin nombres)'], ['tiempos_y_faltas', 'Tiempos muertos y faltas'], ['banquillo', 'Banquillo'], ['ajustes', 'Ajustes'], ['plan_b', 'Plan B'], ['descanso', 'Guion del descanso']]],
  ['Mensajes y después', [['mensajes', 'Mensajes al vestuario'], ['post', 'Después del partido']]],
]

function Editor({ uid, p, plan, informes, mensaje, recargar }) {
  const editable = !plan || (plan.mio && plan.estado === 'borrador')
  const [v, poner, salvar, , aviso] = useGuardado(plan?.secciones || {}, (s) => guardarPlanPartido(uid, p.id, p.seleccion_id, s), mensaje)
  const [error, setError] = useState('')
  const llenas = BLOQUES.flatMap((b) => b[1]).filter(([k]) => v[k]?.trim()).length
  const cerrar = async () => {
    if (!window.confirm('Un plan cerrado ya no se puede modificar. ¿Cerrarlo?')) return
    try { await salvar(); const actual = await leerPlan(uid, p.id); if (actual) await cerrarPlan(uid, actual.id); await recargar() } catch (e) { setError(mensaje(e)) }
  }
  const informe = informes[0]
  return (
    <div onBlur={editable ? salvar : undefined}>
      {(aviso || error) && <div className="aviso" role="alert">{aviso || error}</div>}
      <p className="muted">{llenas} de 18 secciones con texto. {plan?.estado === 'cerrado' ? 'Plan cerrado.' : editable ? 'Se guarda al salir de cada campo.' : 'Lo lleva otra persona del cuerpo técnico: solo lectura.'}</p>
      {informe && <details><summary>Último informe del rival ({informe.fecha})</summary><Informe s={informe} /></details>}
      {BLOQUES.map(([titulo, secciones]) => <details key={titulo}><summary>{titulo} ({secciones.filter(([k]) => v[k]?.trim()).length}/{secciones.length})</summary>
        <div className="rapida">{secciones.map(([k, n]) => <label key={k}>{n} <textarea maxLength={1500} readOnly={!editable} value={v[k] || ''} onChange={(e) => poner({ ...v, [k]: e.target.value })} /></label>)}</div></details>)}
      <div className="barra">
        <button type="button" className="principal" onClick={() => window.print()}>Generar PDF del plan</button>
        {editable && llenas > 0 && <button type="button" onClick={cerrar}>Cerrar plan</button>}
      </div>
      <p className="muted">En el diálogo que se abre elige «Guardar como PDF».</p>
      {createPortal(
        <div className="imprimible hoja">
          <h2>FíoGal · Plan de partido · {SEL[p.seleccion_id]}</h2>
          <p><b>Rival: {p.rival || '________'}</b> · {new Date(p.fecha + 'T12:00').toLocaleDateString('es-ES', { dateStyle: 'full' })}{p.competicion ? ' · ' + p.competicion : ''}{p.local == null ? '' : p.local ? ' · en casa' : ' · fuera'}{p.lugar ? ' · ' + p.lugar : ''}</p>
          {BLOQUES.map(([titulo, secciones]) => <div key={titulo}>
            <h3>{titulo}</h3>
            {secciones.map(([k, n]) => <div key={k}><p><b>{n}</b></p>{v[k]?.trim() ? <p className="texto">{v[k]}</p> : <><p className="raya" /><p className="raya" /></>}</div>)}
          </div>)}
          {informe && <><h3 className="pagina-nueva">Informe del rival · {informe.fecha}</h3>
            {CAMPOS_RIVAL.filter(([k]) => informe[k] != null && informe[k] !== '').map(([k, n, , op]) => <p key={k} className="texto"><b>{n}:</b> {op ? op.find((o) => o[0] === String(informe[k]))?.[1] : informe[k]}</p>)}</>}
          <p>Uso interno del cuerpo técnico: no dejar a la vista ni difundir.</p>
        </div>, document.body)}
    </div>
  )
}

export default function PlanPartido({ uid, p, mensaje }) {
  const [d, setD] = useState(null)
  const [aviso, setAviso] = useState('')
  const cargar = async () => setD({ plan: await leerPlan(uid, p.id), informes: p.rival_id ? await listarScouting(uid, p.rival_id) : [] })
  useEffect(() => { cargar().catch((e) => setAviso(mensaje(e))) }, [p.id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (aviso) return <div className="aviso" role="alert">{aviso}</div>
  if (!d) return <p className="muted">Cargando…</p>
  return <Editor key={d.plan?.estado || 'nuevo'} uid={uid} p={p} plan={d.plan} informes={d.informes} mensaje={mensaje} recargar={cargar} />
}
