/**
 * The karaoke's heavy work, as the app gives it: each song of the karaoke's queue separated (instrumental and voice)
 * and its melody measured before it is sung, one at a time and in the order of the queue, by the karaoke pack
 * (karaoke/paquete, downloaded apart the first time). For now only the desktop app does it (`KaraokeBackend`); the
 * pages say which songs, in order, at each change of the queue (`setCola`), and follow how each one goes.
 */
import { reactive } from 'vue'
import type { LetrasBackend } from '../lib/generadas.ts'

/** A song for the karaoke: its key, the URL it plays from (the app fetches it from there) and its name; `cancion`, the
 *  song as the pages show it, kept with what is prepared (for the list of songs prepared). */
export interface Pedido { clave: string; url: string; titulo?: string; cancion?: unknown }

/** A song prepared, in the cache: its key, the song as it was sent (null if it was prepared before it was kept), when
 *  it was last sung or prepared (ms) and how much it takes. */
export interface Preparada { clave: string; cancion: unknown | null; usado: number; bytes: number }

/** `modelo` (Whisper's model downloading) and `transcribiendo` only while writing a song's lyrics (generadas.ts) */
export type Estado = 'pendiente' | 'obteniendo' | 'leyendo' | 'separando' | 'melodia' | 'guardando' | 'modelo' | 'transcribiendo' | 'lista' | 'error'

/** How a song goes; `progreso` is 0–1 within the step. */
export interface Trabajo {
  clave: string
  estado: Estado
  progreso: number
  error: string | null
  /** where it was separated: 'dml' (the GPU) or 'cpu' */
  dispositivo: string | null
}

export interface KaraokeStatus {
  /** the pack installed (karaoke-v…), if any */
  installed: string | null
  /** what it carries: its version, the model, onnxruntime's, when it was built */
  info: { paquete?: string; modelo?: string; onnxruntime?: string; built?: string } | null
  /** the songs prepared: how much they take, how many, the limit now (less than the chosen one if the disk is short) */
  cache: { bytes: number; canciones: number; limite: number; elegido: number }
  /** how long processing takes against the song's length on this computer (none until a song is done) */
  velocidad: number | null
  /** the song being processed now */
  procesando: string | null
}

/** What the karaoke made of a song: its meta.json and where its files are. */
export interface MetaCancion {
  paquete: string
  modelo: string
  dispositivo: string
  duracion: number
  /** both parts were lowered alike so the voice does not clip: played at 1/ganancia they are the song's volume */
  ganancia: number
  con_voz: number
}

export interface CancionKaraoke {
  instrumental: string
  voz: string
  melodia: string
  meta: MetaCancion
}

export interface KaraokeBackend {
  status(): Promise<KaraokeStatus>
  /** the newest pack published, and how big it is */
  latest(): Promise<{ tag: string; size: number }>
  install(): Promise<string>
  onInstallProgress(fn: (p: { done: number; total: number }) => void): () => void
  /** the songs the karaoke will sing, in order (all of them, at each change); how each one goes */
  setCola(pedidos: Pedido[]): Promise<Trabajo[]>
  estados(claves: string[]): Promise<Trabajo[]>
  reintentar(clave: string): Promise<void>
  onTrabajo(fn: (t: Trabajo) => void): () => void
  /** a song ready to sing (null if it is not); it counts as sung now (the cache keeps the last sung) */
  cancion(clave: string): Promise<CancionKaraoke | null>
  /** the songs prepared, the last sung first (an app that cannot say, none) */
  preparadas?(): Promise<Preparada[]>
  /** a song taken out of the cache (not one of the queue) */
  borrarPreparada?(clave: string): Promise<void>
  /** the cache's limit (bytes; null: the default, 5 GB) */
  setLimite(bytes: number | null): Promise<void>
  vaciar(): Promise<void>
  /** somebody is singing: what is prepared meanwhile gives way (the sound and the drawing go first) */
  cantando?(si: boolean): Promise<void>
  /** the pack writing the lyrics no source has (0.2.0 on), when the app can */
  letras?: LetrasBackend
}

/** How far along a song is, as a whole (0–1): fetching and reading are quick, separating is most of it. */
export function avance(t: Pick<Trabajo, 'estado' | 'progreso'>): number {
  const pasos: Record<Estado, [number, number]> = {
    pendiente: [0, 0], obteniendo: [0, 0.05], leyendo: [0.05, 0.08], separando: [0.08, 0.92], melodia: [0.92, 0.96],
    guardando: [0.96, 1], lista: [1, 1], error: [0, 0],
    // the lyrics' steps come after the separation (the lyrics panel draws them itself)
    modelo: [1, 1], transcribiendo: [1, 1]
  }
  const [a, b] = pasos[t.estado]
  return a + (b - a) * Math.min(1, Math.max(0, t.progreso || 0))
}

/**
 * How long until each song of the queue is ready (seconds; 0 ready, null failed). The one being processed is finished
 * first wherever it is in the queue (moving songs does not stop it): what is left of it; then each one waiting, in the
 * queue's order, what the ones before it take plus its own. `velocidad` is this computer's (seconds of processing per
 * second of song), `duracion` each song's length (seconds).
 */
export function esperas(cola: { clave: string; duracion: number }[], trabajos: Record<string, Trabajo | undefined>,
  velocidad: number | null): Record<string, number | null> {
  const v = velocidad ?? 1 // nothing measured yet: as long as the song (a computer without a GPU)
  const out: Record<string, number | null> = {}
  const resto = (c: { duracion: number }, t?: Trabajo) => c.duracion * v * (1 - (t ? avance(t) : 0))
  let antes = 0
  for (const c of cola) {
    const t = trabajos[c.clave]
    if (t?.estado === 'lista') out[c.clave] = 0
    else if (t?.estado === 'error') out[c.clave] = null
    else if (t && t.estado !== 'pendiente') { antes += resto(c, t); out[c.clave] = Math.round(antes) }
  }
  for (const c of cola) {
    if (c.clave in out) continue
    antes += resto(c, trabajos[c.clave])
    out[c.clave] = Math.round(antes)
  }
  return out
}

export class KaraokeProcesado {
  readonly backend: KaraokeBackend
  readonly state = reactive({
    status: null as KaraokeStatus | null,
    latest: null as { tag: string; size: number } | null,
    installing: false,
    progress: { done: 0, total: 0 },
    error: '',
    /** how each song of the queue goes, by its key */
    trabajos: {} as Record<string, Trabajo>,
    /** how the listening of each song goes (its lyrics fitted to its voice), by its key */
    letras: {} as Record<string, Trabajo>,
    /** the songs prepared (null until known, or if the app cannot say) */
    preparadas: null as Preparada[] | null
  })

  constructor(backend: KaraokeBackend) {
    this.backend = backend
    backend.onInstallProgress((p) => { this.state.progress = p })
    backend.letras?.onTrabajo((t) => { this.state.letras[t.clave] = t })
    backend.onTrabajo((t) => {
      this.state.trabajos[t.clave] = t
      // a song finished (or failed) changes the cache and which one is being processed
      if (t.estado === 'lista' || t.estado === 'error') this.refresh().catch(() => {})
    })
  }

  async refresh(): Promise<KaraokeStatus> {
    this.state.status = await this.backend.status()
    this.cargarPreparadas()
    return this.state.status
  }

  /** The songs prepared, again (at each one finished, emptied or trimmed). */
  async cargarPreparadas(): Promise<void> {
    if (!this.backend.preparadas) return
    try { this.state.preparadas = await this.backend.preparadas() } catch (_) {}
  }

  /** Whether a song is prepared (in the cache), by its key. */
  preparada(clave: string): boolean {
    return !!this.state.preparadas?.some((p) => p.clave === clave) || this.state.trabajos[clave]?.estado === 'lista'
  }

  async borrarPreparada(clave: string): Promise<void> {
    await this.backend.borrarPreparada?.(clave)
    await this.refresh()
  }

  /** The newest pack published. Not finding one only matters while there is none installed. */
  async findLatest(): Promise<void> {
    try {
      this.state.latest = await this.backend.latest()
    } catch (err: any) {
      if (!this.state.status?.installed) this.state.error = err?.message || String(err)
    }
  }

  get updatable(): boolean {
    const s = this.state.status
    return !!s?.installed && !!this.state.latest && this.state.latest.tag !== s.installed
  }

  async install(): Promise<boolean> {
    this.state.installing = true
    this.state.error = ''
    this.state.progress = { done: 0, total: this.state.latest?.size || 0 }
    try {
      await this.backend.install()
      await this.refresh()
      return true
    } catch (err: any) {
      this.state.error = `No se pudo instalar el paquete karaoke: ${err?.message || err}`
      return false
    } finally {
      this.state.installing = false
    }
  }

  /** The karaoke's queue changed: the app processes these, in this order. */
  async setCola(pedidos: Pedido[]): Promise<void> {
    const trabajos = await this.backend.setCola(pedidos)
    const nuevos: Record<string, Trabajo> = {}
    for (const t of trabajos) nuevos[t.clave] = t
    this.state.trabajos = nuevos
  }

  trabajo(clave: string): Trabajo | undefined {
    return this.state.trabajos[clave]
  }

  async reintentar(clave: string): Promise<void> {
    delete this.state.trabajos[clave]
    await this.backend.reintentar(clave)
    const [t] = await this.backend.estados([clave])
    if (t) this.state.trabajos[clave] = t
  }

  esperas(cola: { clave: string; duracion: number }[]): Record<string, number | null> {
    return esperas(cola, this.state.trabajos, this.state.status?.velocidad ?? null)
  }

  cancion(clave: string): Promise<CancionKaraoke | null> {
    return this.backend.cancion(clave)
  }

  async setLimite(bytes: number | null): Promise<void> {
    await this.backend.setLimite(bytes)
    await this.refresh()
  }

  async vaciar(): Promise<void> {
    await this.backend.vaciar()
    await this.refresh()
  }
}
