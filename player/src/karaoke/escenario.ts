/**
 * The stage (the TV): it takes the queue's first song, says who sings it next with a countdown, plays it (the
 * instrumental, or the original voice under it at the volume chosen) and listens to the microphone to draw the
 * singer's voice over the melody's notes; then the next one. Without a player bar: only the volume and leaving (a song
 * left halfway goes to the history as cancelled).
 *
 * It runs where it sounds: in the table's window (one screen: the stage over it, the queue opened on top) or in a
 * window of its own on the other screen (two screens: the TV). Then the table's window holds an `Escenario` that is
 * only a remote control: what the stage is doing comes through `CanalEscenario` and what to do goes back.
 */
import { inject, markRaw, reactive, watch, type InjectionKey } from 'vue'
import { MICRO_DEFECTO, rondas, type Linea, type Ronda } from './actuacion.ts'
import { midi, notas, rango, suavizada, type Melodia, type Nota } from './melodia.ts'
import { CENTRO_VENTANA, Micro, RMS_MIN } from './micro.ts'
import type { Mesa, Turno } from './mesa.ts'
import type { CancionKaraoke } from './procesado.ts'
import { avance } from './procesado.ts'

export type Fase =
  /** not open */
  | 'cerrado'
  /** nothing in the queue that can be sung (empty, or missing who sings) */
  | 'vacia'
  /** «Siguiente: X canta Y»: preparing it if it is not ready, then the countdown */
  | 'siguiente'
  /** loading its sound */
  | 'cargando'
  | 'cantando'
  /** sung: a moment for the applause, then the next */
  | 'fin'

/** What the stage shows, as the table's window sees it too. */
export interface Vista {
  fase: Fase
  /** the song on the stage (the queue's first) */
  turno: Turno | null
  ronda: number
  rondas: number
  /** who sings this round */
  cantan: string[]
  /** seconds left of the countdown (null while it is being prepared) */
  cuenta: number | null
  /** how the song is being prepared (0–1), while it is not ready */
  preparando: number | null
  error: string
  /** the second of the song and its length */
  tiempo: number
  duracion: number
  volumen: number
  volumenVoz: number
  /** the microphone's name, or why there is none */
  micro: string
  sinMicro: boolean
  /** the sound is waiting for a click (a window opened without one cannot play) */
  bloqueado: boolean
}

/** Messages between the table's window and the stage's. */
export type Mensaje =
  | { a: 'escenario'; vista: Vista }
  | { a: 'escenario'; cerrado: true }
  | { a: 'mesa'; orden: 'ya' | 'saltar' | 'salir' | 'siguiente' }
  | { a: 'mesa'; orden: 'volumen' | 'volumenVoz'; valor: number }

export interface CanalEscenario {
  enviar(m: Mensaje): void
  escuchar(fn: (m: Mensaje) => void): () => void
}

/** How the app puts the stage on screen. */
export interface PantallasKaraoke {
  /** the stage in a window of its own on another screen, if there is one: whether it opened */
  abrirFuera(): Promise<boolean>
  /** the window (the table's or the stage's) to the whole screen, or back */
  pantallaCompleta(on: boolean): Promise<void>
  /** the stage's own window closes itself */
  cerrarse?(): Promise<void>
  canal: CanalEscenario
}

/** A point of the singer's voice: the second of the song and the pitch (MIDI; NaN quiet or without a clear pitch). */
export interface PuntoVoz { t: number; m: number }

/** What the stage draws of the song now on it. */
export interface Partitura {
  notas: Nota[]
  /** the melody's pitch per frame (MIDI, smoothed), and its frame */
  tono: number[]
  hop: number
  rango: { min: number; max: number }
  lineas: Linea[]
  /** the lines are not the song's own times (only its text, spread over the song) */
  aproximada: boolean
  rondas: Ronda[]
}

const CUENTA = 10
const CUENTA_RONDA = 6
const APLAUSO = 6
/** the singer's voice drawn this far back (seconds) */
const RASTRO = 4

const PREFS = 'reproductor.karaoke.escenario'
function prefs(): { volumen: number; volumenVoz: number } {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS) || 'null')
    if (p) return { volumen: num(p.volumen, 0.9), volumenVoz: num(p.volumenVoz, 0.35) }
  } catch (_) {}
  return { volumen: 0.9, volumenVoz: 0.35 }
}
const num = (v: unknown, d: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d)

/** The lyrics a song is sung with: its own lines, or only its text spread evenly over the song (marked so). */
export function lineasDe(t: Pick<Turno, 'lineas' | 'texto'>, duracion: number): { lineas: Linea[]; aproximada: boolean } {
  if (t.lineas?.length) return { lineas: t.lineas, aproximada: false }
  const textos = (t.texto || '').split('\n').map((s) => s.trim()).filter(Boolean)
  if (!textos.length || !duracion) return { lineas: [], aproximada: false }
  const a = duracion * 0.08
  const paso = (duracion * 0.84) / textos.length
  return { lineas: textos.map((text, i) => ({ t: a + i * paso, text })), aproximada: true }
}

export class Escenario {
  readonly state: Vista = reactive({
    fase: 'cerrado' as Fase, turno: null, ronda: 0, rondas: 0, cantan: [], cuenta: null, preparando: null, error: '',
    tiempo: 0, duracion: 0, ...prefs(), micro: '', sinMicro: false, bloqueado: false
  })
  /** open on the other screen: this one only says what to do */
  fuera = false
  /** what is drawn (not reactive: the drawing reads it every frame) */
  partitura: Partitura | null = null
  readonly voz: PuntoVoz[] = markRaw([])

  private ctx: AudioContext | null = null
  private micro: Micro | null = null
  private master: GainNode | null = null
  private gVoz: GainNode | null = null
  private fuentes: AudioBufferSourceNode[] = []
  private inicio = 0
  private sonido: { inst: AudioBuffer; voz: AudioBuffer | null; meta: CancionKaraoke['meta'] } | null = null
  private corriendo = 0
  private siguienteYa: (() => void) | null = null
  private finCancion: (() => void) | null = null
  private apagarCanal: (() => void) | null = null
  private apagarVista: (() => void) | null = null
  private reloj: any = null
  private readonly antes?: () => void
  private readonly ventana: boolean

  /**
   * `mesa`: the table (its queue, its history); `pantallas`: how the app shows the stage (none: always in this window);
   * `antes`: done before it opens (the app's music paused); `ventana`: this is the stage's own window (it obeys the
   * table's through the channel and tells it what it shows).
   */
  readonly mesa: Mesa
  readonly pantallas: PantallasKaraoke | null

  constructor(mesa: Mesa, pantallas: PantallasKaraoke | null = null, o: { antes?: () => void; ventana?: boolean } = {}) {
    this.mesa = mesa
    this.pantallas = pantallas
    this.antes = o.antes
    this.ventana = !!o.ventana
  }

  // ---- opening and leaving ----

  /** The stage on: on the other screen if there is one, else over this window. */
  async abrir() {
    if (this.state.fase !== 'cerrado') return
    this.antes?.()
    if (this.pantallas && await this.pantallas.abrirFuera().catch(() => false)) {
      this.fuera = true
      this.state.fase = 'siguiente'
      this.apagarCanal = this.pantallas.canal.escuchar((m) => {
        if (m.a !== 'escenario') return
        if ('cerrado' in m) { this.fuera = false; this.apagarCanal?.(); this.apagarCanal = null; this.state.fase = 'cerrado'; return }
        Object.assign(this.state, m.vista)
      })
      return
    }
    await this.pantallas?.pantallaCompleta(true).catch(() => {})
    this.empezar()
  }

  /** Runs the stage here (the stage's own window calls it at once; it obeys the table through the channel). */
  empezar() {
    if (this.ventana && this.pantallas && !this.apagarCanal) {
      this.apagarCanal = this.pantallas.canal.escuchar((m) => {
        if (m.a !== 'mesa') return
        if (m.orden === 'volumen' || m.orden === 'volumenVoz') { (m.orden === 'volumen' ? this.volumen : this.volumenVoz).call(this, (m as any).valor); return }
        if (m.orden === 'ya') this.ya()
        else if (m.orden === 'saltar') this.saltar()
        else if (m.orden === 'siguiente') this.ya()
        else if (m.orden === 'salir') this.salir()
      })
      // what it shows, to the table's window, a few times a second (and at each change of what it is doing)
      this.reloj = setInterval(() => this.contar(), 250)
      this.apagarVista = watch(() => [this.state.fase, this.state.ronda, this.state.cuenta, this.state.turno?.id, this.state.preparando, this.state.volumen, this.state.volumenVoz],
        () => this.contar())
    }
    const yo = ++this.corriendo
    this.bucle(yo).catch((err) => { if (yo === this.corriendo) { this.state.error = String(err?.message || err); this.state.fase = 'vacia' } })
  }

  private contar() {
    if (!this.pantallas || this.fuera || this.state.fase === 'cerrado') return
    this.state.tiempo = this.tiempo()
    this.pantallas.canal.enviar({ a: 'escenario', vista: JSON.parse(JSON.stringify(this.state)) })
  }

  /** Leaves the stage: a song halfway goes to the history as cancelled. */
  async salir() {
    if (this.fuera) { this.pantallas?.canal.enviar({ a: 'mesa', orden: 'salir' }); return }
    const t = this.state.turno
    if (t && this.state.fase === 'cantando') this.mesa.registrar(t.id, 'cancelada', null)
    this.corriendo++
    this.parar()
    this.micro?.cerrar()
    this.micro = null
    clearInterval(this.reloj)
    this.apagarVista?.()
    this.apagarVista = null
    this.state.fase = 'cerrado'
    this.state.turno = null
    this.partitura = null
    if (this.pantallas) {
      this.pantallas.canal.enviar({ a: 'escenario', cerrado: true })
      this.apagarCanal?.()
      this.apagarCanal = null
      await this.pantallas.pantallaCompleta(false).catch(() => {})
      await this.pantallas.cerrarse?.().catch(() => {})
    }
    this.ctx?.close().catch(() => {})
    this.ctx = null
  }

  /** The countdown (or the applause) ends now. */
  ya() {
    if (this.fuera) { this.pantallas?.canal.enviar({ a: 'mesa', orden: 'ya' }); return }
    this.siguienteYa?.()
  }

  /** The song waiting its turn (not ready, or nobody there) goes to the end of the queue; the next one comes. */
  saltar() {
    if (this.fuera) { this.pantallas?.canal.enviar({ a: 'mesa', orden: 'saltar' }); return }
    const t = this.state.turno
    if (!t || (this.state.fase !== 'siguiente' && this.state.fase !== 'cargando')) return
    this.mesa.mover(t.id, this.mesa.state.cola.length)
    const yo = ++this.corriendo
    this.siguienteYa = null
    this.bucle(yo).catch(() => {})
  }

  volumen(v: number) {
    this.state.volumen = Math.max(0, Math.min(1, v))
    if (this.fuera) { this.pantallas?.canal.enviar({ a: 'mesa', orden: 'volumen', valor: this.state.volumen }); return }
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.state.volumen, this.ctx.currentTime, 0.03)
    this.guardarPrefs()
  }

  volumenVoz(v: number) {
    this.state.volumenVoz = Math.max(0, Math.min(1, v))
    if (this.fuera) { this.pantallas?.canal.enviar({ a: 'mesa', orden: 'volumenVoz', valor: this.state.volumenVoz }); return }
    if (this.gVoz && this.ctx && this.sonido) this.gVoz.gain.setTargetAtTime(this.ganancia() * this.state.volumenVoz, this.ctx.currentTime, 0.03)
    this.guardarPrefs()
  }

  private guardarPrefs() {
    try { localStorage.setItem(PREFS, JSON.stringify({ volumen: this.state.volumen, volumenVoz: this.state.volumenVoz })) } catch (_) {}
  }

  /** The sound waiting for a click: the click. */
  async desbloquear() {
    await this.ctx?.resume().catch(() => {})
    this.state.bloqueado = this.ctx?.state !== 'running'
  }

  // ---- the songs, one after the other ----

  private async bucle(yo: number) {
    const vivo = () => yo === this.corriendo
    while (vivo()) {
      this.parar()
      this.state.error = ''
      const turno = this.mesa.state.cola.find((t) => this.mesa.completo(t)) || null
      this.state.turno = turno ? JSON.parse(JSON.stringify(turno)) : null
      if (!turno) {
        this.state.fase = 'vacia'
        await this.esperarCola(vivo)
        continue
      }
      // «Siguiente»: ready first (it may still be preparing), then the countdown
      this.state.fase = 'siguiente'
      this.state.ronda = 0
      this.state.rondas = turno.modo === 'duelo' ? 2 : 1
      this.state.cantan = turno.modo === 'duelo' ? [turno.cantantes[0]] : turno.cantantes
      this.state.cuenta = null
      const cancion = await this.lista(turno, vivo)
      if (!vivo()) return
      if (!cancion) continue
      const cargada = this.cargar(turno, cancion, vivo)
      // the microphone too (the first time it may ask for permission: better during the countdown)
      const micro = this.abrirMicro()
      await this.cuentaAtras(CUENTA, vivo)
      if (!vivo()) return
      this.state.fase = 'cargando'
      try { await cargada } catch (err: any) {
        if (!vivo()) return
        this.state.error = `No se pudo cargar «${turno.cancion.title}»: ${err?.message || err}`
        this.state.fase = 'siguiente'
        await this.cuentaAtras(CUENTA, vivo)
        if (vivo()) this.mesa.mover(turno.id, this.mesa.state.cola.length)
        continue
      }
      // a permission nobody answers does not hold the song: it is sung without the voice's line until it is given
      await Promise.race([micro, new Promise((r) => setTimeout(r, 8000))])
      const rs = this.partitura!.rondas
      this.state.rondas = rs.length
      let entera = true
      for (let r = 0; r < rs.length && vivo(); r++) {
        this.state.ronda = r
        this.state.cantan = rs[r].partes.map((p) => p.participante)
        if (r > 0) {
          this.state.fase = 'siguiente'
          await this.cuentaAtras(CUENTA_RONDA, vivo)
          if (!vivo()) return
        }
        this.state.fase = 'cantando'
        entera = await this.cantar(vivo)
      }
      if (!vivo()) return
      // sung: to the history (the score comes with the scoring); then a moment for the applause
      this.mesa.registrar(turno.id, entera ? 'terminada' : 'cancelada', null)
      this.state.fase = 'fin'
      this.state.cantan = turno.cantantes
      await this.cuentaAtras(APLAUSO, vivo)
    }
  }

  /** Waits until the queue has a song that can be sung. */
  private esperarCola(vivo: () => boolean): Promise<void> {
    return new Promise((ok) => {
      const parar = watch(() => this.mesa.state.cola.some((t) => this.mesa.completo(t)), (hay) => { if (hay || !vivo()) { parar(); ok() } })
      const mirar = setInterval(() => { if (!vivo()) { clearInterval(mirar); parar(); ok() } }, 500)
      this.siguienteYa = () => { clearInterval(mirar); parar(); ok() }
    })
  }

  /** The song ready to sing: asked for until the heavy work has it (showing how it goes). Null: it failed, the queue
   *  changed, or the stage closed. */
  private async lista(turno: Turno, vivo: () => boolean): Promise<CancionKaraoke | null> {
    const p = this.mesa.procesado
    if (!p) throw new Error('Este equipo no prepara canciones para el karaoke.')
    const clave = turno.cancion.key
    for (;;) {
      if (!vivo()) return null
      // the queue's first is another now (moved, removed): start over
      if (this.mesa.state.cola.find((t) => this.mesa.completo(t))?.id !== turno.id) return null
      const c = await p.cancion(clave).catch(() => null)
      if (c) { this.state.preparando = null; return c }
      const [w] = await p.backend.estados([clave]).catch(() => [])
      if (w?.estado === 'error') this.state.error = `No se pudo preparar: ${w.error || 'error'}. Pásala al final de la cola o reinténtala en la Mesa.`
      else this.state.error = ''
      this.state.preparando = w ? avance(w) : 0
      await new Promise((r) => setTimeout(r, 1000))
    }
  }

  /** `segundos` of countdown on `state.cuenta` (ya() ends it). */
  private cuentaAtras(segundos: number, vivo: () => boolean): Promise<void> {
    return new Promise((ok) => {
      const fin = Date.now() + segundos * 1000
      this.state.cuenta = segundos
      const acabar = () => { clearInterval(tic); this.siguienteYa = null; this.state.cuenta = 0; ok() }
      const tic = setInterval(() => {
        if (!vivo()) { clearInterval(tic); ok(); return }
        const queda = Math.max(0, Math.ceil((fin - Date.now()) / 1000))
        this.state.cuenta = queda
        if (!queda) acabar()
      }, 100)
      this.siguienteYa = acabar
    })
  }

  private audio(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' })
      this.master = this.ctx.createGain()
      this.master.gain.value = this.state.volumen
      this.master.connect(this.ctx.destination)
    }
    return this.ctx
  }

  /** The song's sound and melody, read while the countdown runs. */
  private async cargar(turno: Turno, c: CancionKaraoke, vivo: () => boolean) {
    const ctx = this.audio()
    const leer = async (url: string) => {
      const r = await fetch(url)
      if (!r.ok) throw new Error(`${r.status}`)
      return ctx.decodeAudioData(await r.arrayBuffer())
    }
    const [inst, voz, mel] = await Promise.all([
      leer(c.instrumental),
      turno.voz ? leer(c.voz) : Promise.resolve(null),
      fetch(c.melodia).then((r) => (r.ok ? r.json() as Promise<Melodia> : { hop: 0.01, f0: [] }))
    ])
    const ns = notas(mel)
    const duracion = inst.duration
    const { lineas, aproximada } = lineasDe(turno, duracion)
    if (!vivo()) return
    this.sonido = { inst, voz, meta: c.meta }
    this.partitura = markRaw({ notas: ns, tono: suavizada(mel), hop: mel.hop || 0.01, rango: rango(ns), lineas, aproximada, rondas: rondas(turno, lineas, [MICRO_DEFECTO]) })
    this.state.duracion = duracion
  }

  private async abrirMicro() {
    if (this.micro) return
    const ctx = this.audio()
    try {
      this.micro = await Micro.abrir(ctx, (m) => {
        if (this.state.fase !== 'cantando') return
        // the moment of the song the singer sang it: the window's centre, less what the sound takes to come out
        const t = m.t - CENTRO_VENTANA - this.salida() - this.inicio
        this.voz.push({ t, m: m.f0 > 0 && m.rms >= RMS_MIN ? midi(m.f0) : NaN })
        while (this.voz.length && this.voz[0].t < t - RASTRO) this.voz.shift()
      })
      this.state.micro = this.micro.nombre
      this.state.sinMicro = false
    } catch (err: any) {
      this.state.sinMicro = true
      this.state.micro = err?.name === 'NotAllowedError' ? 'El micro no tiene permiso' : err?.name === 'NotFoundError' ? 'No hay ningún micro' : `Sin micro: ${err?.message || err}`
    }
  }

  /** What the sound takes from the audio clock to the speakers (seconds). */
  private salida(): number {
    const c = this.ctx as (AudioContext & { outputLatency?: number }) | null
    return c ? (c.outputLatency || 0) + (c.baseLatency || 0) : 0
  }

  /** The song's parts were lowered so the voice does not clip: at 1/ganancia they sound as the song. */
  private ganancia(): number {
    const g = this.sonido?.meta.ganancia
    return g && g > 0 ? Math.min(4, 1 / g) : 1
  }

  /** Plays the song once (a round); whether it was sung to the end. */
  private async cantar(vivo: () => boolean): Promise<boolean> {
    const ctx = this.audio()
    if (ctx.state !== 'running') await ctx.resume().catch(() => {})
    if (ctx.state !== 'running') {
      // a window opened without a click cannot play: one click on the stage and it starts
      this.state.bloqueado = true
      await new Promise<void>((ok) => {
        const mirar = setInterval(() => { if (ctx.state === 'running' || !vivo()) { clearInterval(mirar); ok() } }, 200)
      })
      this.state.bloqueado = false
      if (!vivo()) return false
    }
    const s = this.sonido!
    this.voz.length = 0
    const gInst = ctx.createGain()
    gInst.gain.value = this.ganancia()
    gInst.connect(this.master!)
    const inst = ctx.createBufferSource()
    inst.buffer = s.inst
    inst.connect(gInst)
    this.fuentes = [inst]
    if (s.voz) {
      this.gVoz = ctx.createGain()
      this.gVoz.gain.value = this.ganancia() * this.state.volumenVoz
      this.gVoz.connect(this.master!)
      const v = ctx.createBufferSource()
      v.buffer = s.voz
      v.connect(this.gVoz)
      this.fuentes.push(v)
    }
    this.inicio = ctx.currentTime + 0.15
    for (const f of this.fuentes) f.start(this.inicio)
    return new Promise<boolean>((ok) => {
      this.finCancion = () => ok(false)
      inst.onended = () => { this.finCancion = null; ok(vivo()) }
    })
  }

  /** The second of the song heard now (what the speakers give out). */
  tiempo(): number {
    if (!this.ctx || this.state.fase !== 'cantando') return 0
    return Math.max(0, this.ctx.currentTime - this.inicio - this.salida())
  }

  private parar() {
    for (const f of this.fuentes) { f.onended = null; try { f.stop() } catch (_) {} ; try { f.disconnect() } catch (_) {} }
    this.fuentes = []
    this.gVoz = null
    this.finCancion?.()
    this.finCancion = null
  }
}

/** The stage, for the karaoke's pages (the Shell provides it with the table). */
export const ESCENARIO: InjectionKey<Escenario> = Symbol('karaoke-escenario')
export function useEscenario(): Escenario | null {
  return inject(ESCENARIO, null)
}
