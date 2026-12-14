// Base de datos LOCAL de pruebas: Postgres real (PGlite, en WASM) dentro del navegador, con el MISMO esquema, RLS y funciones que `sql/`.
// Persiste en IndexedDB de este navegador. NO es Supabase: no hay servidor ni login real; la sesión se emula con `como(uid)`, igual que db-tests/harness.js.
// Solo datos sintéticos (inventados). El día que exista Supabase, este archivo se sustituye por el cliente de Supabase y las pantallas no cambian.
import { PGlite } from '@electric-sql/pglite'
import { repetir } from './calendario.js'
import CALENDARIO_EDITAR from '../../../sql/32_calendario_editar.sql?raw'
import MIGRACIONES from '../../../sql/aplicar_todo_en_supabase.sql?raw'
import ENTORNO from '../../../sql/declarar_entorno_sintetico.sql?raw'
import CONTENIDOS from '../../../sql/03_semilla_estructura_contenidos_rfef.sql?raw'

const NOMBRE_BD = 'fiogal-gestion-v19'   // subir el número crea una base nueva con la semilla actual
const DATADIR = 'idb://' + NOMBRE_BD
const TEMPORADA = '2026-27'
// U-N significa «Under N»: jugadores MENORES de N años. Supuesto por defecto: nacidos en (2027 − N) o después, porque la competición de la temporada 2026-27 se juega en 2027 (coincide con UEFA Sub-16 Futsal 2026/27: nacidos desde 2008). El corte oficial de cada competición lo fija el usuario al leer sus bases.
export const ANIO_REF = 2027
export const anioMinimo = (seleccion) => ANIO_REF - Number(String(seleccion || '').match(/\d+/)?.[0])

const SHIM = `
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create role anon nologin; create role authenticated nologin;
grant usage on schema public, auth to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
`

export const USUARIOS = [
  { id: '00000000-0000-0000-0000-0000000000a1', nombre: 'Administración (demo)', rol: 'Administración' },
  { id: '00000000-0000-0000-0000-0000000000c1', nombre: 'Coordinación nacional (demo)', rol: 'Coordinación' },
  { id: '00000000-0000-0000-0000-000000000151', nombre: 'Seleccionador Sub-10 (demo)', rol: 'Seleccionador', sel: 'sub10' },
  { id: '00000000-0000-0000-0000-000000000181', nombre: 'Seleccionador Sub-14 (demo)', rol: 'Seleccionador', sel: 'sub14' },
  { id: '00000000-0000-0000-0000-0000000001a8', nombre: 'Analista Sub-14 (demo)', rol: 'Analista', sel: 'sub14' },
  { id: '00000000-0000-0000-0000-0000000001b9', nombre: 'Usuario desactivado (demo)', rol: 'Desactivado', sel: 'sub14' },
]
export const SELECCIONES = [['sub10', 'Sub-10'], ['sub12', 'Sub-12'], ['sub14', 'Sub-14'], ['sub16', 'Sub-16'], ['sub19', 'Sub-19']]
export const ESTADOS = [
  ['detectado', 'Detectado'], ['observacion', 'En observación'], ['prioritario', 'Prioritario'], ['evaluado', 'Evaluado'],
  ['preseleccionado', 'Preseleccionado'], ['convocado', 'Convocado'], ['desarrollo', 'En desarrollo'], ['historico', 'Histórico'],
]

let promesa = null
let cola = Promise.resolve()

export function abrirBD() {
  if (!promesa) promesa = (async () => {
    const db = new PGlite(DATADIR)
    await db.waitReady
    const hay = (await db.query("select to_regclass('public.seguimiento') as t")).rows[0].t
    if (!hay) { await db.exec(SHIM); await db.exec(MIGRACIONES); await db.exec(ENTORNO); await db.exec(CONTENIDOS); await sembrar(db) }
    // Bases creadas antes de la migración 32: se les aplica encima, sin borrar lo que tengan.
    else if (!(await db.query("select 1 from pg_trigger where tgname = 'evento_movido'")).rows.length) await db.exec(CALENDARIO_EDITAR)
    return db
  })()
  return promesa
}

// Ejecuta fn como un usuario concreto (rol authenticated + auth.uid()), dentro de una transacción.
const conUsuario = (db, uid, fn) => db.transaction(async (tx) => {
  await tx.exec('set local role authenticated')
  await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [uid])
  await tx.query("select set_config('request.jwt.claims', '{\"aal\":\"aal1\"}', true)")
  return fn(tx)
})
// Las operaciones de la aplicación se encolan (una sola conexión). La siembra usa conUsuario directamente: no puede esperar a abrirBD.
export function como(uid, fn) {
  const trabajo = cola.then(async () => conUsuario(await abrirBD(), uid, fn))
  cola = trabajo.catch(() => {})
  return trabajo
}

const NOMBRES = ['Álex', 'Bruno', 'Carlos', 'Diego', 'Eloy', 'Fran', 'Gael', 'Hugo']
const CLUBES = ['Club Demo A', 'Club Demo B', 'Club Demo C', 'Club Demo D', 'Club Demo E']
const TERR = ['Galicia', 'Andalucía', 'Cataluña', 'Madrid', 'Comunidad Valenciana']
const POS = ['Cierre', 'Ala', 'Ala', 'Pívot', 'Portero']

async function sembrar(db) {
  const u = USUARIOS
  await db.exec(`
    insert into auth.users values ${u.map((x) => `('${x.id}')`).join(',')};
    insert into temporada values ('${TEMPORADA}','${TEMPORADA}',true);
    insert into seleccion values ${SELECCIONES.map(([id, n], i) => `('${id}','${n}',${i + 1})`).join(',')};
    insert into perfil (id,nombre,es_admin,ve_global,activo) values
      ('${u[0].id}','${u[0].nombre}',true,false,true),('${u[1].id}','${u[1].nombre}',false,true,true),
      ('${u[2].id}','${u[2].nombre}',false,false,true),('${u[3].id}','${u[3].nombre}',false,false,true),
      ('${u[4].id}','${u[4].nombre}',false,false,true),('${u[5].id}','${u[5].nombre}',false,false,false);
    insert into miembro values
      ('${u[2].id}','sub10','seleccionador','{}'),('${u[3].id}','sub14','seleccionador','{}'),
      ('${u[4].id}','sub14','analista','{}'),('${u[5].id}','sub14','seleccionador','{}');`)
  // 30 jugadores sintéticos repartidos en las seis selecciones (nombres y clubes inventados).
  let n = 0
  const filas = []
  for (const [sel] of SELECCIONES) for (let k = 0; k < 5; k++, n++) {
    const anio = anioMinimo(sel) + (k % 3)   // U-N: nacidos en (año de la competición − N) o después
    const id = `10000000-0000-0000-0000-${String(n + 1).padStart(12, '0')}`
    const pos = POS[n % 5]
    filas.push({ id, sel, pos })
    await db.query(
      'insert into jugador (id,nombre,apellidos,nacimiento,club_actual,localidad,porta,demarcacion_principal) values ($1,$2,$3,$4,$5,$6,$7,$8)',
      [id, NOMBRES[n % 8], 'Demo ' + String(n + 1).padStart(2, '0'), `${anio}-${String((n * 5) % 12 + 1).padStart(2, '0')}-15`, CLUBES[n % 5], TERR[(n * 2) % 5], pos === 'Portero', pos])
    await db.query("insert into pertenencia (jugador_id,seleccion_id,temporada_id,estado,desde) values ($1,$2,$3,'seguimiento','2026-09-01')", [id, sel, TEMPORADA])
  }
  // Estados iniciales registrados como los seleccionadores de la Sub-14 y la Sub-10 (a través de las reglas reales).
  const reg = (uid, f, estado, nota) => conUsuario(db, uid, (tx) => tx.query(
    'insert into seguimiento (jugador_id,seleccion_id,temporada_id,estado,nota) values ($1,$2,$3,$4,$5)', [f.id, f.sel, TEMPORADA, estado, nota]))
  const orden = ESTADOS.map((e) => e[0])
  let i = 0
  for (const f of filas.filter((x) => x.sel === 'sub14')) { await reg(u[3].id, f, orden[(i * 2) % 8], i === 0 ? 'Buen perfil derecho y pase corto (nota de ejemplo)' : null); i++ }
  for (const f of filas.filter((x) => x.sel === 'sub10')) { await reg(u[2].id, f, orden[(i * 3) % 8], null); i++ }
  // Dorsales de ejemplo (4, 5, 6… en cada selección).
  await db.exec(filas.map((f, k) => `insert into dorsal_jugador (jugador_id,seleccion_id,temporada_id,dorsal,registrado_por) values ('${f.id}','${f.sel}','${TEMPORADA}',${4 + (k % 5)},'${u[0].id}');`).join(''))
  // Vídeo de ejemplo: un dominio inventado y el consentimiento de imagen (inventado y verificado) de UN solo jugador Sub-14, para ver los dos casos.
  const conVideo = filas.find((x) => x.sel === 'sub14').id
  await db.exec(`
    insert into dominio_permitido (dominio) values ('ejemplo.invalid');
    insert into documento_legal (tipo,version,titulo,texto,sha256,aprobado_por,aprobado_en,vigente_desde)
      values ('consentimiento_imagen',1,'Consentimiento DE PRUEBA','Texto de prueba, sin validez','x','Prueba',current_date,current_date);
    insert into consentimiento (jugador_id,documento_id,resultado,otorgante,evidencia_ref,fecha,registrado_por,verificado_por,verificado_en)
      select '${conVideo}', id, 'otorgado', 'madre_padre_tutor', 'prueba', current_date, '${u[3].id}', '${u[0].id}', now() from documento_legal;`)
}

export async function reiniciarBD() {
  const db = await abrirBD(); await db.close(); promesa = null
  await new Promise((ok, ko) => { const r = indexedDB.deleteDatabase('/pglite/' + NOMBRE_BD); r.onsuccess = ok; r.onerror = ko; r.onblocked = ok })
}

// ---- Consultas de la aplicación (todas pasan por RLS y por las funciones con registro) ----
export const listarJugadores = (uid) => como(uid, async (tx) => {
  const js = (await tx.query('select id, nombre, apellidos, nacimiento::text as nacimiento, club_actual, localidad, porta, demarcacion_principal from listar_jugadores()')).rows
  const pert = (await tx.query('select p.jugador_id, p.seleccion_id from pertenencia p where p.hasta is null')).rows
  const seg = (await tx.query('select jugador_id, seleccion_id, estado, nota, en from seguimiento_actual where temporada_id = $1', [TEMPORADA])).rows
  const dor = (await tx.query('select jugador_id, seleccion_id, dorsal from dorsal_jugador where temporada_id = $1', [TEMPORADA])).rows
  const sigo = new Set((await tx.query('select jugador_id from seguimiento_personal')).rows.map((r) => r.jugador_id))
  return js.map((j) => {
    const p = pert.find((x) => x.jugador_id === j.id)
    const s = p && seg.find((x) => x.jugador_id === j.id && x.seleccion_id === p.seleccion_id)
    const d = p && dor.find((x) => x.jugador_id === j.id && x.seleccion_id === p.seleccion_id)
    return { ...j, seleccion: p?.seleccion_id || null, dorsal: d ? d.dorsal : null, estado: s?.estado || null, nota: s?.nota || null, sigo: sigo.has(j.id) }
  })
})
export const registrarEstado = (uid, jugador, seleccion, estado, nota) => como(uid, (tx) => tx.query(
  'insert into seguimiento (jugador_id,seleccion_id,temporada_id,estado,nota) values ($1,$2,$3,$4,$5)', [jugador, seleccion, TEMPORADA, estado, nota || null]))
export const alternarSigo = (uid, jugador, sigo) => como(uid, (tx) => sigo
  ? tx.query('delete from seguimiento_personal where jugador_id = $1', [jugador])
  : tx.query('insert into seguimiento_personal (jugador_id) values ($1) on conflict do nothing', [jugador]))

// Copia de seguridad: volcado completo de la base local (todos los datos, de todos los usuarios). En una base real solo debe poder hacerlo quien administra.
export const copiaBD = async () => (await abrirBD()).dumpDataDir('gzip')

// Sustituye la base por una copia. Primero se abre en memoria: un fichero ajeno o de otra versión no toca los datos actuales.
export async function restaurarBD(fichero) {
  const prueba = new PGlite({ loadDataDir: fichero })
  const hay = (await prueba.query("select to_regclass('public.acuerdo') as t")).rows[0].t
  await prueba.close()
  if (!hay) throw new Error('copia no válida')
  await reiniciarBD()
  const db = new PGlite(DATADIR, { loadDataDir: fichero })
  await db.waitReady
  await db.close()
}

// ---- Registro de lecturas (migración 05): solo administración o auditoría, y consultarlo también se registra ----
export const consultarAccesos = (uid) => como(uid, async (tx) => (await tx.query('select id, en, usuario, jugador, ambito from consultar_accesos()')).rows)

// ---- Listas de campeonato (migración 02). Los permisos y la validación están en la base de datos ----
// Un UPDATE/DELETE que RLS no permite no da error: afecta a 0 filas. Aquí se convierte en rechazo visible.
const tocado = (r) => { if (!r.affectedRows) throw new Error('permission denied') }

export const listarListas = (uid) => como(uid, async (tx) => (await tx.query(
  'select l.id, l.seleccion_id, l.tipo, l.fecha_limite::text as fecha_limite, (select count(*)::int from lista_jugador j where j.lista_id = l.id) as total from lista_campeonato l where l.temporada_id = $1 order by l.seleccion_id, l.fecha_limite, l.tipo', [TEMPORADA])).rows)
// shortcut: toma la normativa vigente verificada más reciente de cualquier ámbito; con varios ámbitos habrá que elegirla en pantalla.
export const crearLista = (uid, seleccion, tipo, fecha) => como(uid, async (tx) => (await tx.query(
  "insert into lista_campeonato (seleccion_id,temporada_id,tipo,fecha_limite,normativa_id) values ($1,$2,$3,$4,(select id from normativa_temporada where temporada_id=$2 and estado='vigente' order by verificado_en desc nulls last limit 1)) returning id",
  [seleccion, TEMPORADA, tipo, fecha || null])).rows[0].id)
export const borrarLista = (uid, lista) => como(uid, async (tx) => tocado(await tx.query('delete from lista_campeonato where id = $1', [lista])))
export const detalleLista = (uid, lista) => como(uid, async (tx) => ({
  jugadores: (await tx.query('select jugador_id, club, documento_original_verificado from lista_jugador where lista_id = $1', [lista])).rows,
  reglas: (await tx.query('select regla, estado, detalle from validar_lista($1)', [lista])).rows,
  norma: (await tx.query('select n.documento from lista_campeonato l join normativa_temporada n on n.id = l.normativa_id where l.id = $1', [lista])).rows[0]?.documento || null,
}))
export const ponerEnLista = (uid, lista, jugador, club) => como(uid, (tx) => tx.query(
  'insert into lista_jugador (lista_id,jugador_id,club) values ($1,$2,$3)', [lista, jugador, club || 'Sin club']).then(() => {}))
export const quitarDeLista = (uid, lista, jugador) => como(uid, async (tx) => tocado(await tx.query('delete from lista_jugador where lista_id = $1 and jugador_id = $2', [lista, jugador])))
export const marcarDocumento = (uid, lista, jugador, visto) => como(uid, async (tx) => tocado(await tx.query('update lista_jugador set documento_original_verificado = $3 where lista_id = $1 and jugador_id = $2', [lista, jugador, visto])))

// ---- Límites de edad por competición (migración 19) ----
// Referencia por selección: el último límite registrado o, si no hay, el supuesto «año en que termina la temporada − N».
export const cargarLimites = (uid) => como(uid, async (tx) => {
  const mapa = {}
  for (const [id] of SELECCIONES) {
    const r = (await tx.query('select anio, origen, competicion, fuente from anio_limite_edad($1, $2)', [id, TEMPORADA])).rows[0]
    if (r) mapa[id] = r
  }
  const filas = (await tx.query('select seleccion_id, competicion, anio_nacimiento_min as anio, origen, fuente, en::text as en from limite_edad_actual where temporada_id = $1 order by seleccion_id, competicion', [TEMPORADA])).rows
  return { mapa, filas }
})
export const fijarLimite = (uid, seleccion, competicion, anio, origen, fuente) => como(uid, (tx) => tx.query(
  'insert into limite_edad (seleccion_id,temporada_id,competicion,anio_nacimiento_min,origen,fuente) values ($1,$2,$3,$4,$5,$6)',
  [seleccion, TEMPORADA, competicion, anio, origen, fuente || null]))

// ---- Observación rápida y ficha (migración 22) ----
export const ETIQUETAS = [['tecnica', 'Técnica'], ['tactica', 'Táctica'], ['decision', 'Decisión'], ['actitud', 'Actitud'], ['equipo', 'Juego en equipo'], ['otro', 'Otro']]
// El id se genera aquí: permite deshacer sin leer y, con Supabase, reenviar sin duplicar.
export const crearObservacion = (uid, o) => { const id = crypto.randomUUID(); return como(uid, (tx) => tx.query(
  'insert into observacion (id,jugador_id,seleccion_id,temporada_id,fecha,partido,etiqueta,texto,clip_url) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
  [id, o.jugador, o.seleccion, TEMPORADA, o.fecha, o.partido || null, o.etiqueta, o.texto.trim(), o.clip || null])).then(() => id) }
export const borrarObservacion = (uid, id, restaurar = false) => como(uid, (tx) => tx.query('select borrar_observacion($1, $2)', [id, restaurar]).then(() => {}))
export const fichaJugador = (uid, jugador) => como(uid, async (tx) => {
  const q = async (sql) => (await tx.query(sql, [jugador])).rows
  await tx.query('select id from ver_jugador($1)', [jugador])   // deja constancia de que se abrió la ficha
  return {
    pertenencias: await q('select seleccion_id, temporada_id, estado, desde::text as desde, hasta::text as hasta from pertenencia where jugador_id = $1 order by desde desc'),
    seguimiento: await q('select estado, nota, en::text as en, seleccion_id from seguimiento where jugador_id = $1 order by en desc, id desc'),
    observaciones: await q('select id, seleccion_id, fecha::text as fecha, partido, etiqueta, texto, clip_url, autor, mia, borrado_en is not null as borrada from leer_observaciones($1)'),
    evaluaciones: await q('select id, fecha::text as fecha, contexto, evidencia_url from leer_evaluaciones($1)'),
    partidos: await q('select partido_id, fecha::text as fecha, rival, minutos, goles, asistencias, faltas from leer_estadisticas_jugador($1)'),
    asistencia: await q('select s.id, e.titulo, e.inicio::date::text as fecha, a.estado, a.motivo from asistencia a join sesion s on s.id = a.sesion_id join evento e on e.id = s.evento_id where a.jugador_id = $1 and s.borrado_en is null order by e.inicio desc'),
    listas: await q('select l.id, l.seleccion_id, l.tipo, l.fecha_limite::text as fecha_limite from lista_jugador j join lista_campeonato l on l.id = j.lista_id where j.jugador_id = $1 order by l.fecha_limite desc'),
    convocatorias: await q('select c.id, c.seleccion_id, d.estado, e.titulo, e.inicio::date::text as fecha from convocado d join convocatoria c on c.id = d.convocatoria_id left join evento e on e.id = c.evento_id where d.jugador_id = $1 order by e.inicio desc nulls last'),
  }
})

// ---- Convocatoria completa (migración 23). Publicar, congelar y comprobar lo decide la base de datos ----
export const listarConvocatorias = (uid) => como(uid, async (tx) => (await tx.query(
  `select c.id, c.seleccion_id, c.version, c.publicada_en is not null as publicada, c.borrado_en is not null as borrada, c.responder_antes::text as responder_antes,
          e.titulo, e.inicio, e.lugar, (select count(*)::int from convocado d where d.convocatoria_id = c.id) as total
     from convocatoria c join evento e on e.id = c.evento_id order by e.inicio desc`)).rows)
export const crearConvocatoria = (uid, o) => como(uid, async (tx) => {
  const evento = crypto.randomUUID(), id = crypto.randomUUID()
  await tx.query('insert into evento (id,seleccion_id,tipo,titulo,inicio,lugar) values ($1,$2,$3,$4,$5,$6)', [evento, o.seleccion, o.tipo, o.titulo.trim(), new Date(o.inicio).toISOString(), o.lugar || null])
  await tx.query('insert into convocatoria (id,evento_id,seleccion_id,responder_antes) values ($1,$2,$3,$4)', [id, evento, o.seleccion, o.antes || null])
  return id
})
export const detalleConvocatoria = (uid, id) => como(uid, async (tx) => ({
  convocados: (await tx.query('select jugador_id, estado from convocado where convocatoria_id = $1', [id])).rows,
  problemas: (await tx.query('select jugador_id, nivel, motivo from incumplimientos($1)', [id])).rows,
}))
export const convocar = (uid, id, jugador) => como(uid, (tx) => tx.query('insert into convocado (convocatoria_id,jugador_id) values ($1,$2)', [id, jugador]).then(() => {}))
export const desconvocar = (uid, id, jugador) => como(uid, async (tx) => tocado(await tx.query('delete from convocado where convocatoria_id = $1 and jugador_id = $2', [id, jugador])))
export const responder = (uid, id, jugador, estado) => como(uid, async (tx) => tocado(await tx.query('update convocado set estado = $3 where convocatoria_id = $1 and jugador_id = $2', [id, jugador, estado])))
export const publicar = (uid, id) => como(uid, (tx) => tx.query('select publicar_convocatoria($1)', [id]).then(() => {}))
export const reabrir = (uid, id) => como(uid, (tx) => tx.query('select reabrir_convocatoria($1)', [id]).then(() => {}))
export const papeleraConvocatoria = (uid, id, borrar) => como(uid, async (tx) => tocado(await tx.query('update convocatoria set borrado_en = case when $2 then now() end where id = $1', [id, borrar])))

// ---- Sesiones y asistencia (migraciones 01 y 24) ----
export const listarContenidos = (uid) => como(uid, async (tx) => (await tx.query(
  "select id, codigo, titulo, nivel from contenido_metodologico where codigo <> 'RFEF' order by codigo")).rows)
export const listarSesiones = (uid) => como(uid, async (tx) => (await tx.query(
  `select s.id, s.seleccion_id, s.objetivo_principal, s.duracion_min, s.borrado_en is not null as borrada, e.titulo, e.inicio, e.lugar,
          (select count(*)::int from asistencia a where a.sesion_id = s.id and a.estado = 'presente') as presentes
     from sesion s join evento e on e.id = s.evento_id order by e.inicio desc`)).rows)
export const crearSesion = (uid, o) => como(uid, async (tx) => {
  const evento = crypto.randomUUID(), id = crypto.randomUUID(), ini = new Date(o.inicio), min = Number(o.duracion) || 90
  await tx.query("insert into evento (id,seleccion_id,tipo,titulo,inicio,fin,lugar) values ($1,$2,'entrenamiento',$3,$4,$5,$6)",
    [evento, o.seleccion, o.titulo.trim(), ini.toISOString(), new Date(ini.getTime() + min * 60000).toISOString(), o.lugar || null])
  await tx.query('insert into sesion (id,evento_id,seleccion_id,objetivo_principal,duracion_min) values ($1,$2,$3,$4,$5)', [id, evento, o.seleccion, o.objetivo || null, min])
  return id
})
export const detalleSesion = (uid, id) => como(uid, async (tx) => ({
  id,
  ...(await tx.query('select plan, registro_posterior as reporte from sesion where id = $1', [id])).rows[0],
  asistencia: (await tx.query('select jugador_id, estado, motivo from asistencia where sesion_id = $1', [id])).rows,
  contenidos: (await tx.query('select contenido_id from sesion_contenido where sesion_id = $1', [id])).rows.map((r) => r.contenido_id),
}))
export const marcarAsistencia = (uid, sesion, jugadores, estado) => como(uid, async (tx) => {
  for (const j of jugadores) await tx.query(estado
    ? "insert into asistencia (sesion_id,jugador_id,estado) values ($1,$2,$3) on conflict (sesion_id,jugador_id) do update set estado = $3, motivo = case when $3 = 'presente' then null else asistencia.motivo end"
    : 'delete from asistencia where sesion_id = $1 and jugador_id = $2', estado ? [sesion, j, estado] : [sesion, j])
})
export const ponerMotivo = (uid, sesion, jugador, motivo) => como(uid, async (tx) => tocado(await tx.query('update asistencia set motivo = $3 where sesion_id = $1 and jugador_id = $2', [sesion, jugador, motivo || null])))
export const guardarPlan = (uid, sesion, plan) => como(uid, async (tx) => tocado(await tx.query('update sesion set plan = $2 where id = $1', [sesion, JSON.stringify(plan)])))
export const guardarReporte = (uid, sesion, reporte) => como(uid, async (tx) => tocado(await tx.query('update sesion set registro_posterior = $2 where id = $1', [sesion, JSON.stringify(reporte)])))
// ---- Biblioteca de tareas (migraciones 02 y 30) y duplicado de sesiones ----
export const listarBiblioteca = (uid, seleccion) => como(uid, async (tx) => (await tx.query(
  'select id, nombre, duracion_min, desarrollo, video_url, plan, autor_id = auth.uid() as mia from tarea where seleccion_id = $1 order by nombre', [seleccion])).rows)
export const guardarEnBiblioteca = (uid, seleccion, t) => como(uid, (tx) => tx.query(
  "insert into tarea (nombre,objetivo,desarrollo,video_url,duracion_min,seleccion_id,visibilidad,plan) values ($1,$1,$2,$3,$4,$5,'seleccion',$6)",
  [t.titulo.trim(), t.desc || null, t.video || null, Number(t.min) || null, seleccion, JSON.stringify({ bloque: t.bloque, zonas: t.zonas || [] })]).then(() => {}))
export const borrarDeBiblioteca = (uid, id) => como(uid, async (tx) => tocado(await tx.query('delete from tarea where id = $1', [id])))
// Copia título, lugar, objetivo, tareas y contenidos. La asistencia y el reporte son de cada día y no se copian.
export const duplicarSesion = (uid, origen, inicio) => como(uid, async (tx) => {
  const evento = crypto.randomUUID(), id = crypto.randomUUID(), ini = new Date(inicio)
  const o = (await tx.query('select s.seleccion_id, s.objetivo_principal, s.duracion_min, s.plan, e.titulo, e.lugar from sesion s join evento e on e.id = s.evento_id where s.id = $1', [origen])).rows[0]
  await tx.query("insert into evento (id,seleccion_id,tipo,titulo,inicio,fin,lugar) values ($1,$2,'entrenamiento',$3,$4,$5,$6)",
    [evento, o.seleccion_id, o.titulo, ini.toISOString(), new Date(ini.getTime() + (o.duracion_min || 90) * 60000).toISOString(), o.lugar])
  await tx.query('insert into sesion (id,evento_id,seleccion_id,objetivo_principal,duracion_min,plan) values ($1,$2,$3,$4,$5,$6)', [id, evento, o.seleccion_id, o.objetivo_principal, o.duracion_min, JSON.stringify(o.plan || [])])
  await tx.query('insert into sesion_contenido (sesion_id,contenido_id) select $1, contenido_id from sesion_contenido where sesion_id = $2', [id, origen])
  return id
})
export const alternarContenido = (uid, sesion, contenido, puesto) => como(uid, async (tx) => {
  if (puesto) tocado(await tx.query('delete from sesion_contenido where sesion_id = $1 and contenido_id = $2', [sesion, contenido]))
  else await tx.query('insert into sesion_contenido (sesion_id,contenido_id) values ($1,$2)', [sesion, contenido])
})
export const papeleraSesion = (uid, id, borrar) => como(uid, async (tx) => tocado(await tx.query('update sesion set borrado_en = case when $2 then now() end where id = $1', [id, borrar])))
export const contenidosTrabajados = (uid) => como(uid, async (tx) => (await tx.query(
  `select s.seleccion_id, c.titulo, count(*)::int as veces, max(e.inicio)::date::text as ultima from sesion_contenido sc
     join sesion s on s.id = sc.sesion_id join evento e on e.id = s.evento_id join contenido_metodologico c on c.id = sc.contenido_id
    where s.borrado_en is null and e.inicio <= now() group by s.seleccion_id, c.titulo order by s.seleccion_id, veces desc, c.titulo`)).rows)

// ---- Calendario único (migración 25) ----
export const listarEventos = (uid) => como(uid, async (tx) => ({
  eventos: (await tx.query(`select e.id, e.seleccion_id, e.tipo, e.titulo, e.inicio, e.fin, e.lugar, e.borrado_en is not null as borrado,
      (select s.id from sesion s where s.evento_id = e.id limit 1) as sesion_id,
      (select p.id from partido p where p.evento_id = e.id limit 1) as partido_id,
      (select c.id from convocatoria c where c.evento_id = e.id limit 1) as convocatoria_id
    from evento e order by e.inicio`)).rows,
  avisos: (await tx.query('select evento_id, motivo from coincidencias()')).rows,
}))
// Con `hasta`, crea un evento suelto por semana: cada uno se cambia o se quita por separado.
export const crearEvento = (uid, o) => como(uid, async (tx) => {
  const dura = o.fin ? new Date(o.fin) - new Date(o.inicio) : null
  for (const ini of repetir(o.inicio, o.hasta)) await tx.query('insert into evento (seleccion_id,tipo,titulo,inicio,fin,lugar) values ($1,$2,$3,$4,$5,$6)',
    [o.seleccion || null, o.tipo, o.titulo.trim(), ini.toISOString(), dura === null ? null : new Date(ini.getTime() + dura).toISOString(), o.lugar || null])
})
export const moverEvento = (uid, id, o) => como(uid, async (tx) => tocado(await tx.query('update evento set inicio = $2, fin = $3, lugar = $4 where id = $1',
  [id, new Date(o.inicio).toISOString(), o.fin ? new Date(o.fin).toISOString() : null, o.lugar || null])))
// Un entrenamiento o un partido apuntado solo en el calendario: se le crea la sesión o la ficha, sin duplicar el evento.
export const sesionDeEvento = (uid, evento) => como(uid, async (tx) => (await tx.query(
  `insert into sesion (evento_id,seleccion_id,duracion_min) select id, seleccion_id, coalesce(round(extract(epoch from fin - inicio) / 60), 90)::int from evento where id = $1 returning id`, [evento])).rows[0].id)
export const fichaDeEvento = (uid, e, rival) => como(uid, async (tx) => (await tx.query(
  'insert into partido (evento_id,seleccion_id,temporada_id,rival_id,fecha) values ($1,$2,$3,$4,$5) returning id',
  [e.id, e.seleccion_id, TEMPORADA, await idRival(tx, rival), new Date(e.inicio).toLocaleDateString('sv')])).rows[0].id)
export const papeleraEvento = (uid, id, borrar) => como(uid, async (tx) => tocado(await tx.query('update evento set borrado_en = case when $2 then now() end where id = $1', [id, borrar])))

// ---- Pendientes y panel de coordinación (migración 26) ----
export const listarPendientes = (uid) => como(uid, async (tx) => (await tx.query('select tipo, seleccion_id, jugador_id, texto, fecha::text as fecha from pendientes() order by fecha nulls first')).rows)
export const panelCategorias = (uid) => como(uid, async (tx) => (await tx.query('select * from panel_categorias()')).rows)

// ---- Importación (migración 27) ----
export const duplicados = (uid, seleccion, filas) => como(uid, async (tx) => (await tx.query('select fila, detalle from posibles_duplicados($1, $2)', [seleccion, JSON.stringify(filas)])).rows)
export const importarJugadores = (uid, seleccion, filas) => como(uid, async (tx) => (await tx.query('select importar_jugadores($1, $2) as n', [seleccion, JSON.stringify(filas)])).rows[0].n)

// ---- Notas de audio y recordatorios (migración 28) ----
export const frasesSensibles = (uid, lista) => como(uid, async (tx) => new Set((await tx.query('select (i - 1)::int as i from unnest($1::text[]) with ordinality as u(f, i) where texto_sensible(f)', [lista])).rows.map((r) => r.i)))
export const listarRecordatorios = (uid) => como(uid, async (tx) => (await tx.query('select id, texto, fecha::text as fecha, hecho_en is not null as hecho, borrado_en is not null as borrado from recordatorio order by fecha nulls last, creado_en')).rows)
export const crearRecordatorio = (uid, texto, fecha) => como(uid, (tx) => tx.query('insert into recordatorio (texto,fecha) values ($1,$2)', [texto.trim(), fecha || null]).then(() => {}))
export const marcarRecordatorio = (uid, id, campo, puesto) => como(uid, async (tx) => tocado(await tx.query(`update recordatorio set ${campo === 'hecho' ? 'hecho_en' : 'borrado_en'} = case when $2 then now() end where id = $1`, [id, puesto])))

// ---- Partidos y estadísticas (migraciones 09 y 31) ----
export const listarPartidos = (uid) => como(uid, async (tx) => (await tx.query(
  `select p.id, p.seleccion_id, p.fecha::text as fecha, p.local, p.competicion, p.estado, p.goles_favor, p.goles_contra, p.resumen, p.rival_id, r.nombre as rival, p.evento_id, e.inicio, e.lugar
     from partido p left join rival r on r.id = p.rival_id left join evento e on e.id = p.evento_id order by p.fecha desc, e.inicio desc nulls last`)).rows)
export const listarRivales = (uid) => como(uid, async (tx) => (await tx.query('select id, nombre from rival order by nombre')).rows)
// Devuelve el rival con ese nombre (sin distinguir mayúsculas) o lo da de alta: los rivales no se duplican.
const idRival = async (tx, nombre) => (await tx.query('select id from rival where lower(nombre) = lower($1)', [nombre.trim()])).rows[0]?.id
  || (await tx.query('insert into rival (nombre) values ($1) returning id', [nombre.trim()])).rows[0].id
export const crearRival = (uid, nombre) => como(uid, (tx) => idRival(tx, nombre))
export const crearPartido = (uid, o) => como(uid, async (tx) => {
  const evento = crypto.randomUUID(), id = crypto.randomUUID(), ini = new Date(o.inicio)
  const rival = await idRival(tx, o.rival)
  await tx.query("insert into evento (id,seleccion_id,tipo,titulo,inicio,lugar) values ($1,$2,'partido',$3,$4,$5)", [evento, o.seleccion, ('Partido contra ' + o.rival.trim()).slice(0, 120), ini.toISOString(), o.lugar || null])
  await tx.query('insert into partido (id,evento_id,seleccion_id,temporada_id,rival_id,competicion,fecha,local) values ($1,$2,$3,$4,$5,$6,$7,$8)',
    [id, evento, o.seleccion, TEMPORADA, rival, o.competicion || null, ini.toLocaleDateString('sv'), o.local === 'casa'])
  return id
})
export const guardarResultado = (uid, id, r) => como(uid, async (tx) => tocado(await tx.query(
  'update partido set estado = $2, goles_favor = $3, goles_contra = $4, resumen = $5 where id = $1',
  [id, r.estado, r.estado === 'jugado' && r.favor !== '' ? Number(r.favor) : null, r.estado === 'jugado' && r.contra !== '' ? Number(r.contra) : null, r.resumen.trim() || null])))
export const estadisticasPartido = (uid, id) => como(uid, async (tx) => (await tx.query('select * from leer_estadisticas_partido($1)', [id])).rows)
// Sustituye lo apuntado del partido: borrar y volver a insertar, en la misma transacción.
export const guardarEstadisticas = (uid, partido, filas) => como(uid, async (tx) => {
  // Sin permiso, un delete bajo RLS no falla (afecta a 0 filas): se comprueba antes para avisar.
  const puede = (await tx.query("select en_seleccion(seleccion_id, 'partidos:editar') as si from partido where id = $1", [partido])).rows[0]?.si
  if (!puede) throw new Error('permission denied')
  await tx.query('delete from partido_jugador where partido_id = $1', [partido])
  for (const f of filas) await tx.query('insert into partido_jugador (partido_id,jugador_id,minutos,goles,asistencias,faltas) values ($1,$2,$3,$4,$5,$6)',
    [partido, f.jugador, f.minutos, f.goles, f.asistencias, f.faltas])
})
export const temporadaSeleccion = (uid, sel) => como(uid, async (tx) => ({
  equipo: (await tx.query('select * from estadisticas_equipo($1)', [sel])).rows[0],
  jugadores: (await tx.query('select * from estadisticas_seleccion($1)', [sel])).rows,
}))

// ---- Plan de partido y scouting (migraciones 11 y 15) ----
export const leerPlan = (uid, partido) => como(uid, async (tx) => (await tx.query(
  'select id, secciones, estado, autor_id = auth.uid() as mio from plan_partido where partido_id = $1', [partido])).rows[0] || null)
export const guardarPlanPartido = (uid, partido, seleccion, secciones) => como(uid, async (tx) => tocado(await tx.query(
  'insert into plan_partido (partido_id,seleccion_id,secciones) values ($1,$2,$3) on conflict (partido_id) do update set secciones = excluded.secciones',
  [partido, seleccion, JSON.stringify(secciones)])))
export const cerrarPlan = (uid, id) => como(uid, (tx) => tx.query('select cerrar_plan_partido($1)', [id]).then(() => {}))
export const listarScouting = (uid, rival) => como(uid, async (tx) => (await tx.query(
  'select s.*, s.fecha::text as fecha from scouting_rival s where s.rival_id = $1 order by s.fecha desc, s.creado_en desc', [rival])).rows)
// Las claves de `o` son columnas fijas del formulario, nunca texto del usuario.
export const crearScouting = (uid, o) => {
  const campos = Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, k === 'usa_portero_jugador' ? v === 'true' : v])
  return como(uid, (tx) => tx.query(`insert into scouting_rival (${campos.map(([k]) => k).join(',')}) values (${campos.map((_, i) => '$' + (i + 1)).join(',')})`, campos.map(([, v]) => v)).then(() => {}))
}

// ---- Agenda de observación y acuerdos (migración 31) ----
export const listarCitas = (uid) => como(uid, async (tx) => (await tx.query(
  'select c.id, c.jugador_id, c.seleccion_id, c.fecha::text as fecha, c.lugar, c.nota, c.hecha_en is not null as hecha from cita_observacion c where c.borrado_en is null order by c.fecha')).rows)
export const crearCita = (uid, o) => como(uid, (tx) => tx.query('insert into cita_observacion (jugador_id,seleccion_id,fecha,lugar,nota) values ($1,$2,$3,$4,$5)',
  [o.jugador, o.seleccion, o.fecha, o.lugar.trim() || null, o.nota.trim() || null]).then(() => {}))
export const marcarCita = (uid, id, campo, puesto) => como(uid, async (tx) => tocado(await tx.query(`update cita_observacion set ${campo === 'hecha' ? 'hecha_en' : 'borrado_en'} = case when $2 then now() end where id = $1`, [id, puesto])))
export const listarAcuerdos = (uid) => como(uid, async (tx) => (await tx.query(
  'select a.id, a.seleccion_id, a.fecha::text as fecha, a.texto, a.responsable, a.para::text as para, a.hecho_en is not null as hecho, a.borrado_en is not null as borrado from acuerdo a order by a.para nulls last, a.creado_en')).rows)
export const listarTecnicos = (uid, sel) => como(uid, async (tx) => (await tx.query(
  'select distinct p.nombre from miembro m join perfil p on p.id = m.usuario_id where m.seleccion_id = $1 and p.activo order by p.nombre', [sel])).rows.map((r) => r.nombre))
export const crearAcuerdo = (uid, o) => como(uid, (tx) => tx.query('insert into acuerdo (seleccion_id,texto,responsable,para) values ($1,$2,$3,$4)',
  [o.seleccion, o.texto.trim(), o.responsable.trim() || null, o.para || null]).then(() => {}))
export const marcarAcuerdo = (uid, id, campo, puesto) => como(uid, async (tx) => tocado(await tx.query(`update acuerdo set ${campo === 'hecho' ? 'hecho_en' : 'borrado_en'} = case when $2 then now() end where id = $1`, [id, puesto])))
