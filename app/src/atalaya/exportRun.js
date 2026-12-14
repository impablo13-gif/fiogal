// Ejecuta un plan de exportacion (exportPlan.js) contra un destino (exportSinks.js).
//
// Dependencias inyectadas (para poder probarlo sin navegador):
//   getCutter()                     -> { cut(start,end) -> name, read(name), concat([name]) -> data, remove(name), close() }
//   record({ segments })            -> Blob   (video comun con dibujos)
//   captureFrames(times)            -> [Blob] (PNG con dibujos)
//   sink                            -> { add, finish, abort }
//
// Un fallo en un archivo NO aborta el resto: se anota y se sigue. Cancelar se
// comprueba entre archivos (una grabacion con dibujos en curso termina antes).
// Los cortes se reutilizan: si una jugada esta en el clip suelto, en el video
// comun y en otra lista, se corta una sola vez.

import { rangeKey } from './exportPlan.js'

export async function runPlan({ entries, getCutter, record, captureFrames, sink, onProgress, shouldCancel = () => false }) {
  const failed = []
  const total = entries.length
  let done = 0
  let written = 0
  let cutter = null
  const cache = new Map() // rangeKey -> nombre en el sistema de archivos de ffmpeg
  const uses = new Map()
  const use = (r) => uses.set(rangeKey(r), (uses.get(rangeKey(r)) || 0) + 1)
  for (const e of entries) {
    if (e.kind === 'clip') use(e.range)
    if (e.kind === 'joined' && !e.annotated) e.segments.forEach(use)
  }
  const tick = (text) => onProgress?.({ done, total, text })

  async function cutFor(range) {
    const key = rangeKey(range)
    if (!cache.has(key)) {
      cutter = cutter || (await getCutter())
      cache.set(key, await cutter.cut(range.start, range.end))
    }
    return cache.get(key)
  }
  async function release(range) {
    const key = rangeKey(range)
    const left = (uses.get(key) || 1) - 1
    uses.set(key, left)
    if (left <= 0 && cache.has(key)) {
      const name = cache.get(key)
      cache.delete(key)
      try { await cutter.remove(name) } catch { /* ya borrado */ }
    }
  }

  // fotogramas con dibujos: se capturan todos de una vez (abre el video una sola vez)
  let frameBlobs = null
  const frameEntries = entries.filter((e) => e.kind === 'frame')

  try {
    for (const e of entries) {
      if (shouldCancel()) {
        await sink.abort()
        return { written, failed, cancelled: true, total, where: '' }
      }
      const label = e.path.split('/').pop()
      tick(`${e.kind === 'joined' ? 'Montando' : e.kind === 'clip' ? 'Cortando' : 'Preparando'} ${label}`)
      try {
        if (e.kind === 'index') {
          await sink.add(e.path, e.data)
        } else if (e.kind === 'clip') {
          const name = await cutFor(e.range)
          await sink.add(e.path, await cutter.read(name))
        } else if (e.kind === 'joined' && e.annotated) {
          tick(`Grabando ${label} en tiempo real · no cambies de pestaña`)
          await sink.add(e.path, await record({ segments: e.segments, mp4: e.ext === 'mp4' }))
        } else if (e.kind === 'joined') {
          const names = []
          for (const seg of e.segments) names.push(await cutFor(seg))
          const data = names.length === 1 ? await cutter.read(names[0]) : await cutter.concat(names)
          await sink.add(e.path, data)
        } else if (e.kind === 'frame') {
          if (!frameBlobs) {
            const blobs = await captureFrames(frameEntries.map((f) => f.event.time))
            frameBlobs = new Map(frameEntries.map((f, i) => [f, blobs[i]]))
          }
          await sink.add(e.path, frameBlobs.get(e))
        }
        written += 1
      } catch (err) {
        failed.push({ path: e.path, error: err?.message || String(err) })
      } finally {
        // libera los cortes de esta entrada aunque haya fallado (para no acumular memoria)
        try {
          if (e.kind === 'clip') await release(e.range)
          else if (e.kind === 'joined' && !e.annotated) for (const seg of e.segments) await release(seg)
        } catch { /* sin cortador: nada que liberar */ }
      }
      done += 1
      tick(label)
    }
    const where = written > 0 ? await sink.finish() : ''
    if (written === 0) await sink.abort()
    return { written, failed, cancelled: false, total, where }
  } finally {
    if (cutter) await cutter.close()
  }
}
