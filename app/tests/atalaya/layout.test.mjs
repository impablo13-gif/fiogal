import test from 'node:test'
import assert from 'node:assert/strict'
import { LAYOUT_LIMITS, LAYOUT_PRESETS, TAG_SCALE, clampLayout } from '../../src/atalaya/useLayout.js'

const base = { rightW: 380, rightOpen: true, tagsH: 300, tagsOpen: true, timelineOpen: true, focus: false, tagsDock: 'bottom', tagScale: 1, tbCompact: false }

test('los anchos y altos se mantienen en un rango usable aunque se arrastre de mas', () => {
  const l = clampLayout({ ...base, rightW: 5000, tagsH: 5 }, 1600, 900)
  assert.equal(l.rightW, 960) // 60 % del ancho
  assert.equal(l.tagsH, LAYOUT_LIMITS.tagsMin)
  assert.equal(clampLayout({ ...base, rightW: 10 }).rightW, LAYOUT_LIMITS.rightMin)
})

test('el zoom de la botonera queda entre el minimo y el maximo y tolera valores raros', () => {
  assert.equal(clampLayout({ ...base, tagScale: 9 }).tagScale, TAG_SCALE.max)
  assert.equal(clampLayout({ ...base, tagScale: 0.1 }).tagScale, TAG_SCALE.min)
  assert.equal(clampLayout({ ...base, tagScale: 'x' }).tagScale, 1)
  assert.equal(clampLayout({ ...base, tagScale: 1.234 }).tagScale, 1.23)
})

test('el anclaje de la botonera solo puede ser abajo o a la derecha', () => {
  assert.equal(clampLayout({ ...base, tagsDock: 'right' }).tagsDock, 'right')
  assert.equal(clampLayout({ ...base, tagsDock: 'arriba' }).tagsDock, 'bottom')
})

test('las distribuciones predefinidas cambian lo que dicen y no rompen el resto', () => {
  const analizar = clampLayout({ ...base, ...LAYOUT_PRESETS.analizar })
  assert.equal(analizar.tagsDock, 'right')
  assert.equal(analizar.focus, false)
  assert.equal(analizar.timelineOpen, true) // no toca la linea de tiempo
  assert.equal(clampLayout({ ...base, ...LAYOUT_PRESETS.cine }).focus, true)
  const etiquetar = clampLayout({ ...analizar, ...LAYOUT_PRESETS.etiquetar })
  assert.equal(etiquetar.tagsDock, 'bottom')
  assert.equal(etiquetar.tagsOpen, true)
});
