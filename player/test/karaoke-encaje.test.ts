// node --experimental-strip-types test/karaoke-encaje.test.ts
import assert from 'node:assert/strict'
import { emparejar, encajar, parecido, repartirEnFrases } from '../src/karaoke/encaje.ts'
import { barrasDeLetra, rellenoPalabras } from '../src/karaoke/letra.ts'
import type { Linea } from '../src/karaoke/actuacion.ts'
import { Mesa } from '../src/karaoke/mesa.ts'
import { KaraokeProcesado, type Trabajo } from '../src/karaoke/procesado.ts'

// ---- words alike, and paired in order ----
assert.equal(parecido('mozas', 'mozas'), 1)
assert.ok(parecido('mozas', 'mozars') > 0.6)
assert.equal(parecido('mozas', 'tractor'), 0)
assert.deepEqual(emparejar(['tengo', 'un', 'tractor'], ['oye', 'tengo', 'un', 'tractor']), [1, 2, 3])
// a loose «de» early does not take the place of the one in its phrase
assert.deepEqual(emparejar(['de', 'buena', 'familia'], ['de', 'nada', 'chico', 'de', 'buena', 'familia']), [3, 4, 5])

// ---- the lyrics' right words, with the times heard ----
const HOP = 0.01
const f0 = new Float32Array(4000)
const voz = (a: number, b: number) => f0.fill(200, Math.round(a / HOP), Math.round(b / HOP))
const oida = (t: number, texto: string): Linea => {
  const ws = texto.split(' ')
  voz(t, t + ws.length * 0.5)
  return { t, e: t + ws.length * 0.5, text: texto, palabras: ws.map((w, i) => ({ t: t + i * 0.5, e: t + i * 0.5 + 0.45, w })) }
}
voz(1, 3); voz(4, 6)
const heard = [oida(10, 'la ramona es la más gorda de las mozars'), oida(16, 'ramona te quiero'), oida(20, 'y cuando se acuesta tiembla el suelo'), oida(25, 'ramona te quiero')]
const texto = ['Pa papa pa', 'Pa papa pa', 'La Ramona es la más gorda de las mozas', 'Ramona te quiero', 'Y cuando se acuesta tiembla el suelo', 'Ramona te quiero']
const e = encajar(texto.map((text) => ({ t: 0, text })), false, heard, f0, HOP)!
assert.equal(e.origen, 'publicada')
assert.deepEqual(e.lineas.map((l) => l.text), texto)
assert.deepEqual(e.lineas.map((l) => Math.round(l.t)), [1, 4, 10, 16, 20, 25])
for (const l of e.lineas) assert.equal(l.palabras!.map((p) => p.w).join(' '), l.text)
// with times from another edition (9 s early): the same places
const otra = encajar(texto.map((text, i) => ({ t: [0, 0, 1, 7, 11, 16][i], text })), true, heard, f0, HOP)!
assert.deepEqual(otra.lineas.slice(2).map((l) => Math.round(l.t)), [10, 16, 20, 25])
// a refrain written more times than it is sung: the ones left over are not squeezed in
const demas = encajar([...texto, 'Ramona te quiero', 'Ramona te quiero'].map((text) => ({ t: 0, text })), false, heard, f0, HOP)!
assert.ok(demas.lineas.every((l) => l.e! - l.t > 0.3))
assert.ok(demas.lineas.every((l, i) => !i || l.t >= demas.lineas[i - 1].e! - 0.011))
// another song's lyrics: what was heard; and nothing heard, nothing to say
const mala = encajar([{ t: 0, text: 'Never gonna give you up' }, { t: 0, text: 'Never gonna let you down' }], false, heard, f0, HOP)!
assert.equal(mala.origen, 'oida')
assert.equal(mala.lineas.length, 4)
assert.equal(encajar([], false, heard, f0, HOP)!.origen, 'oida')
assert.equal(encajar(texto.map((text) => ({ t: 0, text })), false, [], f0, HOP), null)

// lines without words heard: a phrase each; with fewer phrases, they share them; without voice, nowhere
assert.deepEqual(repartirEnFrases([4, 4], [[1, 3], [4, 6]]), [[1, 3], [4, 6]])
assert.equal(Math.round(repartirEnFrases([4, 4], [[1, 5]])![1][0] * 100), 300)
assert.equal(repartirEnFrases([4], []), null)

// ---- the bars: only with words, about one a syllable, never across a jump ----
const linea = heard[1]   // «ramona te quiero», 16 to 17.5: seven syllables at most
const trozos = Array.from({ length: 15 }, (_, i) => ({ a: 16 + i * 0.1, b: 16.09 + i * 0.1, n: 60 + (i % 2) }))
const barras = barrasDeLetra([{ a: 12, b: 13, n: 60 }, ...trozos, { a: 30, b: 34, n: 50 }], [linea])
assert.ok(barras.length >= 1 && barras.length <= 7 && barras[0].a === 16)
assert.equal(barrasDeLetra([{ a: 16, b: 16.4, n: 60 }, { a: 16.4, b: 16.9, n: 67 }], [linea]).length, 2)

// the filling, by the words' times: held between them
assert.equal(rellenoPalabras(linea, 15), 0)
assert.equal(rellenoPalabras(linea, 18), 1)
assert.equal(rellenoPalabras(linea, 16.47), 7 / 16)

// ---- the table: each song separated is listened to, once, and its lyrics fitted ----
{
  let avisar: (t: Trabajo) => void = () => {}
  let hecha = false
  const pedidas: string[] = []
  const w = (clave: string, estado: Trabajo['estado']): Trabajo => ({ clave, estado, progreso: 1, error: null, dispositivo: null })
  const backend: any = {
    status: async () => ({ installed: 'karaoke-v0.2.2', info: null, cache: {}, velocidad: 1, procesando: null }),
    onInstallProgress: () => () => {}, onTrabajo: () => () => {}, estados: async () => [],
    setCola: async (ps: any[]) => ps.map((p) => w(p.clave, 'lista')),
    cancion: async () => ({ melodia: 'data:application/json,' + JSON.stringify({ hop: HOP, f0: [...f0] }), meta: {} }),
    letras: {
      estado: async () => ({ puede: true, modelo: true }), generar: async (p: any) => { pedidas.push(p.clave); return w(p.clave, 'pendiente') },
      cancelar: async () => {}, resultado: async () => (hecha ? { idioma: 'es', modelo: 'x', lineas: heard } : null), onTrabajo: (fn: any) => { const antes = avisar; avisar = (t) => { antes(t); fn(t) }; return () => {} }
    }
  }
  const espera = () => new Promise((r) => setTimeout(r, 60))
  const cancion = (key: string): any => ({ key, path: '', title: key, artist: 'x', album: '', cover: null, duration: 40 })
  const mesa = new Mesa(new KaraokeProcesado(backend), { url: async () => 'u', almacen: { get: () => null, set: () => {} },
    letra: async (c) => (c.key === 'nadie' ? { synced: null, plain: null } : { synced: null, plain: texto.join('\n') }) })
  const yo = mesa.crear('Iker')
  const forma = { modo: 'solo' as const, cantantes: [yo.id], voz: false, diversion: false }
  const id = mesa.anadir(cancion('a'), forma).id
  await espera()
  assert.deepEqual(pedidas, ['a'])
  assert.ok(mesa.porEncajar(mesa.turno(id)))
  hecha = true
  avisar(w('a', 'lista'))
  await espera()
  assert.equal(mesa.turno(id)!.encaje, 'hecho')
  assert.equal(Math.round(mesa.turno(id)!.lineas![2].t), 10)
  // a song nobody has lyrics for: the ones heard, without listening again
  const id2 = mesa.anadir(cancion('nadie'), forma).id
  await espera()
  assert.equal(mesa.turno(id2)!.encaje, 'oida')
  assert.equal(mesa.turno(id2)!.lineas!.length, 4)
  assert.deepEqual(pedidas, ['a'])
  // it fails: sung with its lyrics as they came, not waited for
  hecha = false
  const id3 = mesa.anadir(cancion('c'), forma).id
  await espera()
  avisar(w('c', 'error'))
  await espera()
  assert.equal(mesa.turno(id3)!.encaje, 'no')
  // and the search says it before choosing
  mesa.mirarSiTienen([cancion('nadie'), cancion('a')])
  await espera()
  assert.equal(mesa.etiquetaLetra('a')!.text, 'Con letra')
  assert.equal(mesa.etiquetaLetra('nadie')!.text, 'Sin letra publicada')
}
console.log('karaoke-encaje: ok')
process.exit(0)
