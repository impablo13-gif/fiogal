// Calendario y coincidencias (sql/25): solapes, lo que se revela de otra selección y papelera.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevaBD, como, U, P } from './harness.js';

const q = (db, uid, sql, p) => como(db, uid, d => d.query(sql, p));
const ev = (db, uid, n, sel, hora, lugar = null) => q(db, uid, `insert into evento (id,seleccion_id,tipo,titulo,inicio,fin,lugar) values ($1,$2,'entrenamiento',$3,$4,$5,$6)`,
  [`43000000-0000-0000-0000-00000000000${n}`, sel, 'Evento ' + n, `2099-01-10 ${hora}:00+01`, `2099-01-10 ${hora + 2}:00+01`, lugar]);
const avisos = async (db, uid) => (await q(db, uid, 'select * from coincidencias()')).rows.map(r => r.evento_id.slice(-1) + ': ' + r.motivo).sort();

test('coincidencias: mismo horario en la selección; sin solape no avisa', async () => {
  const db = await nuevaBD();
  await ev(db, U.s12, 1, 'sub12', 10); await ev(db, U.s12, 2, 'sub12', 11); await ev(db, U.s12, 3, 'sub12', 18);
  assert.deepEqual(await avisos(db, U.s12), ['1: la misma selección tiene «Evento 2»', '2: la misma selección tiene «Evento 1»']);
});

test('coincidencias: de otra selección no se revela nada salvo jugadores compartidos, y sin título', async () => {
  const db = await nuevaBD();
  await ev(db, U.s12, 1, 'sub12', 10, 'Pabellón demo'); await ev(db, U.s14, 2, 'sub14', 10, 'Pabellón demo');
  assert.deepEqual(await avisos(db, U.s12), []);
  assert.match((await avisos(db, U.admin)).join(), /mismo lugar/);
  await db.exec(`insert into convocatoria (id,evento_id,seleccion_id) values ('44000000-0000-0000-0000-000000000001','43000000-0000-0000-0000-000000000001','sub12'),('44000000-0000-0000-0000-000000000002','43000000-0000-0000-0000-000000000002','sub14');
    insert into convocado (convocatoria_id,jugador_id) values ('44000000-0000-0000-0000-000000000001','${P.jmov}'),('44000000-0000-0000-0000-000000000002','${P.jmov}')`);
  assert.deepEqual(await avisos(db, U.s12), ['1: 1 jugador convocado también en un compromiso de otra selección']);
});

test('calendario: la papelera de una convocatoria saca su evento; los eventos no se borran', async () => {
  const db = await nuevaBD();
  await ev(db, U.s12, 1, 'sub12', 10); await ev(db, U.s12, 2, 'sub12', 10);
  await q(db, U.s12, `insert into convocatoria (id,evento_id,seleccion_id) values ('44000000-0000-0000-0000-000000000001','43000000-0000-0000-0000-000000000001','sub12')`);
  await q(db, U.s12, `update convocatoria set borrado_en=now()`);
  assert.deepEqual(await avisos(db, U.s12), []);
  await assert.rejects(q(db, U.s12, 'delete from evento'), /permission denied/);
  await q(db, U.s12, `update convocatoria set borrado_en=null`);
  assert.equal((await avisos(db, U.s12)).length, 2);
});
