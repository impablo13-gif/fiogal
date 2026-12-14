import { useCallback, useState } from 'react'

// Distribucion de la interfaz (anchos/altos y paneles plegados). Se recuerda en el navegador.
const KEY = 'atalaya.layout.v1'
export const LAYOUT_LIMITS = { rightMin: 280, tagsMin: 110 }
export const TAG_SCALE = { min: 0.6, max: 1.8 }
const DEFAULTS = {
  rightW: 460, rightOpen: true, tagsH: 260, tagsOpen: true, timelineOpen: true, focus: false,
  tagsDock: 'right', // 'bottom' = botonera bajo el video; 'right' = botonera en el panel derecho (el video ocupa todo el alto)
  tagScale: 1, // zoom de la botonera
  tbCompact: false, // barra de dibujo plegada a una sola fila
}

// Distribuciones predefinidas (un clic): se aplican encima de la distribucion actual
export const LAYOUT_PRESETS = {
  etiquetar: { rightOpen: true, tagsOpen: true, tagsDock: 'bottom', tagsH: 250, rightW: 360, focus: false },
  analizar: { rightOpen: true, tagsDock: 'right', rightW: 460, focus: false },
  cine: { focus: true },
}

export function clampLayout(l, vw = 1600, vh = 900) {
  return {
    ...l,
    rightW: Math.round(Math.min(Math.max(l.rightW, LAYOUT_LIMITS.rightMin), Math.max(LAYOUT_LIMITS.rightMin, vw * 0.6))),
    tagsH: Math.round(Math.min(Math.max(l.tagsH, LAYOUT_LIMITS.tagsMin), Math.max(LAYOUT_LIMITS.tagsMin, vh * 0.75))),
    tagScale: Math.round(Math.min(TAG_SCALE.max, Math.max(TAG_SCALE.min, Number(l.tagScale) || 1)) * 100) / 100,
    tagsDock: l.tagsDock === 'right' ? 'right' : 'bottom',
  }
}

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (raw && typeof raw === 'object') return { ...DEFAULTS, ...raw, focus: false } // el modo "vídeo grande" no se recuerda
  } catch { /* sin almacenamiento */ }
  return { ...DEFAULTS }
}

export function useLayout() {
  const [layout, setLayout] = useState(load)
  const update = useCallback((patch) => {
    setLayout((prev) => {
      const next = clampLayout({ ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) }, window.innerWidth, window.innerHeight)
      try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* no se recuerda */ }
      return next
    })
  }, [])
  const reset = useCallback(() => update({ ...DEFAULTS, focus: false }), [update])
  return [layout, update, reset]
}
