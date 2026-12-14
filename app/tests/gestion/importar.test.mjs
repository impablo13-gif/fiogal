import test from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { leerCSV, leerXLSX, fecha, aJugadores } from '../../src/gestion/importar.js'

test('CSV con punto y coma, comillas y tildes en la cabecera', () => {
  const [j, mal] = aJugadores(leerCSV('﻿Nombre;Apellidos;Fecha de nacimiento;Club;Posición\r\nAna;"Demo; Uno";3/2/2015;"Club ""A""";Ala\r\nAna;Demo;31/02/2015;;\r\n'))
  assert.deepEqual([j.apellidos, j.nacimiento, j.club, j.posicion, j.errores], ['Demo; Uno', '2015-02-03', 'Club "A"', 'Ala', []])
  assert.deepEqual(mal.errores, ['fecha de nacimiento no válida'])
})

test('xlsx: textos compartidos, celdas vacías y fecha como número de Excel', async () => {
  const z = new JSZip()
  z.file('xl/sharedStrings.xml', '<sst><si><t>Nombre</t></si><si><t>Apellidos</t></si><si><t>Nacimiento</t></si><si><t>Xo&amp;n</t></si></sst>')
  z.file('xl/worksheets/sheet1.xml', '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>' +
    '<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" t="inlineStr"><is><t>Demo</t></is></c><c r="C2"><v>42038</v></c></row></sheetData></worksheet>')
  const [j] = aJugadores(await leerXLSX(await z.generateAsync({ type: 'uint8array' })))
  assert.deepEqual([j.nombre, j.apellidos, j.nacimiento], ['Xo&n', 'Demo', '2015-02-03'])
})

test('repetidos, columnas que faltan y fechas imposibles', () => {
  const cab = ['nombre', 'apellidos', 'nacimiento']
  assert.deepEqual(aJugadores([cab, ['A', 'B', '2015-01-01'], ['á', 'b', '2015-01-01']])[1].errores, ['repetido en el fichero'])
  assert.throws(() => aJugadores([['nombre']]), /Faltan columnas/)
  assert.equal(fecha('2015-13-01'), null)
})
