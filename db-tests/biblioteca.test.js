// Biblioteca de tareas (sql/30): la comparte la selección y solo la toca su autor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevaBD, como, U } from './harness.js';

const q = (db, uid, sql) => como(db, uid, d => d.query(sql));

test('biblioteca: la ve su selección, no otra, y solo el autor la borra', async () => {
  const db = await nuevaBD();
  await q(db, U.s12, `insert into tarea (nombre,objetivo,seleccion_id,visibilidad,plan) values ('Rondo','Pase','sub12','seleccion','{"zonas":[8]}')`);
  assert.equal((await q(db, U.fis12, 'select plan from tarea')).rows[0].plan.zonas[0], 8);
  assert.equal((await q(db, U.s14, 'select * from tarea')).rows.length, 0);
  assert.equal((await q(db, U.fis12, 'delete from tarea')).affectedRows, 0);
  assert.equal((await q(db, U.s12, 'delete from tarea')).affectedRows, 1);
});
