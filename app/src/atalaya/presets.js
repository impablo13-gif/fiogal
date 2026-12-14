// Plantillas de paneles incluidas: las de TU LongoMatch (extraidas de
// Documents/LongoMatch con scripts/extract-longomatch-templates.mjs: botones,
// colores, segundos antes/despues y grupos de etiquetas) y los paneles por
// defecto de Atalaya.

import lmTemplates from './presets/longomatchTemplates.json'
import { createButton, createGroupField, createPanel, defaultPanels } from './model.js'
import { setPanelManual } from './tagging.js'

export const LONGOMATCH_PRESETS = lmTemplates

// Ajustes de Pablo sobre sus plantillas, aplicados al añadirlas (el JSON extraido de LongoMatch no se toca):
// PABLO# se usa con todos los botones en modo Manual (pulsar para empezar y para terminar) y 2 s de margen antes.
export const PRESET_OVERRIDES = {
  'PABLO#': { manual: true, preRoll: 2 },
}

// Convierte una plantilla de LongoMatch en un panel de Atalaya. Cada grupo de
// etiquetas pasa a ser un grupo de subcategorias del boton, y los botones que
// las tienen son de codificacion rapida (como el menu de subcategorias de
// LongoMatch al pulsar el boton).
export function panelFromPreset(preset) {
  const panel = createPanel(`${preset.source || 'Plantilla'} · ${preset.name}`)
  panel.buttons = preset.buttons.map((b) => ({
    ...createButton({ name: b.name, color: b.color, preRoll: b.preRoll, postRoll: b.postRoll }),
    quick: b.fields.length > 0,
    fields: b.fields.map((f) => createGroupField(f.label, f.options)),
  }))
  const ov = PRESET_OVERRIDES[preset.name]
  return ov?.manual ? setPanelManual(panel, ov.preRoll) : panel
}

export const defaultPanelsPreset = () => defaultPanels()
