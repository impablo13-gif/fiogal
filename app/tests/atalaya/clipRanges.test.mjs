import test from 'node:test'
import assert from 'node:assert/strict'
import { eventRange, mergeRanges, planSegments } from '../../src/atalaya/clipRanges.js'

const ev = (id, time, preRoll = 8, postRoll = 6) => ({ id, time, preRoll, postRoll })

test('ejemplo del enunciado: evento en 900 con 8 s antes y 6 s despues -> 892..906', () => {
  const r = eventRange(ev('a', 900))
  assert.equal(r.start, 892)
  assert.equal(r.end, 906)
})

test('el tramo respeta los limites del archivo', () => {
  assert.equal(eventRange(ev('a', 3), 0).start, 0) // no baja de 0
  assert.equal(eventRange(ev('a', 99), 100).end, 100) // no pasa de la duracion
  const tiny = eventRange(ev('a', 100, 8, 0), 100)
  assert.ok(tiny.end > tiny.start)
})

test('mergeRanges une tramos solapados y contiguos, conserva los ids de las jugadas', () => {
  const merged = mergeRanges([
    { start: 10, end: 20, eventIds: ['a'] },
    { start: 18, end: 30, eventIds: ['b'] },
    { start: 30.1, end: 35, eventIds: ['c'] }, // dentro del hueco de 0.25 s
    { start: 100, end: 110, eventIds: ['d'] },
  ])
  assert.equal(merged.length, 2)
  assert.deepEqual([merged[0].start, merged[0].end], [10, 35])
  assert.deepEqual(merged[0].eventIds, ['a', 'b', 'c'])
})

test('mergeRanges no muta la entrada', () => {
  const input = [{ start: 1, end: 5, eventIds: ['a'] }, { start: 4, end: 9, eventIds: ['b'] }]
  mergeRanges(input)
  assert.deepEqual(input[0], { start: 1, end: 5, eventIds: ['a'] })
})

test('planSegments: sin fusion respeta el orden de la playlist; con fusion ordena por tiempo', () => {
  const evs = [ev('late', 500), ev('early', 100)]
  assert.deepEqual(planSegments(evs).map((s) => s.eventIds[0]), ['late', 'early'])
  assert.deepEqual(planSegments(evs, { merge: true }).map((s) => s.eventIds[0]), ['early', 'late'])
})
