// Zoom y desplazamiento de la VISTA del video (para dibujar con detalle). Es solo una
// transformacion visual (translate + scale) del contenedor que lleva el video y la capa de
// dibujo: las anotaciones siguen en coordenadas normalizadas del fotograma, asi que no cambian
// ni se descuadran, y la exportacion no depende del zoom.
//
// view = { z, x, y }: factor de zoom y desplazamiento en pixeles del contenedor (esquina sup. izq.).

export const ZOOM_MIN = 1
export const ZOOM_MAX = 6
export const NO_ZOOM = { z: 1, x: 0, y: 0 }

// Mantiene el contenido cubriendo todo el contenedor (sin huecos) y el zoom en su rango.
export function clampView(view, W, H) {
  const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, view.z))
  if (z <= ZOOM_MIN + 1e-9) return { ...NO_ZOOM }
  return {
    z,
    x: Math.min(0, Math.max(W - W * z, view.x)),
    y: Math.min(0, Math.max(H - H * z, view.y)),
  }
}

// Multiplica el zoom por `factor` dejando fijo el punto (px, py) del contenedor bajo el cursor.
export function zoomAt(view, factor, px, py, W, H) {
  const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, view.z * factor))
  const k = z / view.z
  return clampView({ z, x: px - (px - view.x) * k, y: py - (py - view.y) * k }, W, H)
}

export function panBy(view, dx, dy, W, H) {
  return clampView({ ...view, x: view.x + dx, y: view.y + dy }, W, H)
}

// Punto del contenedor (sin zoom) que corresponde a un punto de pantalla del contenedor con zoom
export function toContent(view, sx, sy) {
  return { x: (sx - view.x) / view.z, y: (sy - view.y) / view.z }
}

export const isZoomed = (view) => view.z > 1 + 1e-6
