// Sesiones y asistencia (sql/24): permisos, estados, salud, papelera y exportación.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevaBD, como, U, P } from './harness.js';

const S = '42000000-0000-0000-0000-000000000001';
const q = (db, uid, sql, p) => como(db, uid, d => d.query(sql, p));
const marcar = (db, uid, jug = P.j12, estado = 'presente') => q(db, uid, `insert into asistencia (sesion_id,jugador_id,estado) values ('${S}','${jug}','${estado}')`);
async function preparar() {
  const db = await nuevaBD();
  await q(db, U.s12, `insert into sesion (id,seleccion_id,objetivo_principal) values ('${S}','sub12','Salida de presión')`);
  return db;
}

test('asistencia: la apunta el personal de sesiones de la selección, solo de sus jugadores; otra selección no la ve', async () => {
  const db = await preparar();
  await assert.rejects(marcar(db, U.s14), /row-level security/);
  await assert.rejects(marcar(db, U.ana12), /row-level security/);
  await assert.rejects(marcar(db, U.s12, P.j14), /row-level security/);
  await assert.rejects(marcar(db, U.s12, P.j12, 'lesionado'), /check/i);
  await marcar(db, U.fis12);
  assert.equal((await q(db, U.s12, 'select * from asistencia')).rows.length, 1);
  assert.equal((await q(db, U.s14, 'select * from asistencia')).rows.length, 0);
});

test('sesión: a la papelera sin borrado y sin asistencia nueva en ella', async () => {
  const db = await preparar();
  await assert.rejects(q(db, U.s12, 'delete from sesion'), /permission denied/);
  await q(db, U.s12, `update sesion set borrado_en=now() where id='${S}'`);
  await assert.rejects(marcar(db, U.s12), /row-level security/);
});

test('asistencia: entra en la exportación y desaparece con la supresión del jugador', async () => {
  const db = await preparar();
  await marcar(db, U.s12);
  await assert.rejects(q(db, U.s12, `select exportar_jugador('${P.j12}')`), /solo administración/);
  await assert.rejects(q(db, U.admin, `select _exportar_jugador_base('${P.j12}')`), /permission denied/);
  const r = (await q(db, U.admin, `select exportar_jugador('${P.j12}') r`)).rows[0].r;
  assert.equal(r.asistencia.length, 1);
  await q(db, U.admin, `select suprimir_jugador('${P.j12}','borrar','solicitud_titular')`);
  assert.equal((await db.query('select count(*)::int n from asistencia')).rows[0].n, 0);
});

test('asistencia: el motivo admite cualquier texto, también de salud, y se borra al seudonimizar', async () => {
  const db = await preparar();
  await marcar(db, U.s12, P.j12, 'avisado');
  await q(db, U.s12, `update asistencia set motivo='Tiene una lesión'`);
  assert.equal((await q(db, U.s12, 'select motivo from asistencia')).rows[0].motivo, 'Tiene una lesión');
  await q(db, U.admin, `select suprimir_jugador('${P.j12}','seudonimizar','solicitud_titular')`);
  assert.equal((await db.query('select motivo from asistencia')).rows[0].motivo, null);
});
