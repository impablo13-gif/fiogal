import test from 'node:test'
import assert from 'node:assert/strict'
import { cutArgs } from '../../src/atalaya/ffmpegClips.js'

test('corte rapido: copia de flujo sin recodificar', () => {
  const a = cutArgs({ path: '/data/p.mp4', start: 10, end: 20, outName: 'c.mp4' })
  assert.deepEqual(a.slice(0, 6), ['-ss', '10', '-i', '/data/p.mp4', '-t', '10'])
  assert.ok(a.includes('copy'))
  assert.ok(!a.includes('libx264'))
})

test('corte exacto: -ss antes de -i y recodifica a H.264/AAC', () => {
  const a = cutArgs({ path: '/data/p.mov', start: 12.5, end: 18.5, outName: 'c.mp4', exact: true })
  assert.ok(a.indexOf('-ss') < a.indexOf('-i'))
  assert.ok(a.includes('libx264') && a.includes('aac') && a.includes('yuv420p'))
  assert.ok(!a.includes('copy'))
  assert.equal(a[a.length - 1], 'c.mp4')
  assert.equal(a[a.indexOf('-t') + 1], '6')
})

test('un tramo mas corto que 0,2 s se alarga a 0,2 s', () => {
  const a = cutArgs({ path: 'x', start: 5, end: 5.05, outName: 'o.mp4' })
  assert.equal(a[a.indexOf('-t') + 1], '0.2')
})
