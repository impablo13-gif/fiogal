// Importación de jugadores (sql/27): permisos, duplicados (sin revelar de otra selección) y todo o nada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevaBD, como, U } from './harness.js';

const q = (db, uid, sql, p) => como(db, uid, d => d.query(sql, p));
const fila = (o = {}) => ({ nombre: 'Nuevo', apellidos: 'Demo', nacimiento: '2015-02-03', club: 'Club Demo', posicion: 'Ala', dorsal: 9, ...o });
const importar = (db, uid, filas, sel = 'sub12') => q(db, uid, 'select importar_jugadores($1,$2) n', [sel, JSON.stringify(filas)]);
const dup = async (db, uid, filas) => (await q(db, uid, 'select * from posibles_duplicados($1,$2)', ['sub12', JSON.stringify(filas)])).rows;
const total = async (db) => (await db.query('select count(*)::int n from jugador')).rows[0].n;

test('importar: da de alta con pertenencia y dorsal, y los ve su seleccionador', async () => {
  const db = await nuevaBD();
  assert.equal((await importar(db, U.s12, [fila(), fila({ nombre: 'Otro', dorsal: '' })])).rows[0].n, 2);
  assert.equal((await q(db, U.s12, `select * from listar_jugadores() where apellidos='Demo'`)).rows.length, 2);
  assert.equal((await db.query('select count(*)::int n from dorsal_jugador')).rows[0].n, 1);
});

test('importar: sin permiso o con una fila mala no entra ninguna', async () => {
  const db = await nuevaBD();
  const antes = await total(db);
  await assert.rejects(importar(db, U.ana12, [fila()]), /row-level security/);
  await assert.rejects(importar(db, U.s14, [fila()]), /row-level security/);
  await assert.rejects(importar(db, U.s12, [fila(), fila({ nombre: 'Malo', nacimiento: 'ayer' })]), /date/);
  await assert.rejects(importar(db, U.s12, [fila(), fila({ nombre: 'Mismo dorsal' })]), /dorsal_unico/);
  assert.equal(await total(db), antes);
});

test('duplicados: ignora tildes y mayúsculas; de otra selección solo dice que consta; exige permiso', async () => {
  const db = await nuevaBD();
  const r = await dup(db, U.s12, [fila({ nombre: 'JUGADOR', apellidos: 'demó 12', nacimiento: '2014-03-01' }), fila({ nombre: 'Jugador', apellidos: 'Demo 14', nacimiento: '2013-05-01' }), fila()]);
  assert.deepEqual(r.map(x => [x.fila, x.detalle.split(':')[0]]).sort(), [[1, 'ya está dado de alta'], [2, 'consta en otra selección']]);
  await assert.rejects(dup(db, U.ana12, [fila()]), /permission denied/);
  await assert.rejects(q(db, U.s12, `select _normaliza_nombre('x')`), /permission denied/);
});
