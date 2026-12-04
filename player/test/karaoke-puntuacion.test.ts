// node --experimental-strip-types test/karaoke-puntuacion.test.ts
import assert from 'node:assert/strict'
import { Marcador, afinado, comentario, distancia, estrellas, evaluarNota, multiplicador, nivel } from '../src/karaoke/puntuacion.ts'
import type { Nota } from '../src/karaoke/melodia.ts'

const HOP = 0.01
// a melody of 32 notes of 0.5 s with 0.2 s between them, in 4 lines of 8
const notas: Nota[] = Array.from({ length: 32 }, (_, i) => ({ a: 1 + i * 0.7, b: 1 + i * 0.7 + 0.5, n: 60 + (i % 5) }))
const lineas = notas.map((_, i) => Math.floor(i / 8))
const frames = Math.ceil((notas[31].b + 1) / HOP)
const tono = new Float64Array(frames).fill(NaN)
for (const n of notas) for (let k = Math.round(n.a / HOP); k < Math.round(n.b / HOP); k++) tono[k] = n.n
/** a singer: per note, a shift (semitones), a delay (s), how much of it, a wobble (cents) */
function cantante(f: (i: number) => { desvio?: number; retraso?: number; parte?: number; temblor?: number; calla?: boolean }) {
  const v = new Float64Array(frames).fill(NaN)
  notas.forEach((n, i) => {
    const o = f(i)
    if (o.calla) return
    const a = n.a + (o.retraso || 0)
    const b = a + (n.b - n.a) * (o.parte ?? 1)
    for (let k = Math.round(a / HOP); k < Math.round(b / HOP); k++) v[k] = n.n + (o.desvio || 0) + ((o.temblor || 0) / 100) * Math.sin(k * 0.9)
  })
  return v
}
const puntua = (v: Float64Array) => new Marcador(notas, lineas, tono, HOP).resultado(v)

// the measures
assert.equal(distancia(60, 60), 0)
assert.equal(distancia(48, 60), 0) // an octave down: the same note
assert.equal(Math.round(distancia(60.5, 60)), 50)
assert.equal(Math.round(distancia(71, 60)), 100) // a semitone below the next octave
assert.equal(afinado(30), 1)
assert.equal(afinado(150), 0)
assert.equal(multiplicador(0), 1)
assert.equal(multiplicador(8), 2)
assert.equal(multiplicador(100), 4)

// singing it perfectly: 10 000, five stars; an octave down, the same; slightly off (25 cents), the same
const perfecto = puntua(cantante(() => ({})))
assert.equal(perfecto.puntos, 10000)
assert.equal(perfecto.estrellas, 5)
assert.equal(perfecto.perfectas, 32)
assert.equal(perfecto.comboMax, 32)
assert.equal(puntua(cantante(() => ({ desvio: -12 }))).puntos, 10000)
{ const r = puntua(cantante(() => ({ desvio: 0.25 }))); assert.ok(r.puntos >= 9900, JSON.stringify(r)) }

// silence: nothing; the micro hardly heard you
const nada = puntua(cantante(() => ({ calla: true })))
assert.equal(nada.puntos, 0)
assert.match(nada.comentario, /micro/)

// a semitone off all along: little tuning, much less score
const desafinado = puntua(cantante(() => ({ desvio: 1 })))
assert.ok(desafinado.afinacion < 0.6 && desafinado.puntos < 6000, JSON.stringify(desafinado))
// late always by 0.15 s (the speakers' delay, left after calibrating): the song's shift is found, nothing is lost
const constante = puntua(cantante(() => ({ retraso: 0.15 })))
assert.ok(constante.puntos >= 9500, JSON.stringify(constante))
// coming in at random, up to 0.3 s late: that is the rhythm
const tarde = puntua(cantante((i) => ({ retraso: [0, 0.35, 0, 0.35, 0.05][i % 5] })))
assert.ok(tarde.ritmo < 0.85 && tarde.afinacion > 0.85 && tarde.puntos < perfecto.puntos, JSON.stringify(tarde))
// wobbling by ±80 cents: less steady
const temblon = puntua(cantante(() => ({ temblor: 80 })))
assert.ok(temblon.constancia < 0.6, JSON.stringify(temblon))
// a vibrato of ±20 cents is singing well
assert.ok(puntua(cantante(() => ({ temblor: 20 }))).puntos >= 9500)
// half of every note: half the coverage
const mitad = puntua(cantante(() => ({ parte: 0.5 })))
assert.ok(Math.abs(mitad.cobertura - 0.5) < 0.05 && mitad.puntos < 8000)
// what to work on: the weakest
assert.match(comentario(tarde), /Entra justo/, JSON.stringify(tarde))
assert.match(comentario(temblon), /Aguanta/, JSON.stringify(temblon))

// the run: missing every 8th note keeps the multiplier from climbing, and costs more than the notes alone
const fallaCada8 = puntua(cantante((i) => ({ calla: i % 8 === 7 })))
assert.equal(fallaCada8.comboMax, 7)
const sinMulti = Math.round(10000 * (28 / 32))
assert.ok(fallaCada8.puntos < sinMulti, `${fallaCada8.puntos} < ${sinMulti}`)

// half the song sung perfectly (every other line): close to half the points, not a quarter
const media = puntua(cantante((i) => ({ calla: lineas[i] % 2 === 1 })))
assert.ok(media.puntos >= 4000 && media.puntos <= 5000, JSON.stringify(media))
assert.match(media.comentario, /sin cantar/)
assert.ok(media.ritmo > 0.9) // what was sung, was on time

// as the song goes: notes, then the line as a whole
const m = new Marcador(notas, lineas, tono, HOP)
const v = cantante((i) => ({ calla: i === 2 }))
assert.deepEqual(m.evaluar(v, 0.5), [])
const ev = m.evaluar(v, notas[7].b)
assert.equal(ev.filter((e) => e.tipo === 'nota').length, 8)
const linea = ev.find((e) => e.tipo === 'linea')
assert.ok(linea && linea.tipo === 'linea' && linea.linea === 0 && linea.nivel === 'genial', JSON.stringify(linea))
assert.equal(m.racha, 5) // broken at the third note
assert.ok(m.puntos > 0 && m.puntos < 2500)
assert.equal(nivel(0.95), 'perfecto')
assert.equal(nivel(0.1), 'fallo')
assert.deepEqual([9000, 7500, 6000, 4000, 2000, 1999].map(estrellas), [5, 4, 3, 2, 1, 0])

// a note bound to the one before: no start to hear, singing all of it is the rhythm
const ligadas: Nota[] = [{ a: 0, b: 0.5, n: 60 }, { a: 0.5, b: 1, n: 62 }]
const t2 = new Float64Array(100).fill(NaN), v2 = new Float64Array(100).fill(NaN)
for (let k = 0; k < 100; k++) { t2[k] = k < 50 ? 60 : 62; v2[k] = k < 50 ? 60 : 62 }
assert.equal(evaluarNota(ligadas[1], t2, v2, HOP, 0.5).ritmo, 1)

console.log('karaoke-puntuacion: ok')
