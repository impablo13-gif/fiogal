import {
  ArrowRightToLine, ArrowUpRight, Circle, Eraser, Hand, CornerUpRight, Crosshair, Flashlight, Hexagon, Minus, MousePointer2, PenLine,
  Route, Ruler, Search, Waves, Spline, Square, Target, Timer, Type, User, Waypoints, X,
} from 'lucide-react'

// Herramientas de la telestracion, agrupadas como en la barra. `type` = tipo de figura que crea
// (la flecha curva es una flecha con style.curved).
export const TOOL_GROUPS = [
  { id: 'edit', tools: [
    { id: 'select', label: 'Seleccionar / mover', key: 'v', icon: MousePointer2 },
    { id: 'pan', label: 'Mano: desplazar el vídeo con zoom (también con el botón central del ratón)', key: 'n', icon: Hand },
    { id: 'erase', label: 'Goma: clic sobre un dibujo para borrarlo', key: 'q', icon: Eraser },
  ] },
  { id: 'lines', tools: [
    { id: 'free', type: 'free', label: 'Trazo libre', key: 'f', icon: PenLine },
    { id: 'line', type: 'line', label: 'Línea', key: 'l', icon: Minus },
    { id: 'arrow', type: 'arrow', label: 'Flecha', key: 'a', icon: ArrowUpRight },
    { id: 'carrow', type: 'arrow', label: 'Flecha curva', key: 'w', icon: CornerUpRight },
    { id: 'dribble', type: 'dribble', label: 'Conducción / regate (línea ondulada)', key: 'd', icon: Waves },
    { id: 'block', type: 'block', label: 'Bloqueo o pantalla (línea con barra al final)', key: 'b', icon: ArrowRightToLine },
    { id: 'chain', type: 'chain', label: 'Línea de bloque (une jugadores; doble clic o Intro para acabar)', key: 'h', icon: Route },
    { id: 'offside', type: 'offside', label: 'Línea de fuera de juego (recta que cruza todo el campo)', key: 'o', icon: Ruler },
  ] },
  { id: 'players', tools: [
    { id: 'target', type: 'target', label: 'Aro de jugador (en el suelo)', key: 'g', icon: Target },
    { id: 'marker', type: 'marker', label: 'Dorsal sobre el jugador', key: 'm', icon: User },
    { id: 'circle', type: 'circle', label: 'Círculo', key: 'c', icon: Circle },
    { id: 'cross', type: 'cross', label: 'Cruz', key: 'x', icon: X },
  ] },
  { id: 'zones', tools: [
    { id: 'rect', type: 'rect', label: 'Zona rectangular', key: 'r', icon: Square },
    { id: 'polygon', type: 'polygon', label: 'Zona polígono (doble clic o Intro para cerrar)', key: 'p', icon: Hexagon },
    { id: 'ellipse', type: 'ellipse', label: 'Elipse', key: 'e', icon: Spline },
    { id: 'cone', type: 'cone', label: 'Cono de visión', key: 'k', icon: Waypoints },
  ] },
  { id: 'focus', tools: [
    { id: 'spotlight', type: 'spotlight', label: 'Foco (oscurece todo menos el jugador)', key: 's', icon: Flashlight },
    { id: 'magnifier', type: 'magnifier', label: 'Lupa', key: 'z', icon: Search },
    { id: 'text', type: 'text', label: 'Texto', key: 't', icon: Type },
    { id: 'timer', type: 'timer', label: 'Cronómetro', key: 'j', icon: Timer },
  ] },
]

export const TOOLS = TOOL_GROUPS.flatMap((g) => g.tools)
export const TOOL_LABEL = Object.fromEntries(TOOLS.map((t) => [t.id, t.label.replace(/ \(.*\)$/, '')]))
// Nombre legible de un TIPO de figura (para listas)
export const TYPE_LABEL = {
  free: 'Trazo libre', line: 'Línea', arrow: 'Flecha', dribble: 'Conducción', block: 'Bloqueo', chain: 'Línea de bloque', offside: 'Fuera de juego', target: 'Aro de jugador',
  marker: 'Dorsal', circle: 'Círculo', cross: 'Cruz', rect: 'Zona rectangular', polygon: 'Zona polígono', ellipse: 'Elipse',
  cone: 'Cono de visión', spotlight: 'Foco', magnifier: 'Lupa', text: 'Texto', timer: 'Cronómetro',
}
export const typeOfTool = (id) => TOOLS.find((t) => t.id === id)?.type || id

// Atajos de color en modo dibujo (teclas 1-8)
export const PALETTE = ['#ffd400', '#e3241a', '#45e9ad', '#1f6fe0', '#ffffff', '#ff8a3d', '#e91e8c', '#111111']
export const DURATIONS = [
  { s: 2, label: '2 s' }, { s: 4, label: '4 s' }, { s: 8, label: '8 s' }, { s: 15, label: '15 s' }, { s: Infinity, label: 'Hasta el final' },
]
export const WIDTHS = [{ w: 3, label: 'Fino' }, { w: 5, label: 'Medio' }, { w: 9, label: 'Grueso' }]
export { Crosshair }
