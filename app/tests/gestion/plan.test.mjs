import test from 'node:test'
import assert from 'node:assert/strict'
import { video, reloj, ZONAS } from '../../src/gestion/plan.js'

test('vídeo: solo https, y YouTube/Vimeo/archivo se reconocen', () => {
  for (const mala of ['', 'hola', 'javascript:alert(1)', 'data:text/html,x', 'http://youtu.be/abcdefghijk']) assert.equal(video(mala), null, mala)
  assert.equal(video('https://youtu.be/abcdefghijk').src, 'https://www.youtube-nocookie.com/embed/abcdefghijk')
  assert.equal(video('https://www.youtube.com/watch?v=abcdefghijk&t=3').tipo, 'marco')
  assert.equal(video('https://vimeo.com/12345').src, 'https://player.vimeo.com/video/12345')
  assert.equal(video('https://ejemplo.invalid/a.MP4').tipo, 'archivo')
  assert.equal(video('https://youtube.com.malo.invalid/watch?v=abcdefghijk').tipo, 'enlace')
})

test('zonas: 12 que cubren la pista entera', () => {
  assert.equal(ZONAS.length, 12)
  assert.equal(Math.round(ZONAS.reduce((s, z) => s + z.w * z.h, 0)), 800)
})

test('reloj en minutos y segundos', () => {
  assert.deepEqual([reloj(0), reloj(65), reloj(900)], ['00:00', '01:05', '15:00'])
})
