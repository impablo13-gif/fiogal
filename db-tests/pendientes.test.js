// «Qué tengo pendiente» y panel (sql/26): solo lo propio; el panel no da nombres.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevaBD, como, U, P } from './harness.js';

const q = (db, uid, sql) => como(db, uid, d => d.query(sql));
const pend = async (db, uid) => (await q(db, uid, 'select * from pendientes()')).rows;

test('pendientes: sin observar solo de la selección propia y desaparece al anotar', async () => {
  const db = await nuevaBD();
  await db.exec('delete from evaluacion');
  const de = async (u) => (await pend(db, u)).filter(x => x.tipo === 'observar').map(x => x.jugador_id).sort();
  assert.deepEqual(await de(U.s12), [P.j12]);
  assert.ok(!(await de(U.s14)).includes(P.j12));
  assert.deepEqual(await de(U.ana12), []);          // sin permiso de evaluaciones
  await q(db, U.s12, `insert into observacion (jugador_id,seleccion_id,temporada_id,etiqueta,texto) values ('${P.j12}','sub12','2026-27','otro','Visto')`);
  assert.deepEqual(await de(U.s12), []);
  await assert.rejects(pend(db, U.baja12), /permission denied/);
  await assert.rejects(q(db, U.s12, `select _ultima_observacion('${P.j14}','sub14')`), /permission denied/);
});

test('pendientes: plazo de lista y documento sin revisar', async () => {
  const db = await nuevaBD();
  await q(db, U.s12, `insert into lista_campeonato (id,seleccion_id,temporada_id,tipo,fecha_limite) values ('45000000-0000-0000-0000-000000000001','sub12','2026-27','definitiva',current_date + 10)`);
  await q(db, U.s12, `insert into lista_jugador (lista_id,jugador_id,club) values ('45000000-0000-0000-0000-000000000001','${P.j12}','Club Demo')`);
  const t = (await pend(db, U.s12)).map(x => x.tipo);
  assert.ok(t.includes('plazo') && t.includes('documento'));
  assert.ok(!(await pend(db, U.s14)).some(x => x.tipo !== 'observar'));
});

test('panel: coordinación ve todas las categorías solo con recuentos; un seleccionador, la suya', async () => {
  const db = await nuevaBD();
  const c = (await q(db, U.coord, 'select * from panel_categorias()')).rows;
  assert.equal(c.length, 5);
  assert.deepEqual(Object.keys(c[0]).sort(), ['asistencia', 'contenidos', 'convocatorias', 'documentos', 'jugadores', 'nombre', 'seleccion_id', 'sesiones', 'sin_observar']);
  assert.deepEqual((await q(db, U.s12, 'select * from panel_categorias()')).rows.map(r => r.seleccion_id), ['sub12']);
});
