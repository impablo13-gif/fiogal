// Exportacion de video CON las anotaciones integradas.
//
// Se reproduce el video (tramos en orden) en un <video> fuera de pantalla,
// se compone cada fotograma en un <canvas> (video + anotaciones, con el mismo
// renderizador que la pantalla: annotations.js) y se graba el canvas con
// MediaRecorder. El audio del video se enruta a la grabacion sin sonar por
// los altavoces. Limitaciones reales:
//  - se graba en TIEMPO REAL (un tramo de 10 s tarda ~10 s);
//  - si el usuario cambia de pestaña, el navegador ralentiza los temporizadores
//    y el resultado puede perder fluidez;
//  - el resultado es WebM (VP8/VP9); la conversion a MP4 se hace aparte.

import { drawAnnotations } from './annotations.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function once(target, event) {
  return new Promise((resolve, reject) => {
    const ok = () => { cleanup(); resolve() }
    const ko = () => { cleanup(); reject(new Error('No se pudo cargar el vídeo para exportar.')) }
    const cleanup = () => { target.removeEventListener(event, ok); target.removeEventListener('error', ko) }
    target.addEventListener(event, ok)
    target.addEventListener('error', ko)
  })
}

async function seek(video, t) {
  if (Math.abs(video.currentTime - t) < 0.02) return
  const p = once(video, 'seeked')
  video.currentTime = t
  await p
}

function pickMime() {
  const candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
  return candidates.find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || ''
}

export function canRecord() {
  return typeof window.MediaRecorder !== 'undefined' && HTMLCanvasElement.prototype.captureStream !== undefined
}

export async function recordAnnotatedSegments({ file, annotations, segments, onProgress, maxWidth = 1920, fps = 30 }) {
  if (!canRecord()) throw new Error('Este navegador no permite grabar vídeo desde el lienzo (MediaRecorder).')
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.preload = 'auto'
  video.playsInline = true
  video.src = url
  let audioCtx = null
  let timer = 0
  try {
    await once(video, 'loadedmetadata')
    const scale = Math.min(1, maxWidth / video.videoWidth)
    const W = Math.max(2, Math.round((video.videoWidth * scale) / 2) * 2)
    const H = Math.max(2, Math.round((video.videoHeight * scale) / 2) * 2)
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')
    const stream = canvas.captureStream(fps)

    try {
      audioCtx = new AudioContext()
      const src = audioCtx.createMediaElementSource(video)
      const dest = audioCtx.createMediaStreamDestination()
      src.connect(dest) // no se conecta a los altavoces: solo a la grabacion
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t))
      await audioCtx.resume()
    } catch { /* sin audio: se graba solo imagen */ }

    const mimeType = pickMime()
    const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 8_000_000 })
    const chunks = []
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    const stopped = new Promise((r) => { recorder.onstop = r })

    const draw = () => {
      ctx.drawImage(video, 0, 0, W, H)
      drawAnnotations(ctx, annotations, video.currentTime, W, H, { video })
    }
    await seek(video, segments[0].start)
    draw()
    recorder.start(500)
    timer = setInterval(draw, 1000 / fps)

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i]
      onProgress?.(`Grabando tramo ${i + 1}/${segments.length}…`)
      await seek(video, seg.start)
      await video.play()
      while (video.currentTime < seg.end && !video.ended) await sleep(40)
      video.pause()
    }
    clearInterval(timer)
    timer = 0
    draw()
    await sleep(150) // deja que el ultimo fotograma llegue a la grabacion
    recorder.stop()
    await stopped
    return new Blob(chunks, { type: mimeType || 'video/webm' })
  } finally {
    if (timer) clearInterval(timer)
    video.pause()
    URL.revokeObjectURL(url)
    video.removeAttribute('src')
    if (audioCtx) audioCtx.close().catch(() => {})
  }
}

// Fotogramas PNG anotados (a resolucion nativa) en los instantes dados.
export async function captureAnnotatedFrames({ file, annotations, times, onProgress }) {
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.preload = 'auto'
  video.src = url
  const out = []
  try {
    await once(video, 'loadedmetadata')
    for (let i = 0; i < times.length; i++) {
      onProgress?.(`Fotograma ${i + 1}/${times.length}…`)
      await seek(video, Math.min(times[i], Math.max(0, video.duration - 0.05)))
      await sleep(60)
      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      const ctx = canvas.getContext('2d')
      ctx.drawImage(video, 0, 0)
      drawAnnotations(ctx, annotations, video.currentTime, canvas.width, canvas.height, { video })
      out.push(await new Promise((r) => canvas.toBlob(r, 'image/png')))
    }
    return out
  } finally {
    URL.revokeObjectURL(url)
    video.removeAttribute('src')
  }
}
