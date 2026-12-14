// sql/31: estadísticas por partido, agenda de observación y acuerdos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevaBD, como, U, P } from './harness.js';

const q = (db, uid, sql) => como(db, uid, d => d.query(sql));
const M = '30000000-0000-0000-0000-000000000001';

test('estadísticas del partido: las lee su selección y el borrado total del jugador no falla', async () => {
  const db = await nuevaBD();
  await q(db, U.s12, `insert into partido (id,seleccion_id,temporada_id,fecha) values ('${M}','sub12','2026-27','2026-10-01')`);
  await q(db, U.s12, `insert into partido_jugador (partido_id,jugador_id,minutos,goles) values ('${M}','${P.j12}',20,2)`);
  assert.equal((await q(db, U.s12, `select * from leer_estadisticas_partido('${M}')`)).rows[0].goles, 2);
  assert.equal((await q(db, U.s14, `select * from leer_estadisticas_partido('${M}')`)).rows.length, 0);
  await q(db, U.admin, `select suprimir_jugador('${P.j12}','borrar','solicitud_titular')`);
  assert.equal((await db.query('select count(*)::int as n from partido_jugador')).rows[0].n, 0);
});

test('agenda: solo jugadores propios; otra selección no la ve; al seudonimizar se borra el texto', async () => {
  const db = await nuevaBD();
  await q(db, U.s12, `insert into cita_observacion (jugador_id,seleccion_id,fecha,lugar,nota) values ('${P.j12}','sub12','2027-01-10','Pabellón','Pierna débil')`);
  await assert.rejects(q(db, U.s12, `insert into cita_observacion (jugador_id,seleccion_id,fecha) values ('${P.j14}','sub12','2027-01-10')`));
  assert.equal((await q(db, U.s14, 'select * from cita_observacion')).rows.length, 0);
  await q(db, U.admin, `select suprimir_jugador('${P.j12}','seudonimizar','solicitud_titular')`);
  assert.equal((await db.query('select nota from cita_observacion')).rows[0].nota, null);
});

test('acuerdos: los escribe el cuerpo técnico, no el analista ni otra selección', async () => {
  const db = await nuevaBD();
  const alta = `insert into acuerdo (seleccion_id,texto,responsable) values ('sub12','Revisar salidas','Ayudante')`;
  await q(db, U.s12, alta);
  await assert.rejects(q(db, U.ana12, alta));
  await assert.rejects(q(db, U.s14, alta));
  assert.equal((await q(db, U.ana12, 'select * from acuerdo')).rows.length, 1);
  assert.equal((await q(db, U.s14, 'select * from acuerdo')).rows.length, 0);
  assert.equal((await q(db, U.s14, 'update acuerdo set hecho_en = now()')).affectedRows, 0);
});

test('exportación del jugador: incluye estadísticas y visitas, y sigue siendo solo de administración', async () => {
  const db = await nuevaBD();
  await q(db, U.s12, `insert into partido (id,seleccion_id,temporada_id,fecha) values ('${M}','sub12','2026-27','2026-10-01')`);
  await q(db, U.s12, `insert into partido_jugador (partido_id,jugador_id,goles) values ('${M}','${P.j12}',1)`);
  await q(db, U.s12, `insert into cita_observacion (jugador_id,seleccion_id,fecha) values ('${P.j12}','sub12','2027-01-10')`);
  await assert.rejects(q(db, U.s12, `select exportar_jugador('${P.j12}')`), /solo administración/);
  await assert.rejects(q(db, U.admin, `select _exportar_jugador_asistencia('${P.j12}')`), /permission denied/);
  const r = (await q(db, U.admin, `select exportar_jugador('${P.j12}') r`)).rows[0].r;
  assert.deepEqual([r.partidos[0].goles, r.partidos[0].fecha, r.visitas_observacion.length, r.asistencia.length], [1, '2026-10-01', 1, 0]);
});
