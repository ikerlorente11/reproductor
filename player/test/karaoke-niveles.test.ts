import assert from 'node:assert/strict'
import { AYUDA, Mesa, ayudar, nivelDe } from '../src/karaoke/mesa.ts'
import { dificultadDe, silabas } from '../src/karaoke/dificultad.ts'

// ---- the level's help ----
const ns = [{ a: 1, b: 2, n: 60 }, { a: 3, b: 4, n: 67 }]
assert.equal(ayudar(61.5, 1.5, ns, AYUDA.experto), 61.5)               // no help
assert.equal(ayudar(61.5, 1.5, ns, AYUDA.normal), 60.75)               // half the way
assert.ok(Math.abs(ayudar(61.5, 1.5, ns, AYUDA.facil) - 60.3) < 1e-9)
assert.equal(ayudar(64.5, 1.5, ns, AYUDA.dificil), 64.5)               // too far for «difícil» (2 semitones)
assert.equal(ayudar(49.5, 1.5, ns, AYUDA.normal), 48.75)               // an octave down: helped in its octave
assert.equal(ayudar(61, 2.15, ns, AYUDA.facil), 60.2)                  // a bit late: still drawn (0.2 s)
assert.equal(ayudar(61, 2.15, ns, AYUDA.dificil), 61)                  // not with «difícil» (0.06 s)
assert.equal(ayudar(61, 2.5, ns, AYUDA.facil), 61)                     // between notes: nothing
assert.ok(isNaN(ayudar(NaN, 1.5, ns, AYUDA.facil)))
assert.equal(nivelDe({}), 'experto')                                   // queued before the levels: as it was
assert.equal(nivelDe({ nivel: 'facil' }), 'facil')

// ---- how hard a song is ----
assert.equal(silabas('Quien no haya seguido esta serie'), 11)
{
  // a slow song on few notes, with slow lines: easy; the same notes with a rap's lines: very hard
  const notas = [...Array(120)].map((_, i) => ({ a: i, b: i + 0.8, n: 60 + (i % 3) }))
  const lentas = [...Array(30)].map((_, i) => ({ t: i * 4, text: 'la la la la' }))
  const rap = [...Array(60)].map((_, i) => ({ t: i * 2, text: 'quien no haya seguido esta serie es porque' }))
  assert.equal(dificultadDe(notas, lentas)!.nivel, 1)
  assert.equal(dificultadDe(notas, rap)!.nivel, 5)
  assert.equal(dificultadDe(notas.slice(0, 5), lentas), null)
}

// ---- the lyrics are waited for before singing ----
{
  let responde: (v: any) => void = () => {}
  const mesa = new Mesa(null, { url: async () => '', letra: () => new Promise((r) => { responde = r }), almacen: { get: () => null, set: () => {} } })
  const p = mesa.crear('Iker')
  const t = mesa.anadir({ key: 'k', path: '', title: 'T', artist: 'A' } as any, { modo: 'solo', cantantes: [p.id], voz: false, diversion: false, nivel: 'normal' })
  const lista = mesa.letraLista(t.id, 2000)
  setTimeout(() => responde({ synced: [{ t: 1, text: 'hola' }] }), 50)
  await lista
  assert.equal(mesa.turno(t.id)!.letra, 'sincronizada')
  assert.equal(mesa.turno(t.id)!.lineas![0].text, 'hola')
  // one that fails is asked again when it is about to be sung
  let veces = 0
  const mesa2 = new Mesa(null, { url: async () => '', letra: async () => { veces++; if (veces === 1) throw new Error('502'); return { plain: 'texto' } }, almacen: { get: () => null, set: () => {} } })
  const q = mesa2.crear('Iker')
  const t2 = mesa2.anadir({ key: 'k2', path: '', title: 'T', artist: 'A' } as any, { modo: 'solo', cantantes: [q.id], voz: false, diversion: false })
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(mesa2.turno(t2.id)!.letra, undefined)
  await mesa2.letraLista(t2.id, 1000)
  assert.equal(mesa2.turno(t2.id)!.letra, 'texto')
}

console.log('karaoke-niveles: ok')
