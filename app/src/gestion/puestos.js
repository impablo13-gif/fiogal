export const PUESTOS = ['Portero', 'Cierre', 'Ala', 'Pívot']
// Cuántos jugadores hay por posición en una selección y cuántos tienen seguimiento abierto (con estado y no histórico).
export function cobertura(jugadores, seleccion) {
  const puestoDe = (j) => j.demarcacion_principal || 'Sin posición'
  const de = jugadores.filter((j) => j.seleccion === seleccion)
  const otros = [...new Set(de.map(puestoDe))].filter((p) => !PUESTOS.includes(p)).sort()
  return [...PUESTOS, ...otros].map((puesto) => {
    const lista = de.filter((j) => puestoDe(j) === puesto)
    return { puesto, lista, seguidos: lista.filter((j) => j.estado && j.estado !== 'historico').length }
  })
}
