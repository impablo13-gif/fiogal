process.env.TZ = 'Europe/Madrid'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mesEnSemanas, diasDe, repetir, generarIcs, isoDia, local } from '../../src/gestion/calendario.js'

test('mes en semanas: de lunes a domingo y sin semanas de sobra', () => {
  const s = mesEnSemanas(2027, 1) // febrero 2027 empieza en lunes y cabe en 4 semanas
  assert.equal(s.length, 4)
  assert.deepEqual([isoDia(s[0][0]), isoDia(s[3][6])], ['2027-02-01', '2027-02-28'])
  assert.equal(mesEnSemanas(2026, 11).length, 5)
})

test('días de un evento: una concentración ocupa todos; acabar a medianoche no suma día', () => {
  assert.deepEqual(diasDe({ inicio: '2027-03-05T10:00', fin: '2027-03-07T14:00' }), ['2027-03-05', '2027-03-06', '2027-03-07'])
  assert.deepEqual(diasDe({ inicio: '2027-03-05T22:00', fin: '2027-03-06T00:00' }), ['2027-03-05'])
  assert.deepEqual(diasDe({ inicio: '2027-03-05T18:00', fin: null }), ['2027-03-05'])
})

test('repetición semanal: misma hora local al cambiar el horario, y con tope', () => {
  assert.deepEqual(repetir('2027-03-23T18:00', '2027-04-06').map(local), ['2027-03-23T18:00', '2027-03-30T18:00', '2027-04-06T18:00'])
  assert.equal(repetir('2027-03-23T18:00', '').length, 1)
  assert.throws(() => repetir('2027-01-01T10:00', '2029-01-01'), /60 repeticiones/)
})

test('ics: horas en UTC, texto escapado y líneas plegadas', () => {
  const t = generarIcs([{ id: 'a', titulo: 'Sesión; con, comas ' + 'ñ'.repeat(60), inicio: '2027-01-10T18:00', fin: null, lugar: 'Pabellón' }], new Date('2027-01-01T00:00:00Z'))
  assert.match(t, /DTSTART:20270110T170000Z\r\nDTEND:20270110T183000Z/)
  assert.match(t, /SUMMARY:Sesión\\; con\\, comas/)
  assert.ok(t.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75))
})
