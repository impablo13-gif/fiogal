import test from 'node:test'
import assert from 'node:assert/strict'
import { proponer, cuando, quienes, frases } from '../../src/gestion/extraer.js'

const J = [{ id: 'a', nombre: 'Carlos', apellidos: 'Demo 11', dorsal: 4 }, { id: 'b', nombre: 'Diego', apellidos: 'Demo 12', dorsal: 5 }, { id: 'c', nombre: 'Carlos', apellidos: 'Otro', dorsal: 7 }]
const hoy = new Date(2026, 11, 12)   // sábado

test('jugador: por dorsal en cifra o en letra; un nombre repetido queda sin decidir', () => {
  assert.deepEqual(quienes('El 5 defiende bien', J).map((j) => j.id), ['b'])
  assert.deepEqual(quienes('dorsal siete llega tarde', J).map((j) => j.id), ['c'])
  assert.deepEqual(quienes('Carlos presiona arriba', J).map((j) => j.id), ['a', 'c'])
  assert.deepEqual(quienes('Carlos Otro presiona', J).map((j) => j.id), ['c'])
  assert.deepEqual(quienes('Quedamos el 12 de enero', J), [])
})

test('fechas y horas habladas', () => {
  assert.deepEqual(cuando('el martes a las 6 de la tarde', hoy), { fecha: '2026-12-15', hora: '18:00' })
  assert.deepEqual(cuando('el 10 de enero a las 10 y media', hoy), { fecha: '2027-01-10', hora: '10:30' })
  assert.equal(cuando('mañana', hoy).fecha, '2026-12-13')
  assert.equal(cuando('por la mañana estuvo bien', hoy).fecha, null)
})

test('clasifica cada frase y no decide por el usuario', () => {
  const r = proponer('El 5 elige bien el pase. Diego no vino y avisó.\nHay que pedir el pabellón mañana. Carlos confirma que va. Amistoso el 6 de febrero a las 11. El 4 tiene molestias.', J,
    { hoy, sensible: (f) => /molestias/.test(f) })
  assert.deepEqual(r.map((p) => [p.tipo, p.jugador]), [['observacion', 'b'], ['asistencia', 'b'], ['tarea', null], ['convocatoria', null], ['calendario', null], ['observacion', 'a']])
  assert.deepEqual([r[1].estado, r[2].fecha, r[3].estado, r[4].evento, r[4].fecha, r[4].hora, r[5].salud], ['avisado', '2026-12-13', 'confirmado', 'partido', '2027-02-06', '11:00', true])
  assert.equal(frases('a las 10.30 empieza. Fin').length, 2)
})
