// node --experimental-strip-types test/karaoke-procesado.test.ts
import assert from 'node:assert/strict'
import { avance, esperas, type Trabajo } from '../src/karaoke/procesado.ts'

const t = (clave: string, estado: Trabajo['estado'], progreso = 0): Trabajo => ({ clave, estado, progreso, error: null, dispositivo: null })

// how far along: separating is most of it
assert.equal(avance(t('a', 'pendiente')), 0)
assert.equal(avance(t('a', 'lista')), 1)
assert.ok(Math.abs(avance(t('a', 'separando', 0.5)) - 0.5) < 1e-9)
assert.ok(avance(t('a', 'melodia')) > avance(t('a', 'separando', 0.99)))

// the waits: ready 0, failed null; each one waiting adds its own to the ones before it
const cola = [{ clave: 'a', duracion: 200 }, { clave: 'b', duracion: 100 }, { clave: 'c', duracion: 300 }, { clave: 'd', duracion: 100 }]
const e = esperas(cola, { a: t('a', 'lista'), b: t('b', 'separando', 0.5), c: t('c', 'error') }, 0.2)
assert.equal(e.a, 0)
assert.equal(e.b, 10) // 100 s × 0.2 × half left
assert.equal(e.c, null)
assert.equal(e.d, 30) // after b: 10 + 100 × 0.2
// the one being processed goes first, wherever it is: the ones waiting before it in the queue wait for it
const f = esperas([{ clave: 'x', duracion: 100 }, { clave: 'y', duracion: 200 }], { y: t('y', 'separando', 0.5) }, 0.2)
assert.equal(f.y, 20)
assert.equal(f.x, 40) // after y: 20 + 100 × 0.2
// nothing measured yet: as long as the songs themselves
assert.equal(esperas([{ clave: 'x', duracion: 180 }], {}, null).x, 180)

console.log('karaoke-procesado: ok')
