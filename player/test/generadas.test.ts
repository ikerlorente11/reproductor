// node --experimental-strip-types test/generadas.test.ts
import assert from 'node:assert/strict'
import { aLyrics, corregida, deMotor, juntar, mezclar, nameKey, partir, unir, type AlmacenLetras, type LetraGuardada } from '../src/lib/generadas.ts'
import type { Api, Lyrics } from '../src/lib/api.ts'
import type { Song } from '../src/lib/library.ts'

// the same song by name, whatever its accents, case or spaces (the server's song_key without Deezer's id)
assert.equal(nameKey('Sons of  Aguirre', 'Canción Única'), 'name:sons of aguirre|cancion unica')

const song = { key: 'Música/x.mp3', path: 'Música/x.mp3', title: 'Canción Única', artist: 'Sons of Aguirre', album: '', cover: null, duration: 200 } as Song
const motor = { idioma: 'es', modelo: 'faster-whisper-large-v3-turbo', lineas: [
  { t: 1, e: 3, text: 'Hola que tal', palabras: [{ t: 1, e: 1.5, w: 'Hola' }, { t: 1.6, e: 2, w: 'que' }, { t: 2.2, e: 3, w: 'tal' }] },
  { t: 5, e: 7, text: 'Adiós' }
] }
const g = deMotor(song, motor)
assert.equal(g.clave, nameKey(song.artist, song.title))
assert.equal(g.edited, false)
assert.equal(g.subida, false)

// a line cut where the caret is: with its words, the second half starts at its first word
const [a, b] = partir(g.lines[0], 'Hola '.length)!
assert.deepEqual([a.text, a.t, a.e, b.text, b.t, b.e], ['Hola', 1, 1.6, 'que tal', 1.6, 3])
assert.equal(a.palabras!.length, 1)
assert.equal(b.palabras!.length, 2)
// without words, at the share of the letters; nothing to cut at either end
const [c, d] = partir({ t: 10, e: 20, text: 'abcdeabcde' }, 5)!
assert.deepEqual([c.e, d.t], [15, 15])
assert.equal(partir(g.lines[0], 0), null)
// two lines made one
const u = unir(a, b)
assert.deepEqual([u.text, u.t, u.e, u.palabras!.length], ['Hola que tal', 1, 3, 3])
// the second's capital was the line's: lower in the middle of a sentence, kept after a full stop or for «I»
assert.equal(unir({ t: 0, e: 1, text: 'todo lo que había' }, { t: 1, e: 2, text: 'En realidad' }).text, 'todo lo que había en realidad')
assert.equal(unir({ t: 0, e: 1, text: 'Se acabó.' }, { t: 1, e: 2, text: 'Luego' }).text, 'Se acabó. Luego')
assert.equal(unir({ t: 0, e: 1, text: 'and then' }, { t: 1, e: 2, text: "I can't" }).text, "and then I can't")

// corrected by hand: empty lines go, the times stay, newer than before, not on the server yet
const c2 = corregida({ ...g, subida: true }, [{ ...g.lines[1], text: '  Adiós   amor ' }, { t: 1, e: 3, text: 'Hola qué tal' }, { t: 4, e: 4.5, text: '  ' }])
assert.deepEqual(c2.lines.map((l) => [l.t, l.text]), [[1, 'Hola qué tal'], [5, 'Adiós amor']])
assert.ok(c2.edited && !c2.subida && c2.updated > g.updated)

// ---- written again over lyrics corrected by hand: what was corrected or taken away stays so ----
const nueva = deMotor(song, { idioma: 'es', modelo: 'm', lineas: [
  { t: 1, e: 3, text: 'Hola que tal' },          // where a corrected line is: the corrected one stays
  { t: 5, e: 7, text: 'Adiós de nuevo' },        // where one was taken away: does not come back
  { t: 10, e: 12, text: 'Algo nuevo' },          // where there was nothing: comes in
  { t: 14, e: 16, text: 'Otra vez sin tocar' }   // not corrected: the new one
] })
const corregidaAntes = corregida(g, [{ t: 1, e: 3, text: 'Hola, ¿qué tal?', fija: true }, { t: 14, e: 16, text: 'Vieja' }], [{ t: 5, e: 7 }])
assert.deepEqual(corregidaAntes.quitadas, [{ t: 5, e: 7 }])
const mezcla = mezclar(corregidaAntes, nueva)
assert.deepEqual(mezcla.lines.map((l) => l.text), ['Hola, ¿qué tal?', 'Algo nuevo', 'Otra vez sin tocar'])
assert.ok(mezcla.edited && mezcla.lines[0].fija)
assert.deepEqual(mezcla.quitadas, [{ t: 5, e: 7 }])
// two new lines inside one joined by hand: both go; without corrections, the new lyrics as they are
const unida = corregida(g, [{ t: 1, e: 7, text: 'Todo junto', fija: true }])
assert.deepEqual(mezclar(unida, nueva).lines.map((l) => l.text), ['Todo junto', 'Algo nuevo', 'Otra vez sin tocar'])
assert.equal(mezclar(g, nueva), nueva)
assert.equal(mezclar(null, nueva), nueva)
// corrected before lines were marked: the lines without word times are the corrected ones
const vieja = { ...deMotor(song, { idioma: 'es', modelo: 'm', lineas: [
  { t: 1, e: 3, text: 'Hola que tal', palabras: [{ t: 1, e: 3, w: 'Hola que tal' }] },
  { t: 14, e: 16, text: 'Corregida a mano' }] }), edited: true }
assert.deepEqual(mezclar(vieja, nueva).lines.map((l) => l.text), ['Hola que tal', 'Adiós de nuevo', 'Algo nuevo', 'Corregida a mano'])
assert.equal(mezclar({ ...vieja, edited: false }, nueva), nueva)
// a line emptied in the editor counts as taken away
assert.deepEqual(corregida(g, [{ t: 20, e: 22, text: '  ', fija: true }]).quitadas, [{ t: 20, e: 22 }])

// ---- the server's answer and this PC's copy put together ----
function almacen(inicial: LetraGuardada[] = []) {
  const m = new Map(inicial.map((x) => [x.clave, x]))
  const a: AlmacenLetras & { m: typeof m } = {
    m,
    leer: async (k) => m.get(k) || null,
    guardar: async (k, v) => { m.set(k, v) },
    borrar: async (k) => { m.delete(k) },
    todas: async () => [...m.values()]
  }
  return a
}
const subidas: any[] = []
const api = { saveGeneratedLyrics: async (body: any) => { subidas.push(body); return body } } as unknown as Api
const nada: Lyrics = { found: false, source: null, instrumental: false, synced: null, plain: null, key: 'name:x', offset: 0 }
const lrclib: Lyrics = { found: true, source: 'LRCLIB', instrumental: false, synced: [{ t: 1, text: 'buena' }], plain: null, key: 'name:x', offset: 0 }

// a source with lyrics synced wins, whatever is here
let st = almacen([g])
assert.equal((await juntar(song, lrclib, api, st)).source, 'LRCLIB')
// generated here and the server does not have them: shown, and up they go
st = almacen([g])
let r = await juntar(song, nada, api, st)
assert.equal(r.source, 'Generada')
assert.equal(r.key, 'name:x')
await new Promise((ok) => setTimeout(ok, 0))
assert.equal(subidas.length, 1)
assert.equal(st.m.get(g.clave)!.subida, true)
// the server's are newer (corrected on another device): they win and are kept here
const delServidor = { ...aLyrics({ ...c2, subida: true }), key: 'name:x' }
st = almacen([{ ...g, subida: true }])
r = await juntar(song, delServidor, api, st)
assert.equal(r.synced![0].text, 'Hola qué tal')
assert.equal(st.m.get(g.clave)!.edited, true)
// ours are newer (corrected here without the server): ours are shown and go up
subidas.length = 0
st = almacen([{ ...c2, updated: c2.updated + 100 }])
r = await juntar(song, { ...aLyrics({ ...g, subida: true }), key: 'name:x' }, api, st)
assert.equal(r.synced![0].text, 'Hola qué tal')
await new Promise((ok) => setTimeout(ok, 0))
assert.equal(subidas.length, 1)
// the server had them and no longer does (somebody took them away): they go from here too
st = almacen([{ ...g, subida: true }])
r = await juntar(song, nada, api, st)
assert.equal(r.found, false)
assert.equal(st.m.size, 0)

console.log('generadas: ok')
