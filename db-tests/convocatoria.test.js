// Convocatoria completa (sql/23): permisos, incumplimientos, publicación que congela, respuestas, papelera y supresión.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevaBD, como, U, P } from './harness.js';

const C = '40000000-0000-0000-0000-000000000001', E = '41000000-0000-0000-0000-000000000001';
const q = (db, uid, sql, p) => como(db, uid, d => d.query(sql, p));
async function preparar() {
  const db = await nuevaBD();
  await q(db, U.s12, `insert into evento (id,seleccion_id,tipo,titulo,inicio,lugar) values ('${E}','sub12','concentracion','Concentración demo','2027-01-10 10:00+01','Pabellón demo')`);
  await q(db, U.s12, `insert into convocatoria (id,evento_id,seleccion_id) values ('${C}','${E}','sub12')`);
  return db;
}
const meter = (db, uid, jug) => q(db, uid, `insert into convocado (convocatoria_id,jugador_id) values ('${C}','${jug}')`);
const motivos = async (db, uid) => (await q(db, uid, `select * from incumplimientos('${C}')`)).rows;

test('convocatoria: otra selección y el analista no la tocan ni ven sus incumplimientos', async () => {
  const db = await preparar();
  for (const u of [U.s14, U.ana12]) {
    await assert.rejects(meter(db, u, P.j12), /row-level security/);
    await assert.rejects(q(db, u, `select publicar_convocatoria('${C}')`), /permission denied/);
  }
  await assert.rejects(motivos(db, U.s14), /permission denied/);
});

test('convocatoria: fuera de edad es aviso si el límite es supuesto y bloquea la publicación si está confirmado', async () => {
  const db = await preparar();
  await db.exec(`update jugador set nacimiento='2010-01-01' where id='${P.j12}'`);
  await meter(db, U.s12, P.j12);
  assert.equal((await motivos(db, U.s12)).find(m => m.jugador_id === P.j12).nivel, 'aviso');
  await q(db, U.admin, `insert into limite_edad (seleccion_id,temporada_id,competicion,anio_nacimiento_min,origen,fuente) values ('sub12','2026-27','Demo',2014,'confirmado','Bases demo')`);
  assert.equal((await motivos(db, U.s12)).find(m => m.jugador_id === P.j12).nivel, 'bloquea');
  await assert.rejects(q(db, U.s12, `select publicar_convocatoria('${C}')`), /bloquean/);
});

test('convocatoria: publicada no admite cambios de lista, sí respuestas; reabrir sube la versión', async () => {
  const db = await preparar();
  await assert.rejects(q(db, U.s12, `select publicar_convocatoria('${C}')`), /no hay jugadores/);
  await assert.rejects(q(db, U.s12, `update convocatoria set publicada_en=now()`), /permission denied/);
  await meter(db, U.s12, P.j12);
  await q(db, U.s12, `select publicar_convocatoria('${C}')`);
  await assert.rejects(q(db, U.s12, `delete from convocado`), /reábrela/);
  await q(db, U.s12, `update convocado set estado='confirmado' where jugador_id='${P.j12}'`);
  assert.ok((await db.query('select respuesta_en from convocado')).rows[0].respuesta_en);
  await q(db, U.s12, `select reabrir_convocatoria('${C}')`);
  assert.equal((await db.query('select version from convocatoria')).rows[0].version, 2);
  await q(db, U.s12, `delete from convocado`);
});

test('convocatoria: avisa de coincidencia de fechas y de cupo sin normativa', async () => {
  const db = await preparar();
  await meter(db, U.s12, P.j12);
  await db.exec(`insert into evento (id,seleccion_id,tipo,titulo,inicio) values ('41000000-0000-0000-0000-000000000002','sub12','partido','Otro demo','2027-01-10 11:00+01');
    insert into convocatoria (id,evento_id,seleccion_id) values ('40000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-000000000002','sub12');
    insert into convocado (convocatoria_id,jugador_id) values ('40000000-0000-0000-0000-000000000002','${P.j12}')`);
  const m = await motivos(db, U.s12);
  assert.ok(m.some(x => x.jugador_id === P.j12 && /coincide con «Otro demo»/.test(x.motivo)));
  assert.ok(m.some(x => x.jugador_id === null && /sin comprobar/.test(x.motivo)));
});

test('convocatoria: a la papelera y de vuelta, sin borrado; la supresión del jugador funciona aunque esté publicada', async () => {
  const db = await preparar();
  await meter(db, U.s12, P.j12);
  await q(db, U.s12, `select publicar_convocatoria('${C}')`);
  await assert.rejects(q(db, U.s12, `delete from convocatoria`), /permission denied/);
  await q(db, U.s12, `update convocatoria set borrado_en=now() where id='${C}'`);
  await assert.rejects(q(db, U.s12, `update convocado set estado='confirmado'`), /papelera/);
  await q(db, U.s12, `update convocatoria set borrado_en=null where id='${C}'`);
  await q(db, U.admin, `select suprimir_jugador('${P.j12}','borrar','solicitud_titular')`);
  assert.equal((await db.query('select count(*)::int n from convocado')).rows[0].n, 0);
});
