// Límites de texto (sql/21), añadidos tras la auditoría integral del 05-11-2026.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevaBD, como, U } from './harness.js';

const n = async (db, sql) => (await db.query(`select count(*)::int n from (${sql}) x`)).rows[0].n;

test('texto libre: el tope se cumple justo en el límite y se rechaza un carácter por encima', async () => {
  const db = await nuevaBD();
  const casos = [['jugador', 'nombre', 80], ['jugador', 'perfil_juego', 600], ['perfil', 'cargo', 120], ['seleccion', 'nombre', 60], ['evaluacion', 'dimension', 80]];
  for (const [t, c, max] of casos) {
    await db.query(`update ${t} set ${c} = $1 where ctid = (select ctid from ${t} limit 1)`, ['a'.repeat(max)]);
    await assert.rejects(db.query(`update ${t} set ${c} = $1 where ctid = (select ctid from ${t} limit 1)`, ['a'.repeat(max + 1)]), /lim_/, `${t}.${c}`);
  }
  await como(db, U.s12, d => d.query(`insert into sesion (seleccion_id,objetivo_principal) values ('sub12',$1)`, ['a'.repeat(300)]));
  await assert.rejects(como(db, U.s12, d => d.query(`insert into sesion (seleccion_id,objetivo_principal) values ('sub12',$1)`, ['a'.repeat(301)])), /lim_sesion_objetivo_principal/);
  await assert.rejects(db.query(`insert into contenido_metodologico (codigo,nivel,titulo,descripcion) values ('ZZ.9','principio','t',$1)`, ['a'.repeat(2001)]), /lim_contenido/);
  await assert.rejects(db.query(`insert into tarea (nombre,objetivo,autor_id) values ('t',$1,'${U.s12}')`, ['a'.repeat(601)]), /lim_tarea_objetivo/);
});

test('los límites existen como restricciones nombradas (una por columna acordada, 40 en total)', async () => {
  const db = await nuevaBD();
  assert.equal(await n(db, `select 1 from pg_constraint where conname like 'lim\\_%'`), 40);
});

