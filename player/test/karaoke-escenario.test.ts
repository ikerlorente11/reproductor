// node --experimental-strip-types test/karaoke-escenario.test.ts
import assert from 'node:assert/strict'
import { midi, notaEn, notas, plegar, rango, nombreNota } from '../src/karaoke/melodia.ts'
import { avanceLinea, bloques, lineaEn, quienCanta, repartir, rondas, type Linea } from '../src/karaoke/actuacion.ts'

const hz = (n: number) => 440 * 2 ** ((n - 69) / 12)

// ---- the melody ----
assert.equal(Math.round(midi(440)), 69)
assert.ok(isNaN(midi(0)))
assert.equal(nombreNota(60), 'do')
assert.equal(nombreNota(69), 'la')

// a do held 0.5 s, a silence, a mi with vibrato (±30 cents) 0.3 s, a slide too short to count, a sol
const f0: number[] = []
const tramo = (n: number, frames: number, vibrato = 0) => { for (let i = 0; i < frames; i++) f0.push(hz(n + vibrato * Math.sin(i / 2))) }
tramo(60, 50)
for (let i = 0; i < 20; i++) f0.push(0)
tramo(64, 30, 0.3)
tramo(66, 4)
tramo(67, 40)
const ns = notas({ hop: 0.01, f0 })
assert.deepEqual(ns.map((n) => n.n), [60, 64, 67])
assert.ok(Math.abs(ns[0].a - 0) < 0.04 && Math.abs(ns[0].b - 0.5) < 0.04)
assert.ok(Math.abs(ns[1].a - 0.7) < 0.04)
// one silent frame inside a note does not split it
const conHueco = [...Array(30).fill(hz(62)), 0, ...Array(30).fill(hz(62))]
assert.equal(notas({ hop: 0.01, f0: conHueco }).length, 1)

// the note at a time (binary search), with a margin
assert.equal(notaEn(ns, 0.25)?.n, 60)
assert.equal(notaEn(ns, 0.6), null)
assert.equal(notaEn(ns, 0.6, 0.15)?.n, 64)

// the drawing's span: the notes with room, at least an octave and a half
const r = rango(ns)
assert.ok(r.min <= 58 && r.max >= 69 && r.max - r.min >= 18)
assert.deepEqual(rango([]), { min: 52, max: 72 })

// an octave lower or higher is the same note
assert.equal(plegar(48, 60), 60)
assert.equal(plegar(73, 60), 61)
assert.ok(Math.abs(plegar(66.4, 60) - 54.4) < 1e-9)

// ---- the performance ----
const L = (t: number, text: string): Linea => ({ t, text })
const letra: Linea[] = [
  L(10, 'Primera de la estrofa'), L(13, 'segunda'), L(16, 'tercera'),
  L(19, ''), // an empty line: a stanza ends
  L(22, 'Estribillo uno'), L(25, 'estribillo dos'),
  L(40, 'Otra estrofa'), L(43, 'y su final'),
  L(55, 'Estribillo, uno!'), L(58, 'Estribillo dos')
]
assert.deepEqual(bloques(letra), [[0, 1, 2], [4, 5], [6, 7], [8, 9]])
// alternating stanzas, the chorus sung again by both; empty lines by nobody
assert.deepEqual(repartir(letra), [0, 0, 0, -1, 1, 1, 0, 0, 2, 2])
// a long stanza in even blocks
const larga = Array.from({ length: 8 }, (_, i) => L(i * 2, `línea ${i}`))
assert.deepEqual(bloques(larga).map((b) => b.length), [4, 4])

// solo: one round, every sung line
const solo = rondas({ modo: 'solo', cantantes: ['ana'] }, letra)
assert.equal(solo.length, 1)
assert.deepEqual(solo[0].partes[0].lineas, [0, 1, 2, 4, 5, 6, 7, 8, 9])
// duel with one microphone: by turns; with two, at once
const duelo1 = rondas({ modo: 'duelo', cantantes: ['ana', 'luis'] }, letra)
assert.deepEqual(duelo1.map((x) => x.partes.map((p) => p.participante)), [['ana'], ['luis']])
const duelo2 = rondas({ modo: 'duelo', cantantes: ['ana', 'luis'] }, letra, [{ deviceId: 'a', channel: 0 }, { deviceId: 'a', channel: 1 }])
assert.equal(duelo2.length, 1)
assert.deepEqual(duelo2[0].partes.map((p) => p.micro.channel), [0, 1])
// duet: one round, the lines shared
const dueto = rondas({ modo: 'dueto', cantantes: ['ana', 'luis'] }, letra)
assert.equal(dueto.length, 1)
assert.deepEqual(dueto[0].partes[0].lineas, [0, 1, 2, 6, 7, 8, 9])
assert.deepEqual(dueto[0].partes[1].lineas, [4, 5, 8, 9])
assert.deepEqual(quienCanta(dueto[0], 8), ['ana', 'luis'])
assert.deepEqual(quienCanta(dueto[0], 3), [])

// the line sounding, and how far into it
assert.equal(lineaEn(letra, 5), -1)
assert.equal(lineaEn(letra, 10), 0)
assert.equal(lineaEn(letra, 24.9), 4)
assert.equal(lineaEn(letra, 999), 9)
assert.equal(avanceLinea(letra, 0, 11.5), 0.5)
assert.equal(avanceLinea(letra, 6, 50), 1) // at most 6 s
assert.equal(avanceLinea(letra, 9, 60, 62), 0.5) // the last one, up to the song's end

// lyrics without times: spread over the song, marked so
const { lineasDe } = await import('../src/karaoke/escenario.ts')
const aprox = lineasDe({ texto: 'a\n\nb\nc\nd' }, 100)
assert.equal(aprox.aproximada, true)
assert.deepEqual(aprox.lineas.map((l) => [Math.round(l.t), l.text]), [[8, 'a'], [29, 'b'], [50, 'c'], [71, 'd']])
assert.deepEqual(lineasDe({ lineas: letra }, 100), { lineas: letra, aproximada: false })
assert.deepEqual(lineasDe({ texto: null }, 100), { lineas: [], aproximada: false })

// the duet's notes: each part its lines' (the chorus, and lines nobody has, both)
const { notasDeParte } = await import('../src/karaoke/escenario.ts')
const nd = [{ a: 10.5, b: 11, n: 60 }, { a: 22.5, b: 23, n: 62 }, { a: 41, b: 42, n: 64 }, { a: 56, b: 57, n: 65 }, { a: 19.5, b: 20, n: 60 }].sort((x, y) => x.a - y.a)
const r0 = dueto[0]
assert.deepEqual(notasDeParte(nd, letra, r0, r0.partes[0]).map((i) => nd[i].n), [60, 60, 64, 65]) // stanza 1, the empty line (nobody's), stanza 3, chorus
assert.deepEqual(notasDeParte(nd, letra, r0, r0.partes[1]).map((i) => nd[i].n), [60, 62, 65])
assert.equal(notasDeParte(nd, letra, solo[0], solo[0].partes[0]).length, nd.length)

console.log('karaoke-escenario: ok')
