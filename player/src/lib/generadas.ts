/**
 * Lyrics written for the songs no source has lyrics for: the desktop app's karaoke pack separates the voice and runs
 * Whisper on it (`LetrasBackend`), and anyone may correct them by hand afterwards.
 *
 * Where they are kept: on the desktop, in the PC (`AlmacenLetras`), always; with a server, on the server too, the same
 * for everyone (it answers them as the source «Generada» when no source has lyrics synced). What was written or
 * corrected without the server goes to it as soon as there is one (`subida: false` until then); the newest version
 * wins (`updated`), on the server and here.
 */
import { reactive } from 'vue'
import type { Api, Lyrics } from './api.ts'
import type { Song } from './library.ts'
import type { Trabajo } from '../karaoke/procesado.ts'

export const GENERADA = 'Generada'

export interface Palabra { t: number; e: number; w: string }
/** `fija`: corrected by hand (writing the lyrics again keeps it) */
export interface LineaGenerada { t: number; e: number; text: string; palabras?: Palabra[]; fija?: boolean }
export interface Tramo { t: number; e: number }

/** Lyrics written here, as they are kept in the PC. */
export interface LetraGuardada {
  /** the song by name (nameKey): the same song from the cloud, the PC or YouTube */
  clave: string
  artist: string
  title: string
  lines: LineaGenerada[]
  /** what Whisper heard (ISO 639-1) */
  language: string
  model: string
  /** corrected by hand */
  edited: boolean
  /** lines taken away by hand: writing the lyrics again does not bring them back */
  quitadas?: Tramo[]
  /** when this version was made (seconds): the newest wins */
  updated: number
  /** the server has this version */
  subida: boolean
}

/** Where the desktop keeps them (src-tauri/src/letras.rs). */
export interface AlmacenLetras {
  leer(clave: string): Promise<LetraGuardada | null>
  guardar(clave: string, letra: LetraGuardada): Promise<void>
  borrar(clave: string): Promise<void>
  todas(): Promise<LetraGuardada[]>
}

/** What the pack writes (its letra.json). */
export interface LetraMotor {
  idioma: string
  modelo: string
  lineas: LineaGenerada[]
}

/** A song whose lyrics are to be written: its key (the karaoke's cache: the song's own), the URL it plays from, its
 *  name and the language if chosen. */
export interface PedidoLetra { clave: string; url: string; titulo?: string; idioma?: string | null }

/** The karaoke pack writing lyrics, as the desktop app does it (src-tauri/src/karaoke.rs). */
export interface LetrasBackend {
  /** `puede`: the pack installed writes lyrics; `modelo`: Whisper's model is downloaded (else the first lyrics do it) */
  estado(): Promise<{ puede: boolean; modelo: boolean }>
  generar(p: PedidoLetra): Promise<Trabajo>
  estadoDe(clave: string): Promise<Trabajo | null>
  cancelar(clave: string): Promise<void>
  resultado(clave: string): Promise<LetraMotor | null>
  onTrabajo(fn: (t: Trabajo) => void): () => void
}

function plain(s: string): string {
  return (s || '').normalize('NFKD').toLocaleLowerCase().replace(/\p{M}/gu, '').split(/\s+/).filter(Boolean).join(' ')
}

/** A song by name, like the server's song_key without Deezer's id: "name:<artist>|<title>", plain. */
export function nameKey(artist: string, title: string): string {
  return `name:${plain(artist)}|${plain(title)}`
}

const now = () => Math.round(Date.now() / 10) / 100

export function deMotor(song: Song, l: LetraMotor): LetraGuardada {
  return { clave: nameKey(song.artist, song.title), artist: song.artist, title: song.title, lines: l.lineas, language: l.idioma || '',
           model: l.modelo || '', edited: false, updated: now(), subida: false }
}

/** As the lyrics panel shows lyrics (`offset`: the shift kept on this device, if any). */
export function aLyrics(g: LetraGuardada, offset = 0): Lyrics {
  return { found: true, source: GENERADA, instrumental: false, synced: g.lines, plain: null, key: g.clave, offset,
           generated: { language: g.language, model: g.model, edited: g.edited, updated: g.updated, removed: g.quitadas || [] } }
}

/** The lyrics the server answered as «Generada», as they are kept here. */
export function deServidor(song: Song, l: Lyrics): LetraGuardada | null {
  if (l.source !== GENERADA || !l.synced || !l.generated) return null
  return { clave: nameKey(song.artist, song.title), artist: song.artist, title: song.title,
           lines: l.synced.map((x) => ({ t: x.t, e: x.e ?? x.t, text: x.text, ...(x.palabras ? { palabras: x.palabras } : {}), ...(x.fija ? { fija: true } : {}) })),
           quitadas: l.generated.removed || [],
           language: l.generated.language, model: l.generated.model, edited: l.generated.edited, updated: l.generated.updated, subida: true }
}

/** This version, to the server (and marked as there). The server keeps the newest. */
export async function subir(api: Api, almacen: AlmacenLetras | null, g: LetraGuardada): Promise<LetraGuardada> {
  await api.saveGeneratedLyrics({ artist: g.artist, title: g.title, lines: g.lines, removed: g.quitadas || [], language: g.language, model: g.model,
                                  edited: g.edited, updated: g.updated })
  const hecha = { ...g, subida: true }
  if (almacen) await almacen.guardar(g.clave, hecha).catch(() => {})
  return hecha
}

/** Everything written or corrected here without the server, to it (when the app connects). */
export async function subirPendientes(api: Api, almacen: AlmacenLetras): Promise<number> {
  let n = 0
  for (const g of await almacen.todas().catch(() => [] as LetraGuardada[])) {
    if (g.subida) continue
    try {
      await subir(api, almacen, g)
      n++
    } catch (_) {
      return n   // without the server: the next time
    }
  }
  return n
}

/**
 * The server's answer and what this PC keeps, put together: the newest version of the generated lyrics wins and the
 * other side gets it. A source with lyrics synced (Deezer, LRCLIB) always wins over generated ones.
 */
export async function juntar(song: Song, delServidor: Lyrics, api: Api, almacen: AlmacenLetras | null): Promise<Lyrics> {
  if (!almacen) return delServidor
  const clave = nameKey(song.artist, song.title)
  const mia = await almacen.leer(clave).catch(() => null)
  if (delServidor.synced && delServidor.source !== GENERADA) return delServidor
  const suya = deServidor(song, delServidor)
  if (suya && (!mia || suya.updated >= mia.updated)) {
    if (!mia || suya.updated > mia.updated) await almacen.guardar(clave, suya).catch(() => {})
    return delServidor
  }
  if (!mia) return delServidor
  if (!suya && mia.subida) {
    // the server had it and no longer has it: somebody took it away
    await almacen.borrar(clave).catch(() => {})
    return delServidor
  }
  // ours is newer (or the server never had it): it goes up
  subir(api, almacen, mia).catch(() => {})
  return { ...aLyrics(mia, delServidor.offset), key: delServidor.key }
}

/** The lyrics kept in this PC for a song, if any (no server, or the server could not be asked). */
export async function guardada(song: Song, almacen: AlmacenLetras | null | undefined): Promise<LetraGuardada | null> {
  if (!almacen) return null
  return almacen.leer(nameKey(song.artist, song.title)).catch(() => null)
}

/**
 * The lyrics being written on this computer: asked for from the lyrics panel, followed until the pack finishes even if
 * the panel closes, then kept (in the PC, and on the server if there is one).
 */
export class GeneradorLetras {
  readonly state = reactive({
    /** what the installed pack can do (null: not asked yet) */
    estado: null as { puede: boolean; modelo: boolean } | null,
    /** how each song's lyrics go, by the song's key */
    trabajos: {} as Record<string, Trabajo>,
    /** lyrics finished, by name key: the panel reloads when its song's change */
    hechas: {} as Record<string, number>
  })
  private readonly canciones = new Map<string, Song>()
  readonly motor: LetrasBackend
  readonly almacen: AlmacenLetras
  private readonly o: { api: () => Api | null; url: (s: Song) => Promise<string>; notify: (text: string, error?: boolean) => void }

  constructor(motor: LetrasBackend, almacen: AlmacenLetras, o: GeneradorLetras['o']) {
    this.motor = motor
    this.almacen = almacen
    this.o = o
    motor.onTrabajo((t) => {
      this.state.trabajos[t.clave] = t
      if (t.estado === 'lista') this.terminada(t.clave).catch((err) => this.o.notify(`No se pudo guardar la letra: ${err?.message || err}`, true))
      else if (t.estado === 'error' && this.canciones.has(t.clave)) {
        this.o.notify(`No se pudo generar la letra de «${this.canciones.get(t.clave)!.title}»: ${t.error || 'error'}`, true)
      }
    })
  }

  async refresh() {
    this.state.estado = await this.motor.estado().catch(() => null)
    return this.state.estado
  }

  trabajo(song: Song): Trabajo | undefined {
    return this.state.trabajos[song.key]
  }

  async generar(song: Song, idioma?: string | null) {
    this.canciones.set(song.key, song)
    const url = await this.o.url(song)
    this.state.trabajos[song.key] = await this.motor.generar({ clave: song.key, url, titulo: `${song.artist} – ${song.title}`, idioma: idioma || null })
  }

  async cancelar(song: Song) {
    await this.motor.cancelar(song.key)
    delete this.state.trabajos[song.key]
    this.canciones.delete(song.key)
  }

  private async terminada(clave: string) {
    const song = this.canciones.get(clave)
    if (!song) return   // asked for from another window: that one keeps it
    this.canciones.delete(clave)
    const hecha = await this.motor.resultado(clave)
    if (!hecha) throw new Error('el paquete no dejó la letra')
    if (!hecha.lineas.length) {
      this.o.notify(`En «${song.title}» no se oye a nadie cantar: no hay letra que escribir.`, true)
      return
    }
    // written again over lyrics corrected by hand: what was corrected and taken away stays so
    const antes = await this.almacen.leer(nameKey(song.artist, song.title)).catch(() => null)
    let g = mezclar(antes, deMotor(song, hecha))
    await this.almacen.guardar(g.clave, g)
    const api = this.o.api()
    if (api) g = await subir(api, this.almacen, g).catch(() => g)
    this.state.hechas[g.clave] = (this.state.hechas[g.clave] || 0) + 1
    this.state.estado = await this.motor.estado().catch(() => this.state.estado)
    this.o.notify(`Letra de «${song.title}» lista${api ? (g.subida ? ', guardada también en el servidor' : ' (se subirá al servidor cuando se pueda)') : ''}.`)
  }
}

/**
 * Lyrics corrected by hand: each line's text as it was typed (an empty one goes, as if taken away). The editor marks
 * the lines it changed as `fija` and drops their word times (the karaoke then spreads them by syllables); `quitadas`:
 * the lines taken away now.
 */
export function corregida(antes: LetraGuardada, lineas: LineaGenerada[], quitadas: Tramo[] = []): LetraGuardada {
  const vacias = lineas.filter((l) => !l.text.trim() && l.fija).map((l) => ({ t: l.t, e: l.e }))
  const lines = lineas
    .map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() }))
    .filter((l) => l.text)
    .map((l) => ({ t: l.t, e: l.e, text: l.text, ...(l.palabras?.length ? { palabras: l.palabras } : {}), ...(l.fija ? { fija: true } : {}) }))
    .sort((a, b) => a.t - b.t)
  return { ...antes, lines, quitadas: [...(antes.quitadas || []), ...quitadas, ...vacias], edited: true,
           updated: Math.max(now(), antes.updated + 0.01), subida: false }
}

/** At least half of `l` falls inside `t` (a line written again where one was corrected or taken away). */
function tapada(l: Tramo, t: Tramo): boolean {
  const largo = Math.max(0.05, l.e - l.t)
  return Math.min(l.e, t.e) - Math.max(l.t, t.t) >= largo / 2 || (l.t >= t.t && l.t < t.e && l.e <= t.e)
}

/**
 * Lyrics written again over ones corrected by hand: the new ones, except where a line was corrected (it stays as it was)
 * or taken away (it does not come back). Without corrections, the new ones as they are.
 */
export function mezclar(antes: LetraGuardada | null, nueva: LetraGuardada): LetraGuardada {
  const marcadas = !!antes?.lines.some((l) => l.fija) || !!antes?.quitadas?.length
  // corrected before lines were marked: the karaoke gives every line its word times and the editor drops them from a
  // line whose text it changes, so the lines without them are the ones corrected
  const fijas = antes ? antes.lines.filter((l) => l.fija || (antes.edited && !marcadas && !l.palabras?.length)).map((l) => ({ ...l, fija: true })) : []
  const quitadas = antes?.quitadas || []
  if (!fijas.length && !quitadas.length) return nueva
  const nuevas = nueva.lines.filter((l) => !fijas.some((f) => tapada(l, f)) && !quitadas.some((q) => tapada(l, q)))
  return { ...nueva, lines: [...fijas, ...nuevas].sort((a, b) => a.t - b.t), quitadas, edited: true }
}

/** A line cut in two where the caret is: with its words' times the second half starts at its first word, else at the
 *  share of the letters. */
export function partir(l: LineaGenerada, donde: number): [LineaGenerada, LineaGenerada] | null {
  const a = l.text.slice(0, donde).trim()
  const b = l.text.slice(donde).trim()
  if (!a || !b) return null
  let corte = l.t + (l.e - l.t) * (donde / Math.max(1, l.text.length))
  let pa: Palabra[] | undefined
  let pb: Palabra[] | undefined
  const tokens = (x: string) => x.toLocaleLowerCase().replace(/[^\p{L}\p{N}\s']/gu, '').split(/\s+/).filter(Boolean)
  if (l.palabras?.length && tokens(l.palabras.map((p) => p.w).join(' ')).join(' ') === tokens(l.text).join(' ')) {
    const n = tokens(a).length
    pa = l.palabras.slice(0, n)
    pb = l.palabras.slice(n)
    if (pb.length) corte = pb[0].t
  }
  const r = (x: number) => Math.round(x * 100) / 100
  return [{ t: l.t, e: r(corte), text: a, ...(pa?.length ? { palabras: pa } : {}) },
          { t: r(corte), e: l.e, text: b, ...(pb?.length ? { palabras: pb } : {}) }]
}

/** Two lines made one (the first's start, the second's end, their words one after the other). The second's capital
 *  was the line's (the pack starts every line with one): lower when the first does not end a sentence. */
export function unir(a: LineaGenerada, b: LineaGenerada): LineaGenerada {
  const palabras = a.palabras && b.palabras ? [...a.palabras, ...b.palabras] : undefined
  let segunda = b.text.trim()
  const primera = segunda.split(/\s/)[0]
  if (!/[.!?…:]$/.test(a.text.trim()) && primera.length > 1 && primera !== primera.toLocaleUpperCase()) {
    segunda = segunda[0].toLocaleLowerCase() + segunda.slice(1)
  }
  return { t: a.t, e: Math.max(a.e, b.e), text: `${a.text.trim()} ${segunda}`.trim(), ...(palabras ? { palabras } : {}) }
}
