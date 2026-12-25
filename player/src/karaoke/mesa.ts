/**
 * The karaoke's table: who takes part, the queue of songs to sing (each with its singers and how it is sung) and what
 * was sung (the history, kept to sing it again). Kept on this computer. The queue's songs go, in its order, to the
 * heavy work (procesado.ts), so each one is ready by its turn.
 */
import { inject, reactive, watch, type InjectionKey } from 'vue'
import type { Song } from '../lib/library.ts'
import type { KaraokeProcesado, Pedido } from './procesado.ts'
import type { Linea } from './actuacion.ts'
import { encajar } from './encaje.ts'
import { dificultadDe, type Dificultad } from './dificultad.ts'
import { notaEn, notas, plegar, type Nota } from './melodia.ts'

/** solo: one sings; duelo: two sing the whole song, each a round, and the best wins; dueto: the song shared out */
export type Modo = 'solo' | 'duelo' | 'dueto'
/** what lyrics a song has: synced line by line, only the text, none (unknown until asked) */
export type Letra = 'sincronizada' | 'texto' | 'no'

export interface Participante {
  id: string
  nombre: string
  color: string
  alta: number
}

/** A song as the karaoke keeps it: enough to play it again another day. */
export type CancionMesa = Pick<Song, 'key' | 'path' | 'title' | 'artist' | 'album' | 'cover' | 'duration'>
  & Partial<Pick<Song, 'device' | 'stream' | 'trackId' | 'artistId' | 'albumId' | 'releaseId'>>

/** How a song is sung. */
export interface Forma {
  modo: Modo
  /** who sings it (ids of participants): one solo, two in a duel or a duet */
  cantantes: string[]
  /** the original voice under the singer (not only the instrumental): the score may differ */
  voz: boolean
  /** for fun: no score */
  diversion: boolean
  /** how much the voice is helped to the melody (none: «normal»; kept songs from before: none, as they were sung) */
  nivel?: Nivel
}

/**
 * How much the singer is helped: the voice is drawn toward the note it should sing, if it is near it (also a bit early
 * or late). `experto`: the voice as it is.
 */
export type Nivel = 'facil' | 'normal' | 'dificil' | 'experto'
export const NIVELES: { nivel: Nivel; nombre: string; texto: string }[] = [
  { nivel: 'facil', nombre: 'Fácil', texto: 'Mucha ayuda: tu voz se acerca bastante a la melodía' },
  { nivel: 'normal', nombre: 'Normal', texto: 'Algo de ayuda' },
  { nivel: 'dificil', nombre: 'Difícil', texto: 'Poca ayuda' },
  { nivel: 'experto', nombre: 'Experto', texto: 'Sin ayudas: tu voz tal cual' }
]
export const NOMBRE_NIVEL: Record<Nivel, string> = { facil: 'Fácil', normal: 'Normal', dificil: 'Difícil', experto: 'Experto' }
/** The help of each level: how far (semitones) the voice is drawn from, how much of the way (0–1), and how early or late
 *  (seconds) a note still counts. */
export const AYUDA: Record<Nivel, { hasta: number; fuerza: number; margen: number }> = {
  facil: { hasta: 4, fuerza: 0.8, margen: 0.2 },
  normal: { hasta: 3, fuerza: 0.5, margen: 0.12 },
  dificil: { hasta: 2, fuerza: 0.25, margen: 0.06 },
  experto: { hasta: 0, fuerza: 0, margen: 0 }
}
/** The voice `tono` (MIDI) at second `t`, helped as `a` says: if it is near the note it should sing (in any octave, a
 *  bit early or late too), part of the way to it. The octave sung is kept (it does not count). */
export function ayudar(tono: number, t: number, ns: Nota[], a: { hasta: number; fuerza: number; margen: number }): number {
  if (isNaN(tono) || !a.fuerza) return tono
  const nota = notaEn(ns, t, a.margen)
  if (!nota) return tono
  const d = nota.n - plegar(tono, nota.n)
  return Math.abs(d) > a.hasta ? tono : tono + d * a.fuerza
}

/** The level a song is sung at: songs queued before levels existed, as they were (with no help). */
export const nivelDe = (f: Pick<Forma, 'nivel'>): Nivel => f.nivel || 'experto'

/** A song of the queue. */
export interface Turno extends Forma {
  id: string
  cancion: CancionMesa
  letra?: Letra
  /** its lyrics, kept with it so the stage needs nothing else (another window, no server): line by line (the hand-made
   *  shift applied) or only the text */
  lineas?: Linea[] | null
  texto?: string | null
  /** the lyrics against this recording's voice: `hecho`, each line and word where it is sung (`oida`: written from what
   *  was heard, no source had them); `no`: it could not be, they go as they came. None: still to do */
  encaje?: 'hecho' | 'oida' | 'no'
  alta: number
}

/** A song's lyrics as the app finds them (the player's Lyrics): line by line, the text, and a shift (+: later). */
export interface LetraHallada { synced?: Linea[] | null; plain?: string | null; offset?: number; source?: string | null }

/** A song sung (or left halfway: cancelled). */
export interface Actuacion extends Forma {
  id: string
  cancion: CancionMesa
  fecha: number
  estado: 'terminada' | 'cancelada'
  /** each singer's score (0–10 000); null for fun or cancelled */
  puntos: Record<string, number> | null
  /** how each one sang it (the score's breakdown), when it was scored */
  detalle?: Record<string, Desglose> | null
}

/** A score's breakdown, kept with the performance: each part 0–1, the stars (0–5) and the longest run of notes. */
export interface Desglose {
  afinacion: number
  ritmo: number
  constancia: number
  estrellas: number
  comboMax: number
}

/** Where the table is kept (localStorage by default). */
export interface Almacen {
  get(): string | null
  set(value: string): void
  /** another window changed it (the stage on the other screen): what it holds now */
  escuchar?(fn: (value: string | null) => void): void
}

const CLAVE = 'reproductor.karaoke.mesa'
const localAlmacen: Almacen = {
  get: () => { try { return localStorage.getItem(CLAVE) } catch (_) { return null } },
  set: (v) => { try { localStorage.setItem(CLAVE, v) } catch (_) {} },
  escuchar: (fn) => { try { addEventListener('storage', (e) => { if (e.key === CLAVE) fn(e.newValue) }) } catch (_) {} }
}

/** Each participant's colour, the first one free (then again from the start). */
export const COLORES = ['#ff4f8b', '#3fa9ff', '#ffb020', '#22c38e', '#a66bff', '#ff6b3d', '#00c2d1', '#e0d230']
/** The most each one scores. */
export const MAXIMO = 10000
/** How many singers each way takes. */
export const CANTANTES: Record<Modo, number> = { solo: 1, duelo: 2, dueto: 2 }
const HISTORICO_MAX = 2000

/** Whether a song's lyrics are known (found, or known there are none). */
export const letraSabida = (t: Pick<Turno, 'letra' | 'lineas' | 'texto'>) => !!t.letra && (t.letra === 'no' || t.lineas !== undefined || t.texto !== undefined)

const DIFICULTADES = 'reproductor.karaoke.dificultad.2'
function dificultadesGuardadas(): Record<string, Dificultad | null> {
  try { return JSON.parse(localStorage.getItem(DIFICULTADES) || '{}') || {} } catch (_) { return {} }
}
function guardarDificultades(d: Record<string, Dificultad | null>) {
  try { localStorage.setItem(DIFICULTADES, JSON.stringify(d)) } catch (_) {}
}

/** What lyrics they are (none, only the text, or line by line). */
export function letraDe(l: { synced?: unknown[] | null; plain?: string | null } | null): Letra {
  return l?.synced?.length ? 'sincronizada' : l?.plain ? 'texto' : 'no'
}

const nuevoId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** The song without what the karaoke does not need (nor can keep: the player's `listen`, a song's genre…). */
export function cancionMesa(s: Song): CancionMesa {
  const c: CancionMesa = { key: s.key, path: s.path, title: s.title, artist: s.artist, album: s.album, cover: s.cover, duration: s.duration }
  if (s.device) c.device = s.device
  if (s.stream) c.stream = s.stream
  for (const k of ['trackId', 'artistId', 'albumId', 'releaseId'] as const) if (s[k] != null) (c as any)[k] = s[k]
  return c
}

/** The songs to process, in the queue's order, each once. */
export function pendientes(cola: Turno[]): CancionMesa[] {
  const vistas = new Set<string>()
  return cola.map((t) => t.cancion).filter((c) => !vistas.has(c.key) && !!vistas.add(c.key))
}

/** The singers a way of singing is left with: as many as it takes, known, and not twice. */
export function ajustarCantantes(modo: Modo, cantantes: string[], conocidos: Set<string>): string[] {
  return [...new Set(cantantes)].filter((id) => conocidos.has(id)).slice(0, CANTANTES[modo])
}

/** The table's best: per participant, how many songs sung, their best score and their average. */
/** The best of each song (by its key): the score, who made it and when; a duel's or a duet's, each one's. */
export function records(historico: Actuacion[]): Record<string, { puntos: number; quien: string; fecha: number; actuacion: string }> {
  const out: Record<string, { puntos: number; quien: string; fecha: number; actuacion: string }> = {}
  // oldest first: a tie keeps who made it first
  for (let i = historico.length - 1; i >= 0; i--) {
    const a = historico[i]
    if (a.estado !== 'terminada' || !a.puntos) continue
    for (const [quien, puntos] of Object.entries(a.puntos)) {
      const r = out[a.cancion.key]
      if (!r || puntos > r.puntos) out[a.cancion.key] = { puntos, quien, fecha: a.fecha, actuacion: a.id }
    }
  }
  return out
}

/** The session's scoreboard (what was sung since `desde`): per participant, songs, points added up and best, the most first. */
export function marcadorSesion(historico: Actuacion[], desde: number): { id: string; cantadas: number; total: number; mejor: number }[] {
  const out = new Map<string, { id: string; cantadas: number; total: number; mejor: number }>()
  for (const a of historico) {
    if (a.fecha < desde || a.estado !== 'terminada') continue
    for (const id of a.cantantes) {
      const m = out.get(id) || { id, cantadas: 0, total: 0, mejor: 0 }
      m.cantadas++
      const p = a.puntos?.[id] ?? 0
      m.total += p
      m.mejor = Math.max(m.mejor, p)
      out.set(id, m)
    }
  }
  return [...out.values()].sort((x, y) => y.total - x.total || y.mejor - x.mejor)
}

/** A duel's winner (a tie, or not a duel: nobody). */
export function ganador(a: Pick<Actuacion, 'modo' | 'cantantes' | 'puntos'>): string | null {
  if (a.modo !== 'duelo' || !a.puntos) return null
  const [x, y] = a.cantantes.map((id) => [id, a.puntos![id] ?? -1] as const)
  if (!x || !y || x[1] === y[1]) return null
  return x[1] > y[1] ? x[0] : y[0]
}

export function marcas(historico: Actuacion[]): Record<string, { cantadas: number; mejor: number; media: number }> {
  const out: Record<string, { cantadas: number; mejor: number; media: number; suma: number; puntuadas: number }> = {}
  for (const a of historico) {
    if (a.estado !== 'terminada') continue
    for (const id of a.cantantes) {
      const m = out[id] ||= { cantadas: 0, mejor: 0, media: 0, suma: 0, puntuadas: 0 }
      m.cantadas++
      const p = a.puntos?.[id]
      if (p != null) { m.mejor = Math.max(m.mejor, p); m.suma += p; m.puntuadas++ }
    }
  }
  const res: Record<string, { cantadas: number; mejor: number; media: number }> = {}
  for (const [id, m] of Object.entries(out)) res[id] = { cantadas: m.cantadas, mejor: m.mejor, media: m.puntuadas ? Math.round(m.suma / m.puntuadas) : 0 }
  return res
}

export class Mesa {
  readonly state = reactive({
    participantes: [] as Participante[],
    cola: [] as Turno[],
    historico: [] as Actuacion[]
  })
  readonly procesado: KaraokeProcesado | null
  private readonly url: (c: CancionMesa) => Promise<string>
  private readonly letra: ((c: CancionMesa) => Promise<Letra | LetraHallada>) | null
  private readonly almacen: Almacen
  private readonly urls = new Map<string, string>()

  /**
   * `procesado`: the heavy work (none: the table alone, as in the tests); `url`: where a song plays from (the app's
   * Files.play); `letra`: a song's lyrics (each song of the queue is asked once, to say so and keep them with it).
   * `alimentar: false`: the queue is not sent to the heavy work (the stage's window: the table's does it).
   */
  constructor(procesado: KaraokeProcesado | null, o: { url: (c: CancionMesa) => Promise<string>; letra?: (c: CancionMesa) => Promise<Letra | LetraHallada>;
                                                      almacen?: Almacen; alimentar?: boolean }) {
    this.procesado = procesado
    this.url = o.url
    this.letra = o.letra || null
    const almacen = this.almacen = o.almacen || localAlmacen
    this.cargar(almacen.get())
    // the other window's changes (the stage registers what was sung; the table, the queue)
    almacen.escuchar?.((v) => { this.cargar(v); this.mirarLetras() })
    watch(() => this.state, () => this.guardar(), { deep: true })
    this.mirarLetras()
    if (procesado && o.alimentar !== false) {
      // each song separated, listened to: its lyrics fitted to its voice
      watch(() => this.state.cola.map((t) => `${t.id}${t.encaje || ''}${procesado.trabajo(t.cancion.key)?.estado === 'lista' ? '*' : ''}`).join(), () => this.encajarLetras())
      procesado.backend.letras?.onTrabajo((t) => { if (t.estado === 'lista' || t.estado === 'error') this.encajarLetras(t) })
      // the queue's songs, to the heavy work at each change (and once the pack is installed)
      watch(() => [pendientes(this.state.cola).map((c) => c.key).join('\n'), !!procesado.state.status?.installed], () => this.enviar())
      procesado.refresh().then(() => this.enviar()).catch(() => {})
    }
  }

  private cargar(json: string | null) {
    try {
      const kept = JSON.parse(json || 'null')
      if (kept) {
        this.state.participantes = Array.isArray(kept.participantes) ? kept.participantes : []
        this.state.cola = Array.isArray(kept.cola) ? kept.cola : []
        this.state.historico = Array.isArray(kept.historico) ? kept.historico : []
      }
    } catch (_) {}
  }

  private guardar() {
    this.almacen.set(JSON.stringify({ participantes: this.state.participantes, cola: this.state.cola, historico: this.state.historico }))
  }

  private enviando: Promise<void> = Promise.resolve()
  /** The queue's songs, in order, to the heavy work (one call at a time, the last one wins). */
  private enviar(): Promise<void> {
    const p = this.procesado
    if (!p?.state.status?.installed) return Promise.resolve()
    this.enviando = this.enviando.then(async () => {
      const pedidos: Pedido[] = []
      for (const c of pendientes(this.state.cola)) {
        let url = this.urls.get(c.key)
        if (!url) {
          try { url = await this.url(c) } catch (_) { continue }
          this.urls.set(c.key, url)
        }
        pedidos.push({ clave: c.key, url, titulo: [c.artist, c.title].filter(Boolean).join(' - '), cancion: c })
      }
      await p.setCola(pedidos).catch(() => {})
    })
    return this.enviando
  }

  private preguntadas = new Set<string>()
  private pidiendo = new Map<string, Promise<void>>()
  /** The queue's songs' lyrics: whether they have them (it can be sung all the same: the queue says so) and which. */
  private async mirarLetras() {
    if (!this.letra) return
    for (const t of this.state.cola) {
      if (letraSabida(t) || this.preguntadas.has(t.id)) continue
      this.preguntadas.add(t.id)
      await this.pedirLetra(t.id, t.cancion)
    }
  }
  /** A song's lyrics asked for (once at a time); if it fails, it may be asked again. */
  private pedirLetra(id: string, c: CancionMesa): Promise<void> {
    let p = this.pidiendo.get(id)
    if (!p && this.letra) {
      p = this.letra(c).then((l) => this.ponerLetra(id, l), () => { this.preguntadas.delete(id) }).finally(() => this.pidiendo.delete(id))
      this.pidiendo.set(id, p)
    }
    return p || Promise.resolve()
  }
  /** Before it is sung: its lyrics, if still unknown (just queued, or the search failed), asked for and waited for, `ms`
   *  at most. A song ready at once no longer starts before its lyrics came. */
  async letraLista(id: string, ms = 8000): Promise<void> {
    const t = this.turno(id)
    if (!t || !this.letra || letraSabida(t)) return
    await Promise.race([this.pedirLetra(id, t.cancion), new Promise((r) => setTimeout(r, ms))])
  }

  // ---- whether a song has lyrics, before it is chosen (the search says so) ----
  /** what lyrics each song seen in a search has, by its key (`?`: being asked) */
  readonly letrasDe = reactive<Record<string, Letra | '?'>>({})
  private porMirar: CancionMesa[] = []
  private mirando = 0
  /** The songs in sight: whether they have lyrics, three at a time, in order (the ones of an earlier search are dropped). */
  mirarSiTienen(canciones: CancionMesa[]) {
    if (!this.letra) return
    this.porMirar = canciones.filter((c) => !this.letrasDe[c.key])
    while (this.mirando < 3 && this.porMirar.length) this.mirarSiguiente()
  }
  /** How the lists say it (null: not known yet). */
  etiquetaLetra(clave: string): { text: string; clase: string; title: string } | null {
    const l = this.letrasDe[clave]
    if (!l) return null
    if (l === '?') return { text: 'Letra…', clase: '', title: 'Mirando si tiene letra' }
    if (l !== 'no') return { text: 'Con letra', clase: 'rk-tag-bien', title: 'Hay letra publicada' }
    return this.procesado?.backend.letras
      ? { text: 'Sin letra publicada', clase: 'rk-tag-ojo', title: 'Se escribirá escuchando la voz al prepararla: puede llevar alguna palabra mal' }
      : { text: 'Sin letra', clase: 'rk-tag-mal', title: 'Se puede cantar, pero en pantalla no saldrá la letra' }
  }
  private mirarSiguiente() {
    const c = this.porMirar.shift()
    if (!c || !this.letra) return
    this.mirando++
    this.letrasDe[c.key] = '?'
    this.letra(c)
      .then((l) => { this.letrasDe[c.key] = typeof l === 'string' ? l : letraDe(l) }, () => { delete this.letrasDe[c.key] })
      .finally(() => { this.mirando--; this.mirarSiguiente() })
  }

  // ---- the lyrics fitted to the voice (encaje.ts) ----
  /** the songs being listened to because the queue asked for it */
  private escuchando = new Set<string>()
  private encajando = new Set<string>()
  /** Whether this turn's lyrics are still to be fitted (the stage waits for it). */
  porEncajar(t: Pick<Turno, 'encaje'> | undefined): boolean { return !!t && !t.encaje && !!this.procesado?.backend.letras }

  /** The queue's songs already separated: listened to by the pack (once: it is kept with the song), and their lyrics put
   *  where they are sung. `fin`: a listening that has just ended. */
  private encajarLetras(fin?: { clave: string; estado: string }) {
    const motor = this.procesado?.backend.letras
    if (!motor) return
    if (fin) this.escuchando.delete(fin.clave)
    for (const clave of this.escuchando) {
      if (this.state.cola.some((t) => t.cancion.key === clave)) continue
      this.escuchando.delete(clave)
      motor.cancelar(clave).catch(() => {})
    }
    for (const t of this.state.cola) {
      const clave = t.cancion.key
      if (t.encaje || this.encajando.has(t.id) || this.escuchando.has(clave) || this.procesado!.trabajo(clave)?.estado !== 'lista') continue
      this.encajando.add(t.id)
      const fallo = fin?.clave === clave && fin.estado === 'error'
      this.encajarUna(t.id, t.cancion, fallo)
        .catch(() => { const x = this.turno(t.id); if (x) x.encaje = 'no' })
        .finally(() => this.encajando.delete(t.id))
    }
  }

  private async encajarUna(id: string, c: CancionMesa, fallo: boolean) {
    const motor = this.procesado!.backend.letras!
    await this.letraLista(id)
    // written here before and maybe corrected by hand: already on its voice
    if (!this.turno(id) || this.turno(id)!.encaje) return
    const oida = await motor.resultado(c.key)
    if (!oida) {
      if (fallo || !(await motor.estado()).puede) throw new Error('no se puede escuchar')
      this.escuchando.add(c.key)
      try {
        await motor.generar({ clave: c.key, url: this.urls.get(c.key) || await this.url(c), titulo: [c.artist, c.title].filter(Boolean).join(' - ') })
      } catch (err) { this.escuchando.delete(c.key); throw err }
      return // encajarLetras comes back when it ends
    }
    const cancion = await this.procesado!.cancion(c.key)
    const m = cancion ? await fetch(cancion.melodia).then((r) => (r.ok ? r.json() : null)) : null
    const t = this.turno(id)
    if (!t) return
    const letra: Linea[] = t.lineas || (t.texto || '').split('\n').filter((s) => s.trim()).map((text) => ({ t: 0, text }))
    const e = encajar(letra, !!t.lineas, oida.lineas, m?.f0 || [], m?.hop || 0.01)
    if (!e?.lineas.length) { t.encaje = 'no'; return }
    t.lineas = e.lineas
    t.texto = null
    t.letra = 'sincronizada'
    t.encaje = e.origen === 'oida' ? 'oida' : 'hecho'
  }

  // ---- how hard each song is (from its melody, once prepared, and its lyrics) ----
  private readonly dificultades = reactive<Record<string, Dificultad | null>>(dificultadesGuardadas())
  private midiendo = new Set<string>()
  /** How hard a song is, if it was measured already (with its lyrics or without). */
  dificultadGuardada(clave: string): Dificultad | null {
    return this.dificultades[`${clave}|l`] ?? this.dificultades[`${clave}|-`] ?? null
  }
  /** How hard a song of the queue is to sing; null while it is not prepared (it is measured then, once). `preparada`:
   *  known to be prepared (the «Preparadas» tab), though not in the queue. */
  dificultad(t: Pick<Turno, 'cancion' | 'letra' | 'lineas'>, preparada = false): Dificultad | null {
    const clave = `${t.cancion.key}|${t.lineas?.length ? 'l' : '-'}`
    if (clave in this.dificultades) return this.dificultades[clave]
    const p = this.procesado
    if (!p || this.midiendo.has(clave) || (!preparada && p.trabajo(t.cancion.key)?.estado !== 'lista') || (t.letra === undefined && this.letra)) return null
    this.midiendo.add(clave)
    p.cancion(t.cancion.key)
      .then((c) => (c ? fetch(c.melodia).then((r) => (r.ok ? r.json() : null)) : null))
      .then((m) => {
        if (!m) return
        this.dificultades[clave] = dificultadDe(notas(m), t.lineas)
        guardarDificultades(this.dificultades)
      })
      .catch(() => {})
      .finally(() => this.midiendo.delete(clave))
    return null
  }

  // ---- participants ----
  participante(id: string): Participante | undefined { return this.state.participantes.find((p) => p.id === id) }
  nombre(id: string): string { return this.participante(id)?.nombre || 'Alguien que ya no está' }
  color(id: string): string { return this.participante(id)?.color || '#888' }

  /** A new participant (a name already taken, ignoring case and accents, is that one). */
  crear(nombre: string): Participante {
    const n = nombre.trim().slice(0, 40)
    if (!n) throw new Error('Hace falta un nombre')
    const ya = this.state.participantes.find((p) => plano(p.nombre) === plano(n))
    if (ya) return ya
    const usados = new Set(this.state.participantes.map((p) => p.color))
    const color = COLORES.find((c) => !usados.has(c)) || COLORES[this.state.participantes.length % COLORES.length]
    const p: Participante = { id: nuevoId(), nombre: n, color, alta: Date.now() }
    this.state.participantes.push(p)
    return this.state.participantes[this.state.participantes.length - 1]
  }
  renombrar(id: string, nombre: string): boolean {
    const n = nombre.trim().slice(0, 40)
    const p = this.participante(id)
    if (!p || !n || this.state.participantes.some((o) => o.id !== id && plano(o.nombre) === plano(n))) return false
    p.nombre = n
    return true
  }
  cambiarColor(id: string, color: string) { const p = this.participante(id); if (p) p.color = color }
  /** Someone in the queue is not removed (take them out of it first); what they sang stays in the history. */
  enCola(id: string): boolean { return this.state.cola.some((t) => t.cantantes.includes(id)) }
  borrar(id: string): boolean {
    if (this.enCola(id)) return false
    this.state.participantes = this.state.participantes.filter((p) => p.id !== id)
    return true
  }

  // ---- the queue ----
  private conocidos() { return new Set(this.state.participantes.map((p) => p.id)) }
  /** A song to the end of the queue (the order is the one they come in). */
  anadir(song: Song | CancionMesa, forma: Forma): Turno {
    const t: Turno = { id: nuevoId(), cancion: cancionMesa(song as Song), ...forma, cantantes: ajustarCantantes(forma.modo, forma.cantantes, this.conocidos()), alta: Date.now() }
    this.state.cola.push(t)
    this.mirarLetras()
    return this.state.cola[this.state.cola.length - 1]
  }
  turno(id: string): Turno | undefined { return this.state.cola.find((t) => t.id === id) }
  quitar(id: string) { this.state.cola = this.state.cola.filter((t) => t.id !== id) }
  /** A song of the queue to place `a` (0: the first). */
  mover(id: string, a: number) {
    const i = this.state.cola.findIndex((t) => t.id === id)
    if (i < 0) return
    const [t] = this.state.cola.splice(i, 1)
    this.state.cola.splice(Math.max(0, Math.min(this.state.cola.length, a)), 0, t)
  }
  /** How it is sung, changed (the singers fit the way). */
  cambiar(id: string, cambio: Partial<Forma>) {
    const t = this.turno(id)
    if (!t) return
    Object.assign(t, cambio)
    t.cantantes = ajustarCantantes(t.modo, t.cantantes, this.conocidos())
  }
  /** Whether it can be sung: as many singers as it takes. */
  completo(t: Forma): boolean { return t.cantantes.length === CANTANTES[t.modo] }
  /** A song's lyrics: only what kind (`Letra`) or the lyrics themselves, kept with it. */
  ponerLetra(id: string, letra: Letra | LetraHallada) {
    const t = this.turno(id)
    if (!t) return
    if (typeof letra === 'string') { t.letra = letra; return }
    // they came late, the voice already listened to: fitted again, with these
    delete t.encaje
    t.letra = letraDe(letra)
    const desfase = letra.offset || 0
    const generada = letra.source === 'Generada' && !!letra.synced?.length
    t.lineas = letra.synced?.length ? letra.synced.map((l) => ({
      t: Math.max(0, l.t + desfase), text: l.text,
      ...(generada && l.e != null ? { e: l.e + desfase } : {}),
      ...(generada && l.palabras?.length ? { palabras: l.palabras.map((p) => ({ ...p, t: p.t + desfase, e: p.e + desfase })) } : {})
    })) : null
    if (generada) t.encaje = 'oida'
    t.texto = !t.lineas && letra.plain ? letra.plain : null
  }

  // ---- the history ----
  /** A song of the queue sung (or left halfway): out of the queue, into the history. */
  registrar(turnoId: string, estado: Actuacion['estado'], puntos: Record<string, number> | null, detalle?: Record<string, Desglose> | null): Actuacion | null {
    const t = this.turno(turnoId)
    if (!t) return null
    this.quitar(turnoId)
    const a: Actuacion = { id: nuevoId(), cancion: t.cancion, modo: t.modo, cantantes: t.cantantes, voz: t.voz, diversion: t.diversion, nivel: nivelDe(t),
                           fecha: Date.now(), estado, puntos: estado === 'terminada' && !t.diversion ? puntos : null }
    if (a.puntos && detalle) a.detalle = detalle
    this.state.historico.unshift(a)
    if (this.state.historico.length > HISTORICO_MAX) this.state.historico.length = HISTORICO_MAX
    return this.state.historico[0]
  }
  /** Something of the history to the queue again, by the same singers or others. */
  repetir(id: string, cantantes?: string[]): Turno | null {
    const a = this.state.historico.find((x) => x.id === id)
    if (!a) return null
    return this.anadir(a.cancion, { modo: a.modo, cantantes: cantantes || a.cantantes, voz: a.voz, diversion: a.diversion, nivel: a.nivel || 'normal' })
  }
  olvidar(id: string) { this.state.historico = this.state.historico.filter((a) => a.id !== id) }
  marcas() { return marcas(this.state.historico) }
  records() { return records(this.state.historico) }
}

/** The table, for the karaoke's pages (the Shell provides it when the app does the karaoke). */
export const MESA: InjectionKey<Mesa> = Symbol('karaoke-mesa')
export function useMesa(): Mesa {
  const m = inject(MESA)
  if (!m) throw new Error('Sin mesa de karaoke')
  return m
}

const FORMA = 'reproductor.karaoke.forma'
/** How the last song was added: the next one is offered so (but scored: «diversión» is chosen each time, so a song
 *  sung for fun once does not leave the rest without their score). */
export function ultimaForma(): Forma {
  try {
    const f = JSON.parse(localStorage.getItem(FORMA) || 'null')
    if (f && CANTANTES[f.modo as Modo]) {
      return { modo: f.modo, cantantes: Array.isArray(f.cantantes) ? f.cantantes : [], voz: !!f.voz, diversion: false, nivel: AYUDA[f.nivel as Nivel] ? f.nivel : 'normal' }
    }
  } catch (_) {}
  return { modo: 'solo', cantantes: [], voz: false, diversion: false, nivel: 'normal' }
}
export function recordarForma(f: Forma) {
  try { localStorage.setItem(FORMA, JSON.stringify({ ...f, diversion: false })) } catch (_) {}
}

const miles = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions)
/** A score as a scoreboard writes it: 7.420 (Spanish leaves four figures ungrouped otherwise). */
export const fmtPuntos = (n: number) => miles.format(n)
