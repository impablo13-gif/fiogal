import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cobertura } from '../../src/gestion/puestos.js'

test('cobertura por puesto: cuenta solo la selección y el seguimiento abierto', () => {
  const j = (seleccion, demarcacion_principal, estado) => ({ seleccion, demarcacion_principal, estado })
  const r = cobertura([j('sub14', 'Ala', 'evaluado'), j('sub14', 'Ala', 'historico'), j('sub14', 'Ala', null), j('sub12', 'Cierre', 'evaluado'), j('sub14', null, null)], 'sub14')
  assert.deepEqual(r.map((f) => [f.puesto, f.lista.length, f.seguidos]), [['Portero', 0, 0], ['Cierre', 0, 0], ['Ala', 3, 1], ['Pívot', 0, 0], ['Sin posición', 1, 0]])
})
