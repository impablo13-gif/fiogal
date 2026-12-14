// Estilos favoritos de la telestracion: una herramienta + sus propiedades, para reutilizarlos con un clic.
// Los "de serie" son convenciones habituales de pizarra de futbol sala (pase, desmarque, conduccion,
// equipo propio y rival); los del usuario se guardan en el navegador.

const KEY = 'atalaya.teleStyles.v1'
const MAX_USER = 10
const STYLE_KEYS = ['color', 'width', 'opacity', 'dashed', 'fill', 'head', 'fontSize', 'size']

export const BUILTIN_STYLES = [
  { id: 'b-team', builtin: true, name: 'Mi equipo', tool: 'marker', style: { color: '#1f6fe0' } },
  { id: 'b-rival', builtin: true, name: 'Rival', tool: 'marker', style: { color: '#e3241a' } },
  { id: 'b-pass', builtin: true, name: 'Pase', tool: 'arrow', style: { color: '#ffffff', dashed: false, width: 5 } },
  { id: 'b-run', builtin: true, name: 'Desmarque', tool: 'arrow', style: { color: '#ffd400', dashed: true, width: 5 } },
  { id: 'b-dribble', builtin: true, name: 'Conducción', tool: 'dribble', style: { color: '#45e9ad', dashed: false, width: 5 } },
]

// Deja solo lo que es un estilo valido (el almacenamiento puede estar manipulado o venir de otra version)
export function sanitizeStyles(list) {
  if (!Array.isArray(list)) return []
  const out = []
  for (const it of list) {
    if (!it || typeof it !== 'object' || typeof it.tool !== 'string' || !it.tool) continue
    const style = {}
    for (const k of STYLE_KEYS) {
      const v = it.style?.[k]
      if (typeof v === 'number' && Number.isFinite(v)) style[k] = v
      else if (typeof v === 'boolean') style[k] = v
      else if (k === 'color' && typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) style[k] = v
    }
    out.push({ id: String(it.id || `u-${out.length}-${Date.now()}`), name: String(it.name || it.tool).slice(0, 24), tool: it.tool, style })
    if (out.length >= MAX_USER) break
  }
  return out
}

export function loadUserStyles() {
  try { return sanitizeStyles(JSON.parse(localStorage.getItem(KEY) || '[]')) } catch { return [] }
}

export function saveUserStyles(list) {
  try { localStorage.setItem(KEY, JSON.stringify(sanitizeStyles(list))) } catch { /* no se recuerda */ }
}

// Estilo actual -> favorito nuevo
export function makeFavorite(name, tool, style) {
  const picked = {}
  for (const k of STYLE_KEYS) if (style[k] !== undefined) picked[k] = style[k]
  return { id: `u-${Date.now().toString(36)}`, name: String(name).slice(0, 24) || tool, tool, style: picked }
}
