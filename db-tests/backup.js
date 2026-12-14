// Copia y restauración lógicas (JSON por tabla + manifiesto con sumas de control).
// Sirve para probar el procedimiento de extremo a extremo. En producción se complementa con pg_dump (no probado aquí).
import { writeFileSync, readFileSync } from 'node:fs';
import { createHash, createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';

// Orden compatible con las claves foráneas.
export const TABLAS = ['temporada', 'seleccion', 'seleccion_temporada', 'etapa', 'seleccion_etapa', 'normativa_temporada',
  'perfil', 'perfil_privado', 'miembro', 'grupo_trabajo', 'jugador', 'pertenencia', 'seguimiento', 'seguimiento_personal', 'limite_edad', 'dorsal_jugador', 'documento_legal', 'consentimiento', 'aceptacion_documento', 'configuracion', 'dominio_permitido', 'evaluacion', 'observacion', 'contenido_metodologico', 'progresion',
  'evento', 'convocatoria', 'convocado', 'convocado_nota', 'rival', 'partido', 'partido_jugador', 'scouting_rival', 'informe', 'abp_jugada', 'importacion_calendario', 'mdj_opcion', 'mdj_seleccion', 'plan_partido', 'sesion', 'sesion_contenido', 'asistencia', 'lista_campeonato', 'lista_jugador',
  'tarea', 'tarea_contenido', 'sesion_tarea', 'recordatorio', 'cita_observacion', 'acuerdo', 'supresion', 'politica_conservacion', 'incidente_seguridad', 'revision_accesos', 'prueba_restauracion', 'formacion_personal', 'acceso', 'auditoria'];

const TRIGGERS = [['perfil', 'aud_perfil'], ['miembro', 'aud_miembro'], ['evaluacion', 'eval_consentimiento_imagen'], ['evaluacion', 'eval_url_dominio'], ['evaluacion', 'eval_correccion'], ['evaluacion', 'eval_texto_sensible'], ['observacion', 'observacion_reglas_t'],
  ['convocado_nota', 'nota_texto_sensible'], ['sesion', 'sesion_texto_sensible'], ['sesion', 'sesion_regla_compartida'], ['sesion', 'sesion_objetivo_sensible'], ['recordatorio', 'recordatorio_texto_sensible'], ['evento', 'evento_texto_sensible'], ['convocatoria', 'convocatoria_borrador'], ['convocado', 'convocado_reglas_t'],
  ['partido', 'partido_texto_sensible'], ['scouting_rival', 'scouting_texto_sensible'], ['informe', 'informe_texto_sensible'], ['abp_jugada', 'abp_texto_sensible'],
  ['mdj_opcion', 'mdj_opcion_texto'], ['mdj_seleccion', 'mdj_seleccion_texto'], ['plan_partido', 'plan_partido_reglas']];   // evaluacion: el consentimiento ya se comprobó al crear el dato

// USO INTERNO (y pruebas): devuelve la copia en claro, en memoria. NUNCA escribirla en disco: para eso, guardarCopia() (cifrada).
export async function exportar(db) {
  const datos = {}, manifiesto = {};
  for (const t of TABLAS) {
    // evaluacion se ordena para que corrige_a (autorreferencia) apunte siempre a filas ya insertadas
    const orden = t === 'evaluacion' ? 'order by fecha, id' : '';
    datos[t] = (await db.query(`select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) as r from (select * from ${t} ${orden}) x`)).rows[0].r;
    const texto = JSON.stringify(datos[t]);
    manifiesto[t] = { filas: datos[t].length, sha256: createHash('sha256').update(texto).digest('hex') };
  }
  return { version: 1, datos, manifiesto };
}

export function verificar(copia) {
  const errores = [];
  for (const t of TABLAS) {
    const m = copia.manifiesto[t];
    const h = createHash('sha256').update(JSON.stringify(copia.datos[t])).digest('hex');
    if (!m) errores.push(`${t}: falta en el manifiesto`);
    else if (m.filas !== copia.datos[t].length || m.sha256 !== h) errores.push(`${t}: no coincide con el manifiesto`);
  }
  return errores;
}

// El registro de supresiones (solo uuids, sin datos personales) se guarda APARTE y con más frecuencia que la copia completa:
// si una supresión es posterior a la copia, sin este registro la restauración devolvería los datos suprimidos.
export async function exportarSupresiones(db) {
  return (await db.query(`select coalesce(jsonb_agg(to_jsonb(x) order by x.en), '[]'::jsonb) as r from supresion x`)).rows[0].r;
}

export async function restaurar(db, copia, { supresiones = [] } = {}) {
  const errores = verificar(copia);
  if (errores.length) throw new Error('Copia corrupta: ' + errores.join('; '));
  // Todo o nada: si algo falla, la transacción deshace también los triggers desactivados y las filas ya insertadas.
  await db.transaction(async (tx) => {
    for (const [t, trg] of TRIGGERS) await tx.exec(`alter table ${t} disable trigger ${trg}`);  // no duplicar la auditoría restaurada
    for (const t of TABLAS) {
      if (!copia.datos[t].length) continue;
      await tx.query(`insert into ${t} select * from jsonb_populate_recordset(null::${t}, $1::jsonb)`, [JSON.stringify(copia.datos[t])]);
    }
    await tx.exec(`select setval(pg_get_serial_sequence('auditoria','id'), coalesce((select max(id) from auditoria), 1))`);
    await tx.exec(`select setval(pg_get_serial_sequence('acceso','id'), coalesce((select max(id) from acceso), 1))`);
    if (supresiones.length)
      await tx.query(`insert into supresion select * from jsonb_populate_recordset(null::supresion, $1::jsonb) on conflict (id) do nothing`, [JSON.stringify(supresiones)]);
    await tx.exec(`select _aplicar_supresiones()`);   // reaplica TODAS las supresiones, también las posteriores a la copia
    for (const [t, trg] of TRIGGERS) await tx.exec(`alter table ${t} enable trigger ${trg}`);
  });
}

// Cifrado de la copia (AES-256-GCM, clave derivada con scrypt). Una copia JSON en claro contiene datos de menores:
// no debe salir nunca de la base sin cifrar. La gestión de la clave (dónde se guarda, quién la custodia) NO está resuelta aquí.
export function cifrarCopia(copia, clave) {
  if (typeof clave !== 'string' || clave.length < 24) throw new Error('clave demasiado corta (mínimo 24 caracteres)');
  const sal = randomBytes(16), iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', scryptSync(clave, sal, 32), iv);
  const datos = Buffer.concat([c.update(JSON.stringify(copia), 'utf8'), c.final()]);
  return { version: 1, alg: 'aes-256-gcm+scrypt', sal: sal.toString('base64'), iv: iv.toString('base64'),
           tag: c.getAuthTag().toString('base64'), datos: datos.toString('base64') };
}

export function descifrarCopia(sobre, clave) {
  const d = createDecipheriv('aes-256-gcm', scryptSync(clave, Buffer.from(sobre.sal, 'base64'), 32), Buffer.from(sobre.iv, 'base64'));
  d.setAuthTag(Buffer.from(sobre.tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(sobre.datos, 'base64')), d.final()]).toString('utf8'));   // falla si la clave es errónea o hay manipulación
}

// ---- Única vía para escribir copias en disco: siempre cifradas, con la clave en el entorno (nunca en el repositorio) ----
export function claveDeEntorno(env = process.env) {
  const c = env.FIOGAL_CLAVE_COPIA;
  if (!c || c.length < 24) throw new Error('falta FIOGAL_CLAVE_COPIA (mínimo 24 caracteres): la clave nunca va en el repositorio');
  return c;
}
export async function guardarCopia(db, ruta, clave = claveDeEntorno()) {
  const sobre = cifrarCopia({ copia: await exportar(db), supresiones: await exportarSupresiones(db) }, clave);
  writeFileSync(ruta, JSON.stringify(sobre), { mode: 0o600 });
}
// El registro de supresiones se guarda aparte y con más frecuencia que la copia completa (ver restaurar).
export async function guardarRegistroSupresiones(db, ruta, clave = claveDeEntorno()) {
  writeFileSync(ruta, JSON.stringify(cifrarCopia({ supresiones: await exportarSupresiones(db) }, clave)), { mode: 0o600 });
}
export function leerCopia(ruta, clave = claveDeEntorno()) {
  return descifrarCopia(JSON.parse(readFileSync(ruta, 'utf8')), clave);
}
