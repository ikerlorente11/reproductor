// node --experimental-strip-types test/karaoke-pulido.test.ts
import assert from 'node:assert/strict'
import { desfaseLetra, entradas, rellenoLinea, silabas } from '../src/karaoke/letra.ts'
import { retrasoDe } from '../src/karaoke/calibracion.ts'
import type { Linea } from '../src/karaoke/actuacion.ts'
import type { Nota } from '../src/karaoke/melodia.ts'

const HOP = 0.01
// a voice that sings 8 phrases of 2.4 s with 1.6 s of silence between them, from second 5
const f0 = new Array(4000).fill(0)
const frases: number[] = []
for (let i = 0; i < 8; i++) {
  const a = 5 + i * 4
  frases.push(a)
  for (let k = Math.round(a / HOP); k < Math.round((a + 2.4) / HOP); k++) f0[k] = 220
}
assert.deepEqual(entradas(f0, HOP).map((t) => Math.round(t * 100) / 100), frases)
// a gap shorter than the silence asked for is not an entry
const corto = [0, 220, 220, 0, 0, 220, 220]
assert.deepEqual(entradas(corto, 0.1, 0.25), [0.1])

// lyrics 0.6 s early, and some sung through (a line in the middle of a phrase), and an empty line
const L = (t: number, text: string): Linea => ({ t, text })
const adelantada = frases.map((t, i) => L(t - 0.6, `frase número ${i}`))
adelantada.splice(3, 0, L(adelantada[2].t + 1.2, 'a mitad de la frase'), L(adelantada[2].t + 3, ''))
assert.equal(desfaseLetra(adelantada, f0, HOP), 0.6)
// lyrics in time: nothing; a little off (0.08 s): not worth it
assert.equal(desfaseLetra(frases.map((t) => L(t, 'en su sitio')), f0, HOP), 0)
assert.equal(desfaseLetra(frases.map((t) => L(t + 0.08, 'casi')), f0, HOP), 0)
// lyrics that fit nothing (another song's): nothing either, nor with too few lines
assert.equal(desfaseLetra([L(1, 'a'), L(2, 'b'), L(3, 'c')], f0, HOP), 0)

// syllables, about
assert.equal(silabas('canción'), 2)
assert.equal(silabas('y'), 1)
assert.equal(silabas('murciélago'), 4)
assert.equal(silabas('—'), 0)

// the line filled as the voice sings it: «hola que tal» from 10 to 14, sung 10–11 and 12–13
const notas: Nota[] = [{ a: 10, b: 11, n: 60 }, { a: 12, b: 13, n: 62 }]
const texto = 'hola que tal'
assert.equal(rellenoLinea(texto, 10, 14, notas, 9), 0)
assert.equal(rellenoLinea(texto, 10, 14, notas, 15), 1)
// the silence holds it: the same from 11 to 12
assert.equal(rellenoLinea(texto, 10, 14, notas, 11), rellenoLinea(texto, 10, 14, notas, 11.9))
// half the voice sung, half the syllables (hola: 2, que: 1, tal: 1 → «hola» done): its characters
assert.equal(Math.round(rellenoLinea(texto, 10, 14, notas, 11) * 100), Math.round((4 / 12) * 100))
// it only goes forward
let antes = 0
for (let t = 10; t <= 14; t += 0.05) { const f = rellenoLinea(texto, 10, 14, notas, t); assert.ok(f >= antes - 1e-9); antes = f }
// no voice in the line: the time goes evenly (still shared by syllables: half of it, «hola»)
assert.equal(Math.round(rellenoLinea(texto, 20, 24, notas, 22) * 100), Math.round((4 / 12) * 100))

// the calibration: each click and the first sound heard after it; the median, a cough aside
const golpes = [1, 1.6, 2.2, 2.8, 3.4, 4.0, 4.6, 5.2]
const oidos = [0.5, 1.12, 1.72, 1.9, 2.33, 2.92, 3.52, 4.12, 4.71, 5.32]
assert.equal(Math.round(retrasoDe(golpes, oidos)! * 1000), 120)
// fewer than half heard: no measure
assert.equal(retrasoDe(golpes, [1.12, 1.72, 2.32]), null)

console.log('karaoke-pulido: ok')
