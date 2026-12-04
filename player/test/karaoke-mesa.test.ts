// node --experimental-strip-types test/karaoke-mesa.test.ts
import assert from 'node:assert/strict'
import { nextTick } from 'vue'
import { Mesa, ajustarCantantes, ganador, letraDe, marcadorSesion, marcas, pendientes, records, type Actuacion, type Almacen } from '../src/karaoke/mesa.ts'
import type { Song } from '../src/lib/library.ts'

let guardado: string | null = null
const almacen: Almacen = { get: () => guardado, set: (v) => { guardado = v } }
const cancion = (key: string, extra: Partial<Song> = {}): Song =>
  ({ key, path: `/Música/${key}.opus`, title: key, artist: 'A', album: 'B', cover: null, duration: 200, ...extra })

const m = new Mesa(null, { url: async (c) => c.key, letra: async (c) => (c.key === 'dos' ? 'no' : 'sincronizada'), almacen })

// participants: a name taken (case and accents aside) is that one; each a colour of their own
const ana = m.crear('Ana')
const luis = m.crear('Luis')
assert.equal(m.crear('  ána ').id, ana.id)
assert.notEqual(ana.color, luis.color)
assert.throws(() => m.crear('   '))
assert.equal(m.renombrar(luis.id, 'ANA'), false)
assert.equal(m.renombrar(luis.id, 'Luisa'), true)

// the queue: in the order they come; each way takes its singers (not twice, not unknown ones)
const t1 = m.anadir(cancion('uno', { listen: cancion('otra'), genre: 'Pop' }), { modo: 'solo', cantantes: [ana.id, luis.id], voz: false, diversion: false })
assert.deepEqual(t1.cantantes, [ana.id])
assert.equal('listen' in t1.cancion || 'genre' in t1.cancion, false)
const t2 = m.anadir(cancion('dos'), { modo: 'duelo', cantantes: [ana.id, ana.id, 'nadie', luis.id], voz: true, diversion: false })
assert.deepEqual(t2.cantantes, [ana.id, luis.id])
const t3 = m.anadir(cancion('uno'), { modo: 'dueto', cantantes: [luis.id], voz: false, diversion: true })
assert.equal(m.completo(t3), false)
assert.deepEqual(m.state.cola.map((t) => t.id), [t1.id, t2.id, t3.id])
// each one's lyrics, asked as it comes
await new Promise((r) => setTimeout(r, 0))
assert.deepEqual(m.state.cola.map((t) => t.letra), ['sincronizada', 'no', 'sincronizada'])
// the songs to process: in order, each once
assert.deepEqual(pendientes(m.state.cola).map((c) => c.key), ['uno', 'dos'])
// the order, changed at any time
m.mover(t3.id, 0)
assert.deepEqual(m.state.cola.map((t) => t.id), [t3.id, t1.id, t2.id])
m.mover(t3.id, 99)
assert.deepEqual(m.state.cola.map((t) => t.id), [t1.id, t2.id, t3.id])
// a duel made solo keeps its first singer
m.cambiar(t2.id, { modo: 'solo' })
assert.deepEqual(m.turno(t2.id)!.cantantes, [ana.id])
m.cambiar(t2.id, { modo: 'duelo', cantantes: [ana.id, luis.id] })

// someone in the queue is not removed
assert.equal(m.borrar(luis.id), false)

// sung: out of the queue, into the history (for fun or cancelled: no score)
const a1 = m.registrar(t2.id, 'terminada', { [ana.id]: 8200, [luis.id]: 7600 })!
assert.equal(m.state.cola.some((t) => t.id === t2.id), false)
assert.deepEqual(a1.puntos, { [ana.id]: 8200, [luis.id]: 7600 })
const a2 = m.registrar(t3.id, 'terminada', { [luis.id]: 9000 })!
assert.equal(a2.puntos, null)
const a3 = m.registrar(t1.id, 'cancelada', { [ana.id]: 3000 })!
assert.equal(a3.puntos, null)
assert.deepEqual(m.state.historico.map((a) => a.id), [a3.id, a2.id, a1.id])
// the best of each: the finished ones count; cancelled ones do not
assert.deepEqual(marcas(m.state.historico)[ana.id], { cantadas: 1, mejor: 8200, media: 8200 })
assert.deepEqual(marcas(m.state.historico)[luis.id], { cantadas: 2, mejor: 7600, media: 7600 })
// sung again, by others
const r = m.repetir(a3.id, [luis.id])!
assert.deepEqual(r.cantantes, [luis.id])
assert.equal(r.cancion.key, 'uno')
m.quitar(r.id)
// out of the queue now: removed; their history stays
assert.equal(m.borrar(luis.id), true)
assert.equal(m.nombre(luis.id), 'Alguien que ya no está')
assert.equal(m.state.historico.length, 3)

// kept: a new table finds it as it was
await nextTick()
const otra = new Mesa(null, { url: async (c) => c.key, almacen })
assert.equal(otra.state.participantes.length, 1)
assert.equal(otra.state.historico.length, 3)

assert.deepEqual(ajustarCantantes('dueto', ['a', 'b', 'c'], new Set(['a', 'c'])), ['a', 'c'])
assert.equal(letraDe({ synced: [{}], plain: 'x' }), 'sincronizada')
assert.equal(letraDe({ synced: null, plain: 'x' }), 'texto')
assert.equal(letraDe(null), 'no')

// the lyrics, kept with the song of the queue (the stage needs nothing else): the hand-made shift applied
const conLetra = new Mesa(null, { url: async (c) => c.key, almacen: { get: () => null, set: () => {} },
  letra: async (c) => (c.key === 'texto' ? { synced: null, plain: 'una\ndos', offset: 0 } : { synced: [{ t: 1, text: 'hola' }, { t: 5, text: 'adiós' }], plain: 'hola\nadiós', offset: -1.5 }) })
const ta = conLetra.anadir(cancion('sinc'), { modo: 'solo', cantantes: [], voz: false, diversion: false })
const tb = conLetra.anadir(cancion('texto'), { modo: 'solo', cantantes: [], voz: false, diversion: false })
await new Promise((r) => setTimeout(r, 0))
assert.equal(conLetra.turno(ta.id)!.letra, 'sincronizada')
assert.deepEqual(conLetra.turno(ta.id)!.lineas, [{ t: 0, text: 'hola' }, { t: 3.5, text: 'adiós' }])
assert.equal(conLetra.turno(tb.id)!.letra, 'texto')
assert.equal(conLetra.turno(tb.id)!.lineas, null)
assert.equal(conLetra.turno(tb.id)!.texto, 'una\ndos')

// another window changed it (the stage registered a song): this one follows
let avisar: (v: string | null) => void = () => {}
let compartido: string | null = null
const comun: Almacen = { get: () => compartido, set: (v) => { compartido = v }, escuchar: (fn) => { avisar = fn } }
const aqui = new Mesa(null, { url: async (c) => c.key, almacen: comun })
aqui.crear('Eva')
await nextTick()
avisar(JSON.stringify({ participantes: [], cola: [], historico: [{ id: 'x' }] }))
assert.equal(aqui.state.participantes.length, 0)
assert.equal(aqui.state.historico.length, 1)

// the records, the session's scoreboard and the duel's winner
const A = (id: string, key: string, fecha: number, puntos: Record<string, number> | null, modo: Actuacion['modo'] = 'solo', estado: Actuacion['estado'] = 'terminada'): Actuacion =>
  ({ id, cancion: { key, path: key, title: key, artist: '', album: '', cover: null, duration: 1 }, modo, cantantes: Object.keys(puntos || { x: 0 }), voz: false, diversion: false, fecha, estado, puntos })
const hist = [ // newest first, as the table keeps it
  A('5', 'b', 50, { eva: 9100, raul: 8000 }, 'duelo'),
  A('4', 'a', 40, { raul: 7000 }),
  A('3', 'a', 30, null, 'solo', 'cancelada'),
  A('2', 'a', 20, { eva: 7000 }),
  A('1', 'b', 10, { raul: 9100 })
]
const rec = records(hist)
assert.deepEqual(rec.a, { puntos: 7000, quien: 'eva', fecha: 20, actuacion: '2' }) // a tie: who made it first
assert.deepEqual(rec.b, { puntos: 9100, quien: 'raul', fecha: 10, actuacion: '1' })
assert.deepEqual(marcadorSesion(hist, 15), [
  { id: 'eva', cantadas: 2, total: 16100, mejor: 9100 },
  { id: 'raul', cantadas: 2, total: 15000, mejor: 8000 }
])
assert.equal(ganador(hist[0]), 'eva')
assert.equal(ganador({ modo: 'duelo', cantantes: ['a', 'b'], puntos: { a: 5, b: 5 } }), null)
assert.equal(ganador(hist[1]), null)
// registered with each one's breakdown (not for fun, not cancelled)
const conPuntos = new Mesa(null, { url: async (c) => c.key, almacen: { get: () => null, set: () => {} } })
const evaId = conPuntos.crear('Eva').id
const tp = conPuntos.anadir(cancion('p'), { modo: 'solo', cantantes: [evaId], voz: false, diversion: false })
const reg = conPuntos.registrar(tp.id, 'terminada', { [evaId]: 8200 }, { [evaId]: { afinacion: 0.9, ritmo: 0.8, constancia: 0.7, estrellas: 4, comboMax: 30 } })!
assert.equal(reg.detalle?.[evaId].estrellas, 4)
assert.equal(conPuntos.records().p.puntos, 8200)
const td = conPuntos.anadir(cancion('d'), { modo: 'solo', cantantes: [evaId], voz: false, diversion: true })
assert.equal(conPuntos.registrar(td.id, 'terminada', { [evaId]: 5000 }, {})!.puntos, null)
console.log('karaoke-mesa: ok')
