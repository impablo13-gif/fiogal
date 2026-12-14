// Lógica pura del calendario: rejillas, días que ocupa un evento, repetición semanal y exportación .ics.
export const isoDia = (d) => new Date(d).toLocaleDateString('sv')
export const local = (d) => new Date(d).toLocaleString('sv').slice(0, 16).replace(' ', 'T') // valor de <input type="datetime-local">
export const sumar = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r }
export const lunes = (d) => { const r = sumar(d, -((new Date(d).getDay() + 6) % 7)); r.setHours(0, 0, 0, 0); return r }
export const semana = (d) => Array.from({ length: 7 }, (_, i) => sumar(lunes(d), i))

export function mesEnSemanas(anio, mes) {
  const semanas = []
  for (let d = lunes(new Date(anio, mes, 1)); !semanas.length || d.getMonth() === mes; d = sumar(d, 7)) semanas.push(semana(d))
  return semanas
}

// Días (AAAA-MM-DD) que ocupa un evento. Terminar a las 00:00 no ocupa ese día.
export function diasDe(e) {
  const fin = e.fin ? new Date(new Date(e.fin).getTime() - 1) : new Date(e.inicio)
  const ultimo = isoDia(fin > new Date(e.inicio) ? fin : e.inicio)
  const dias = [isoDia(e.inicio)]
  for (let i = 1; dias.at(-1) < ultimo && i < 62; i++) dias.push(isoDia(sumar(e.inicio, i)))
  return dias
}

export const MAX_REPETICIONES = 60
// Fechas de inicio semanales desde `inicio` hasta el día `hasta` incluido, a la misma hora local (también al cambiar el horario).
export function repetir(inicio, hasta) {
  const fechas = [new Date(inicio)]
  if (!hasta) return fechas
  for (let i = 1; isoDia(sumar(inicio, 7 * i)) <= hasta; i++) {
    if (i >= MAX_REPETICIONES) throw new Error(`Como mucho ${MAX_REPETICIONES} repeticiones: acorta la fecha final.`)
    fechas.push(sumar(inicio, 7 * i))
  }
  return fechas
}

const esc = (t) => String(t || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const utc = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const enc = new TextEncoder()
// RFC 5545 §3.1: líneas de 75 octetos como mucho, cortadas entre caracteres completos.
function plegar(linea) {
  let out = '', bytes = 0
  for (const c of linea) {
    const b = enc.encode(c).length
    if (bytes + b > 74) { out += '\r\n '; bytes = 1 }
    out += c; bytes += b
  }
  return out
}

export function generarIcs(eventos, ahora = new Date()) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FioGal//Calendario//ES', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:FíoGal']
  for (const e of eventos) {
    L.push('BEGIN:VEVENT', `UID:${e.id}@fiogal`, `DTSTAMP:${utc(ahora)}`, `DTSTART:${utc(e.inicio)}`,
      `DTEND:${utc(e.fin || new Date(new Date(e.inicio).getTime() + 90 * 60000))}`, `SUMMARY:${esc(e.titulo)}`)
    if (e.lugar) L.push(`LOCATION:${esc(e.lugar)}`)
    L.push('END:VEVENT')
  }
  L.push('END:VCALENDAR')
  return L.map(plegar).join('\r\n') + '\r\n'
}
