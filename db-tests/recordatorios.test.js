// Recordatorios personales (sql/28): solo de quien los escribe, sin salud, sin borrado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevaBD, como, U } from './harness.js';

const q = (db, uid, sql) => como(db, uid, d => d.query(sql));

test('recordatorios: privados incluso frente a administración; no se borran ni admiten salud', async () => {
  const db = await nuevaBD();
  await q(db, U.s12, `insert into recordatorio (texto,fecha) values ('Pedir pabellón','2027-01-05')`);
  assert.equal((await q(db, U.s12, 'select * from recordatorio')).rows.length, 1);
  for (const u of [U.s14, U.admin, U.coord]) assert.equal((await q(db, u, 'select * from recordatorio')).rows.length, 0);
  await assert.rejects(q(db, U.s12, `insert into recordatorio (texto,usuario_id) values ('x','${U.s14}')`), /permission denied/);
  await assert.rejects(q(db, U.s12, 'delete from recordatorio'), /permission denied/);
  await q(db, U.s12, 'update recordatorio set hecho_en=now(), borrado_en=now()');
  await q(db, U.s14, 'update recordatorio set borrado_en=null');
  assert.ok((await db.query('select borrado_en from recordatorio')).rows[0].borrado_en);
});
