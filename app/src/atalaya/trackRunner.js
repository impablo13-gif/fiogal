// Ejecuta el seguimiento (tracker.js) sobre un <video> del navegador: salta de
// instante en instante, copia el fotograma a un lienzo reducido y sigue el punto.
// Devuelve las muestras (tiempo + posicion normalizada) hasta que se acaba el
// tramo, se pierde el objeto o el usuario cancela. No cambia el video.

import { createTracker, toGray } from './tracker.js'

// Ajustes segun lo que se sigue (pixeles de un fotograma de 480 px de ancho).
//   r      radio del recorte por defecto; k y cap: si se conoce el tamano de la figura, r = clamp(radio * k, 4, cap).
// El recorte debe quedarse DENTRO del objeto: si se sale, incluye fondo que cambia al moverse y se pierde.
export const TRACK_PRESETS = {
  ball: { label: 'Balón (pequeño y rápido)', r: 5, k: 0.6, cap: 6, searchR: 30, step: 0.06 },
  player: { label: 'Jugador', r: 8, k: 0.8, cap: 10, searchR: 22, step: 0.08 },
  group: { label: 'Grupo / zona grande', r: 14, k: 1.3, cap: 18, searchR: 22, step: 0.1 },
}

export function patchRadius(presetId, objectRadiusPx) {
  const p = TRACK_PRESETS[presetId] || TRACK_PRESETS.player
  if (!(objectRadiusPx > 0)) return p.r
  return Math.max(4, Math.min(p.cap, Math.round(objectRadiusPx * p.k)))
}

function seek(video, t) {
  return new Promise((resolve) => {
    if (Math.abs(video.currentTime - t) < 1e-3) { resolve(); return }
    let done = false
    const finish = () => { if (done) return; done = true; video.removeEventListener('seeked', finish); resolve() }
    video.addEventListener('seeked', finish)
    video.currentTime = t
    setTimeout(finish, 3000)
  })
}

export async function trackVideoPoint({ video, start, from, to, preset = 'player', objectRadius = 0, width = 480, onProgress, shouldCancel = () => false }) {
  const { searchR, step } = TRACK_PRESETS[preset] || TRACK_PRESETS.player
  const r = patchRadius(preset, objectRadius)
  const w = width
  const h = Math.max(1, Math.round((width * video.videoHeight) / video.videoWidth))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const grab = () => {
    ctx.drawImage(video, 0, 0, w, h)
    return toGray(ctx.getImageData(0, 0, w, h).data, w, h)
  }

  const resumeAt = video.currentTime
  video.pause()
  const samples = []
  let lostAt = null
  let cancelled = false
  try {
    await seek(video, from)
    const tracker = createTracker({ gray: grab(), w, h, x: start.x * w, y: start.y * h, r, searchR })
    samples.push({ t: from, x: start.x, y: start.y, score: 1 })
    const total = Math.max(step, to - from)
    for (let t = from + step; t <= to + 1e-6; t += step) {
      if (shouldCancel()) { cancelled = true; break }
      await seek(video, t)
      const res = tracker.step(grab())
      if (res.lost) { lostAt = samples[samples.length - 1]?.t ?? t; break }
      samples.push({ t, x: res.x / w, y: res.y / h, score: res.score, held: res.held })
      onProgress?.({ t, fraction: Math.min(1, (t - from) / total) })
    }
  } finally {
    await seek(video, resumeAt)
  }
  return { samples, lostAt, cancelled }
}
