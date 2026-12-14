// Ayudas sin interfaz del plan de sesión.
export const BLOQUES = [['calentamiento', 'Calentamiento', '#f5a524'], ['principal', 'Parte principal', '#0a7cff'], ['partido', 'Partido / juego', '#7c4dff'], ['calma', 'Vuelta a la calma', '#1a9c56']]

// Zonas de la pista (40 × 20 m, centro en 0,0): 4 tramos a lo largo × 3 carriles. Se atacan hacia la derecha.
export const ZONAS = Array.from({ length: 12 }, (_, i) => ({ n: i + 1, x: -20 + Math.floor(i / 3) * 10, y: -10 + (i % 3) * (20 / 3), w: 10, h: 20 / 3 }))

export const reloj = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

// Qué hacer con un enlace de vídeo. Solo https: cualquier otra cosa (javascript:, data:…) no se abre.
export function video(url) {
  let u
  try { u = new URL(String(url || '').trim()) } catch { return null }
  if (u.protocol !== 'https:') return null
  const host = u.hostname.replace(/^(www|m)\./, '')
  const yt = host === 'youtu.be' ? u.pathname.slice(1)
    : host === 'youtube.com' ? u.searchParams.get('v') || u.pathname.match(/^\/(?:shorts|embed)\/([^/]+)/)?.[1] : null
  if (yt && /^[\w-]{11}$/.test(yt)) return { tipo: 'marco', src: 'https://www.youtube-nocookie.com/embed/' + yt, url: u.href }
  const vm = host === 'vimeo.com' && u.pathname.match(/^\/(\d+)$/)?.[1]
  if (vm) return { tipo: 'marco', src: 'https://player.vimeo.com/video/' + vm, url: u.href }
  return { tipo: /\.(mp4|webm|ogg)$/i.test(u.pathname) ? 'archivo' : 'enlace', src: u.href, url: u.href }
}
