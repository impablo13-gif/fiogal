// Copia de seguridad de un analisis (sin el archivo de video, que es enorme y
// ya esta en el equipo del usuario): etiquetas, jugadas, jugadores, dibujos y
// sincronizacion con NPA STATS. Sirve para no perder trabajo si el navegador
// borra su almacenamiento y para mover un analisis a otro equipo.

import { normalizeProject, uid } from './model.js'

export const BACKUP_FORMAT = 'longonoia-proyecto'

export function buildProjectBackup(project) {
  return {
    formato: BACKUP_FORMAT,
    version: 1,
    creada: new Date().toISOString(),
    proyecto: project,
  }
}

// Valida y devuelve un proyecto nuevo (id nuevo, para no pisar uno existente).
export function parseProjectBackup(text) {
  let json
  try {
    json = JSON.parse(text)
  } catch {
    throw new Error('El archivo no es un JSON válido.')
  }
  if (json?.formato !== BACKUP_FORMAT || !json.proyecto) {
    throw new Error('No es una copia de un análisis de Atalaya (formato "longonoia-proyecto").')
  }
  const p = json.proyecto
  if (!Array.isArray(p.panels) || !Array.isArray(p.events)) {
    throw new Error('La copia está incompleta: faltan paneles o jugadas.')
  }
  if (p.events.some((e) => typeof e.time !== 'number' || !Number.isFinite(e.time))) {
    throw new Error('La copia contiene jugadas con tiempos no válidos.')
  }
  return normalizeProject({ ...p, id: uid(), name: `${p.name || 'Análisis'} (importado)`, createdAt: Date.now() })
}
