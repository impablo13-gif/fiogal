// Observación rápida (sql/22): quién escribe, quién lee, papelera, salud, vídeo y supresión.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevaBD, como, U, P } from './harness.js';

const n = async (db, sql) => (await db.query(`select count(*)::int n from (${sql}) x`)).rows[0].n;
const alta = (db, uid, { jug = P.j12, sel = 'sub12', texto = 'Orienta el control antes de recibir', clip = null } = {}) =>
  como(db, uid, d => d.query(`insert into observacion (jugador_id,seleccion_id,temporada_id,partido,etiqueta,texto,clip_url) values ($1,$2,'2026-27','Amistoso demo','tecnica',$3,$4)`, [jug, sel, texto, clip]));
const leer = async (db, uid, jug = P.j12) => (await como(db, uid, d => d.query('select * from leer_observaciones($1)', [jug]))).rows;

test('observación: guarda autor y fecha sola; la leen el autor y administración, no otra selección, analista ni coordinación', async () => {
  const db = await nuevaBD();
  await alta(db, U.s12);
  const [o] = await leer(db, U.s12);
  assert.equal(o.mia, true); assert.equal(o.autor, 'Seleccionador12 Demo'); assert.ok(o.fecha);
  assert.equal((await leer(db, U.admin)).length, 1);
  for (const u of [U.s14, U.ana12, U.coord, U.baja12]) assert.equal((await leer(db, u)).length, 0);
  await assert.rejects(como(db, U.s12, d => d.query('select * from observacion')), /permission denied/);   // solo por la función que registra
  assert.equal(await n(db, `select 1 from acceso where ambito='observaciones' and usuario_id='${U.s12}'`), 1);
});

test('observación: solo en selección propia, sin firmar como otro y sin anónimo', async () => {
  const db = await nuevaBD();
  await assert.rejects(alta(db, U.s14), /row-level security/);
  await assert.rejects(alta(db, U.ana12), /row-level security/);
  await assert.rejects(alta(db, U.s12, { jug: P.j14 }), /pertenencia vigente/);
  await assert.rejects(alta(db, null), /permission denied/);
  await assert.rejects(como(db, U.s12, d => d.query(`insert into observacion (jugador_id,seleccion_id,temporada_id,autor_id,etiqueta,texto) values ('${P.j12}','sub12','2026-27','${U.s14}','otro','x')`)), /permission denied/);
});

test('observación: rechaza salud, más de 300 caracteres y vídeo sin consentimiento', async () => {
  const db = await nuevaBD();
  await assert.rejects(alta(db, U.s12, { texto: 'a'.repeat(301) }), /check/i);
  await db.exec(`insert into dominio_permitido (dominio) values ('ejemplo.invalid')`);
  await assert.rejects(alta(db, U.s12, { clip: 'https://otro.invalid/v' }), /dominio no autorizado/);
  await assert.rejects(alta(db, U.s12, { clip: 'https://ejemplo.invalid/v' }), /consentimiento de imagen/);
});

test('observación: borrado recuperable y solo por quien la escribió', async () => {
  const db = await nuevaBD();
  await alta(db, U.s12);
  const [{ id }] = await leer(db, U.s12);
  const borrar = (u, r = false) => como(db, u, d => d.query('select borrar_observacion($1,$2)', [id, r]));
  await assert.rejects(borrar(U.s14), /permission denied/);
  await borrar(U.s12);
  assert.ok((await leer(db, U.s12))[0].borrado_en);
  await borrar(U.s12, true);
  assert.equal((await leer(db, U.s12))[0].borrado_en, null);
  await assert.rejects(como(db, U.s12, d => d.query('delete from observacion')), /permission denied/);
});

test('observación: la supresión del jugador vacía el texto y el borrado total la elimina (con seguimiento y dorsal)', async () => {
  const db = await nuevaBD();
  await alta(db, U.s12);
  await como(db, U.s12, d => d.query(`insert into seguimiento (jugador_id,seleccion_id,temporada_id,estado,nota) values ('${P.j12}','sub12','2026-27','detectado','nota de prueba')`));
  await como(db, U.s12, d => d.query(`insert into dorsal_jugador (jugador_id,seleccion_id,temporada_id,dorsal) values ('${P.j12}','sub12','2026-27',7)`));
  await como(db, U.admin, d => d.query(`select suprimir_jugador('${P.j12}','seudonimizar','solicitud_titular')`));
  assert.equal(await n(db, `select 1 from observacion where texto='[suprimido]' and partido is null`), 1);
  await como(db, U.admin, d => d.query(`select suprimir_jugador('${P.j12}','borrar','solicitud_titular')`));
  assert.equal(await n(db, 'select 1 from observacion'), 0);
  assert.equal(await n(db, `select 1 from jugador where id='${P.j12}'`), 0);
});
