// Tramos de video de las jugadas y su fusion.

// Tramo de una jugada, acotado a la duracion del video (si se conoce).
export function eventRange(ev, duration = 0) {
  const start = Math.max(0, ev.time - ev.preRoll)
  let end = ev.time + ev.postRoll
  if (duration > 0) end = Math.min(end, duration)
  return { start, end: Math.max(end, start + 0.2), eventIds: [ev.id] }
}

// Une tramos que se solapan o que distan menos de `gap` segundos, para no
// repetir metraje en un video de playlist. Conserva el orden temporal.
export function mergeRanges(ranges, gap = 0.25) {
  const sorted = [...ranges].sort((a, b) => a.start - b.start)
  const out = []
  for (const r of sorted) {
    const last = out[out.length - 1]
    if (last && r.start <= last.end + gap) {
      last.end = Math.max(last.end, r.end)
      last.eventIds = [...last.eventIds, ...r.eventIds]
    } else out.push({ ...r, eventIds: [...r.eventIds] })
  }
  return out
}

// Lista de tramos a exportar para unas jugadas, en el orden dado por el
// usuario (playlist) o, si se fusionan, en orden temporal.
export function planSegments(events, { merge = false, duration = 0 } = {}) {
  const ranges = events.map((e) => eventRange(e, duration))
  return merge ? mergeRanges(ranges) : ranges
}
