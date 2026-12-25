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
import { MICRO_DEFECTO, lineaEn, rondas, type Linea, type Parte, type Ronda } from './actuacion.ts'
import { midi, notas, rango, suavizada, type Melodia, type Nota } from './melodia.ts'
import { CENTRO_VENTANA, Depurador, Micro, RMS_MIN, firmaAjustes } from './micro.ts'
import type { Desglose, Mesa, Turno } from './mesa.ts'
import { AYUDA, ayudar, nivelDe } from './mesa.ts'
import { Marcador, type Nivel, type Resultado } from './puntuacion.ts'
import type { CancionKaraoke } from './procesado.ts'
import { avance } from './procesado.ts'
import { ENTRADA, retrasoGuardado } from './calibracion.ts'
import { barrasDeLetra, desfaseLetra, notasConLetra } from './letra.ts'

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
  /** its lyrics are being fitted to its voice: what is being done and how far (0–1); it can be sung without waiting */
  letra: { modelo: boolean; progreso: number } | null
  error: string
  /** the second of the song and its length */
  tiempo: number
  duracion: number
  volumen: number
  volumenVoz: number
  /** the microphone's name, or why there is none */
  micro: string
  sinMicro: boolean
  /** the microphone opens but hears nothing at all (muted) while singing */
  microMudo: boolean
  /** the microphone was calibrated with the voice */
  microAjustado: boolean
  /** the sound is waiting for a click (a window opened without one cannot play) */
  bloqueado: boolean
  /** it is scored (not for fun, and the song has a melody to score against) */
  puntua: boolean
  /** each singer's score as it goes: the points, the multiplier and the run of good notes */
  marcador: Record<string, { puntos: number; multi: number; racha: number }>
  /** what the score says now («¡Perfecto!», a run): `n` changes with each one */
  aviso: { texto: string; nivel: Nivel | 'racha'; quien: string; n: number } | null
  /** how each one sang (once their round is over) */
  resultados: Record<string, Resultado>
  /** the song's best before this time (its record) */
  record: { puntos: number; quien: string } | null
  /** when the stage opened: the session's scoreboard counts from here */
  sesionDesde: number
  /** how much the lyrics were moved to fit the voice (seconds; 0: they fitted) */
  ajusteLetra: number
  /** the sound's delay calibrated on this computer (ms), if it was */
  calibrado: number | null
  /** the notes to sing are over (what is left is the song's end): «Terminar» gives the score now */
  acabada: boolean
}

/** Messages between the table's window and the stage's. */
export type Mensaje =
  | { a: 'escenario'; vista: Vista }
  | { a: 'escenario'; cerrado: true }
  | { a: 'mesa'; orden: 'ya' | 'saltar' | 'salir' | 'siguiente' | 'terminar' }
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
  /** how each note was sung (0–1; NaN not yet), for the bars' colour */
  calidad: Float32Array
  /** 1: a note the voice sings with no lyrics there (a long «uoooo», a hum in a break): drawn faint, not scored */
  opcional: Uint8Array
}

/** The notes a part sings (indices of the melody's): all of them, unless the lines are shared out (the duet): then
 *  those of its lines, and those of lines nobody has (an instrumental's backing voices) for everyone. */
export function notasDeParte(notas: Nota[], lineas: Linea[], ronda: Ronda, parte: Parte): number[] {
  const todas = notas.map((_, i) => i)
  if (ronda.partes.length < 2 || !lineas.length) return todas
  return todas.filter((i) => {
    const l = Math.max(0, lineaEn(lineas, notas[i].a + 0.05))
    return parte.lineas.includes(l) || !ronda.partes.some((p) => p.lineas.includes(l))
  })
}

const TEXTO_NIVEL: Record<Nivel, string> = { perfecto: '¡Perfecto!', genial: '¡Genial!', bien: '¡Bien!', casi: 'Casi…', fallo: '¡Ánimo!' }

const CUENTA = 10
const CUENTA_RONDA = 6
/** a note is marked this long after it ends (what the voice takes to arrive) */
const MARGEN = 0.35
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
    fase: 'cerrado' as Fase, turno: null, ronda: 0, rondas: 0, cantan: [], cuenta: null, preparando: null, letra: null, error: '',
    tiempo: 0, duracion: 0, ...prefs(), micro: '', sinMicro: false, microMudo: false, microAjustado: false, bloqueado: false,
    puntua: false, marcador: {}, aviso: null, resultados: {}, record: null, sesionDesde: Date.now(),
    ajusteLetra: 0, calibrado: null, acabada: false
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
  /** the song is sounding (until then, its time is 0: nothing moves while it waits for a click) */
  private sonando = false
  private sonido: { inst: AudioBuffer; voz: AudioBuffer | null; meta: CancionKaraoke['meta'] } | null = null
  private corriendo = 0
  private siguienteYa: (() => void) | null = null
  private finCancion: (() => void) | null = null
  /** ends the song sounding now, as sung (its score with what is left as not sung) */
  private terminarCancion: (() => void) | null = null
  private depurador = new Depurador()
  private apagarCanal: (() => void) | null = null
  private apagarVista: (() => void) | null = null
  private reloj: any = null
  /** the singer's voice this round, its pitch every frame of the song (NaN quiet) */
  private grabacion: Float32Array | null = null
  private marcadores: { parte: Parte; m: Marcador; indices: number[] }[] = []
  private avisos = 0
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
    this.state.sesionDesde = Date.now()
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
        else if (m.orden === 'terminar') this.terminar()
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
    // without the lyrics' lines: four times a second, and the table's window has them
    const { turno } = this.state
    this.pantallas.canal.enviar({ a: 'escenario', vista: JSON.parse(JSON.stringify({ ...this.state, turno: turno && { ...turno, lineas: null, texto: null } })) })
  }

  /** Leaves the stage: a song halfway goes to the history as cancelled. */
  async salir() {
    if (this.fuera) { this.pantallas?.canal.enviar({ a: 'mesa', orden: 'salir' }); return }
    const t = this.state.turno
    if (t && this.state.fase === 'cantando') {
      // left in the song's end (its notes sung, the last round): it counts, with its score
      if (this.state.acabada && this.state.ronda === this.state.rondas - 1) {
        this.acabarRonda()
        this.registrar(t, true)
      } else this.mesa.registrar(t.id, 'cancelada', null)
    }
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

  /** The song sounding ends now, as sung: its score, with the notes left counted as not sung (the song's end, or
   *  enough). In a duel, the next round comes. */
  terminar() {
    if (this.fuera) { this.pantallas?.canal.enviar({ a: 'mesa', orden: 'terminar' }); return }
    if (this.state.fase === 'cantando') this.terminarCancion?.()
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
      this.state.resultados = {}
      this.state.marcador = {}
      this.state.aviso = null
      this.state.puntua = !turno.diversion
      this.ayuda = AYUDA[nivelDe(turno)]
      const cal = retrasoGuardado()
      this.state.calibrado = cal ? Math.round(cal.s * 1000) : null
      const r = this.mesa.records()[turno.cancion.key]
      this.state.record = r ? { puntos: r.puntos, quien: r.quien } : null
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
      // no melody measured (nobody sings in it, or it failed): sung without score
      if (!this.partitura!.notas.length) this.state.puntua = false
      let entera = true
      for (let r = 0; r < rs.length && vivo(); r++) {
        this.state.ronda = r
        this.state.cantan = rs[r].partes.map((p) => p.participante)
        if (r > 0) {
          this.state.fase = 'siguiente'
          await this.cuentaAtras(CUENTA_RONDA, vivo)
          if (!vivo()) return
        }
        this.empezarRonda(rs[r])
        this.state.fase = 'cantando'
        entera = (await this.cantar(vivo)) && entera
        if (vivo()) this.acabarRonda()
      }
      if (!vivo()) return
      // sung: to the history with each one's score; the results stay until «Siguiente»
      this.registrar(turno, entera)
      this.state.fase = 'fin'
      this.state.cantan = turno.cantantes
      await this.esperarYa(vivo)
    }
  }

  /** The song to the history: sung (with each one's score, if it is scored) or left halfway. */
  private registrar(turno: Turno, entera: boolean) {
    const res = this.state.resultados
    const puntos = this.state.puntua && entera ? Object.fromEntries(Object.entries(res).map(([id, x]) => [id, x.puntos])) : null
    const detalle: Record<string, Desglose> | null = puntos ? Object.fromEntries(Object.entries(res).map(([id, x]) =>
      [id, { afinacion: x.afinacion, ritmo: x.ritmo, constancia: x.constancia, estrellas: x.estrellas, comboMax: x.comboMax }])) : null
    this.mesa.registrar(turno.id, entera ? 'terminada' : 'cancelada', puntos, detalle)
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
      if (c) {
        this.state.preparando = null
        await this.esperarLetra(turno.id, clave, vivo)
        return vivo() ? c : null
      }
      const [w] = await p.backend.estados([clave]).catch(() => [])
      if (w?.estado === 'error') this.state.error = `No se pudo preparar: ${w.error || 'error'}. Pásala al final de la cola o reinténtala en la Mesa.`
      else this.state.error = ''
      this.state.preparando = w ? avance(w) : 0
      await new Promise((r) => setTimeout(r, 1000))
    }
  }

  /** Until the song's lyrics are fitted to its voice (the table does it, in its window), or ya(): sung as they came. */
  private esperarLetra(id: string, clave: string, vivo: () => boolean): Promise<void> {
    const falta = () => vivo() && this.mesa.porEncajar(this.mesa.turno(id))
    if (!falta()) return Promise.resolve()
    return new Promise((ok) => {
      const acabar = () => { clearInterval(mirar); this.siguienteYa = null; this.state.letra = null; ok() }
      const ver = () => {
        if (!falta()) return acabar()
        const w = this.mesa.procesado?.state.letras[clave]
        this.state.letra = { modelo: w?.estado === 'modelo', progreso: w && (w.estado === 'modelo' || w.estado === 'transcribiendo') ? w.progreso : 0 }
      }
      const mirar = setInterval(ver, 300)
      this.siguienteYa = acabar
      ver()
    })
  }

  /** Until ya() (no countdown: the results are looked at for as long as anyone wants). */
  private esperarYa(vivo: () => boolean): Promise<void> {
    return new Promise((ok) => {
      this.state.cuenta = null
      const mirar = setInterval(() => { if (!vivo()) { clearInterval(mirar); this.siguienteYa = null; ok() } }, 250)
      this.siguienteYa = () => { clearInterval(mirar); this.siguienteYa = null; ok() }
    })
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
  private async cargar(pedido: Turno, c: CancionKaraoke, vivo: () => boolean) {
    const ctx = this.audio()
    const leer = async (url: string) => {
      const r = await fetch(url)
      if (!r.ok) throw new Error(`${r.status}`)
      return ctx.decodeAudioData(await r.arrayBuffer())
    }
    const [inst, voz, mel] = await Promise.all([
      leer(c.instrumental),
      pedido.voz ? leer(c.voz) : Promise.resolve(null),
      fetch(c.melodia).then((r) => (r.ok ? r.json() as Promise<Melodia> : { hop: 0.01, f0: [] })),
      // its lyrics, if they are not known yet (queued a moment ago, or the search failed): asked and waited for
      this.mesa.letraLista(pedido.id)
    ])
    // as it is now in the queue (its lyrics came, or were fitted, since it was its turn)
    const turno = this.mesa.turno(pedido.id) || pedido
    if (this.state.turno?.id === turno.id) Object.assign(this.state.turno, { letra: turno.letra })
    let ns = notas(mel)
    const encajada = (turno.encaje === 'hecho' || turno.encaje === 'oida') && !!turno.lineas?.some((l) => l.palabras?.length)
    if (encajada) ns = barrasDeLetra(ns, turno.lineas!)
    const calidad = new Float32Array(ns.length).fill(NaN)
    const duracion = inst.duration
    const ajuste = lineasDe(turno, duracion)
    const aproximada = ajuste.aproximada
    let lineas = ajuste.lineas
    // the lyrics fitted to the voice: a shift of the whole of them, when the lines clearly start off it
    const desfase = !encajada && !aproximada && lineas.length ? desfaseLetra(lineas, mel.f0, mel.hop || 0.01) : 0
    if (desfase) lineas = lineas.map((l) => ({ t: Math.max(0, l.t + desfase), text: l.text }))
    this.state.ajusteLetra = desfase
    // the delay calibrated (read at each song: it may have been calibrated meanwhile)
    const r = retrasoGuardado()
    this.retrasoS = r ? r.s : null
    this.state.calibrado = r ? Math.round(r.s * 1000) : null
    if (!vivo()) return
    this.sonido = { inst, voz, meta: c.meta }
    // with the song's own lines, the voice where there are no words (a long «uoooo») is not there to be sung
    const opcional = new Uint8Array(ns.length)
    if (!encajada && !aproximada && lineas.length) notasConLetra(ns, lineas).forEach((si, i) => { opcional[i] = si ? 0 : 1 })
    this.partitura = markRaw({ notas: ns, tono: suavizada(mel), hop: mel.hop || 0.01, rango: rango(ns), lineas, aproximada, rondas: rondas(turno, lineas, [MICRO_DEFECTO]), calidad, opcional })
    this.state.duracion = duracion
  }

  /** the calibrations the microphone was opened with (calibrated again: it opens again, with the new one) */
  private firmaMicro = ''
  /** the last moment the microphone heard anything at all (the audio clock) */
  private oidoT = 0

  private async abrirMicro() {
    if (this.micro && this.firmaMicro === firmaAjustes()) return
    this.micro?.cerrar()
    this.micro = null
    const ctx = this.audio()
    try {
      this.firmaMicro = firmaAjustes()
      this.micro = await Micro.abrir(ctx, (m) => {
        if (this.state.fase !== 'cantando' || !this.sonando) return
        // nothing at all for a few seconds (not even the room): muted, in the headphones or in Windows
        if (m.rms > 1e-5 || !this.oidoT) this.oidoT = m.t
        const mudo = m.t - this.oidoT > 4
        if (mudo !== this.state.microMudo) this.state.microMudo = mudo
        // the moment of the song the singer sang it: the window's centre, less what the sound takes to come out
        const t = m.t - CENTRO_VENTANA - this.retraso() - this.inicio
        const g = this.grabacion
        const hop = this.partitura?.hop || 0.01
        // what is not voice (the room, a stray noise) does not count, nor does a run too short to be singing
        const medido = this.depurador.medir(m.f0 > 0 && m.rms >= (this.micro?.rmsMin ?? RMS_MIN) ? midi(m.f0) : NaN, m.rms)
        const tirar = medido.tirar
        // the level's help: the voice drawn toward the note it should sing (drawn and scored so)
        const tono = this.ayudar(medido.tono, t)
        for (let j = this.voz.length - 1, n = tirar; j >= 0 && n > 0; j--) {
          if (isNaN(this.voz[j].m)) continue
          const kj = Math.round(this.voz[j].t / hop)
          if (g && kj >= 0 && kj < g.length) g[kj] = NaN
          this.voz[j] = { t: this.voz[j].t, m: NaN }
          n--
        }
        this.voz.push({ t, m: tono })
        const k = Math.round(t / hop)
        if (g && k >= 0 && k < g.length) g[k] = tono
        while (this.voz.length && this.voz[0].t < t - RASTRO) this.voz.shift()
      }, undefined, undefined, { modo: 'auto' })
      this.state.micro = this.micro.nombre
      this.state.sinMicro = false
      this.state.microAjustado = this.micro.ajustado
    } catch (err: any) {
      this.state.sinMicro = true
      this.state.micro = err?.name === 'NotAllowedError' ? 'El micro no tiene permiso' : err?.name === 'NotFoundError' ? 'No hay ningún micro' : `Sin micro: ${err?.message || err}`
    }
  }

  /** the help of the level the song is sung at */
  private ayuda = AYUDA.experto
  /** The voice `tono` (MIDI) at second `t` of the song, helped by the level: if it is near the note it should sing (in
   *  any octave, a bit early or late too), part of the way to it. The octave sung is kept (it does not count). */
  private ayudar(tono: number, t: number): number {
    return this.partitura ? ayudar(tono, t, this.partitura.notas, this.ayuda) : tono
  }

  /** the round trip calibrated (s), if it was */
  private retrasoS: number | null = null

  /** From the audio clock to the microphone hearing what was sung over it: calibrated, or what the browser says the
   *  speakers take plus a microphone's usual. */
  private retraso(): number {
    return this.retrasoS ?? this.salida() + ENTRADA
  }

  /** What the speakers take, as heard: from the calibration when there is one (a TV by HDMI takes more than the
   *  browser knows), so the lyrics and the notes go with what is heard. */
  private salidaOida(): number {
    return this.retrasoS != null ? Math.max(this.salida(), this.retrasoS - ENTRADA) : this.salida()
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
    // without a click first, resume() may neither start nor fail: it is not waited for long
    if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))])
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
    this.sonando = true
    this.mesa.procesado?.backend.cantando?.(true).catch(() => {})
    this.oidoT = 0
    this.state.microMudo = false
    this.depurador = new Depurador(this.micro?.rmsMin)
    this.state.acabada = false
    for (const f of this.fuentes) f.start(this.inicio)
    // the last note to sing: once it is over, «Terminar» (or leaving) gives the score without waiting for the song's end
    const ultima = this.marcadores.reduce((x, { m }) => Math.max(x, m.notas[m.notas.length - 1]?.b ?? 0), 0)
    const marcar = setInterval(() => {
      if (this.state.puntua) this.puntuar(this.tiempo() - MARGEN)
      if (this.state.puntua && ultima > 0 && this.tiempo() > ultima + MARGEN) this.state.acabada = true
    }, 100)
    return new Promise<boolean>((ok) => {
      const acabar = (entera: boolean) => { clearInterval(marcar); this.sonando = false; this.mesa.procesado?.backend.cantando?.(false).catch(() => {}); this.finCancion = null; this.terminarCancion = null; ok(entera) }
      this.finCancion = () => acabar(false)
      this.terminarCancion = () => { for (const f of this.fuentes) { f.onended = null; try { f.stop() } catch (_) {} } acabar(vivo()) }
      inst.onended = () => acabar(vivo())
    })
  }

  // ---- the score ----

  /** A round starts: the voice recorded anew, a scoreboard for each part with its notes. */
  private empezarRonda(r: Ronda) {
    const p = this.partitura!
    this.grabacion = new Float32Array(Math.ceil(this.state.duracion / p.hop) + 2).fill(NaN)
    this.marcadores = []
    for (let i = 0; i < p.calidad.length; i++) p.calidad[i] = NaN
    if (!this.state.puntua) return
    for (const parte of r.partes) {
      // only the notes with words (a «uoooo» with no lyrics may be sung, it is not scored)
      const indices = notasDeParte(p.notas, p.lineas, r, parte).filter((i) => !p.opcional[i])
      const ns = indices.map((i) => p.notas[i])
      const ls = p.lineas.length && !p.aproximada ? ns.map((n) => Math.max(0, lineaEn(p.lineas, n.a + 0.05))) : ns.map(() => -1)
      this.marcadores.push({ parte, m: new Marcador(ns, ls, p.tono, p.hop), indices })
      this.state.marcador[parte.participante] = { puntos: 0, multi: 1, racha: 0 }
    }
  }

  /** Marks the notes sung by now (or all of them, `hasta` Infinity) and says how it goes. */
  private puntuar(hasta: number) {
    const p = this.partitura
    const g = this.grabacion
    if (!p || !g) return
    let mejorLinea: { q: number; nivel: Nivel; quien: string } | null = null
    for (const { parte, m, indices } of this.marcadores) {
      const antes = m.multi
      for (const e of m.evaluar(g, hasta)) {
        if (e.tipo === 'nota') {
          const i = indices[e.i]
          p.calidad[i] = isNaN(p.calidad[i]) ? e.calidad.q : Math.max(p.calidad[i], e.calidad.q)
        } else if (!mejorLinea || e.q > mejorLinea.q) mejorLinea = { q: e.q, nivel: e.nivel, quien: parte.participante }
      }
      this.state.marcador[parte.participante] = { puntos: m.puntos, multi: m.multi, racha: m.racha }
      if (hasta !== Infinity && m.multi > antes) this.avisar(`¡Racha! ×${m.multi}`, 'racha', parte.participante)
    }
    if (mejorLinea && hasta !== Infinity) this.avisar(TEXTO_NIVEL[mejorLinea.nivel], mejorLinea.nivel, mejorLinea.quien)
  }

  private avisar(texto: string, nivel: Nivel | 'racha', quien: string) {
    this.state.aviso = { texto, nivel, quien, n: ++this.avisos }
  }

  /** The round is over: what is left marked, and each one's result. */
  private acabarRonda() {
    if (!this.state.puntua || !this.grabacion) return
    this.puntuar(Infinity)
    for (const { parte, m } of this.marcadores) this.state.resultados[parte.participante] = m.resultado(this.grabacion)
  }

  /** The singer's voice this round, its pitch every frame of the song (NaN quiet): the bars fill with it. */
  get cantado(): Float32Array | null { return this.grabacion }

  /** The second of the song heard now (what the speakers give out). */
  tiempo(): number {
    if (!this.ctx || !this.sonando || this.state.fase !== 'cantando') return 0
    return Math.max(0, this.ctx.currentTime - this.inicio - this.salidaOida())
  }

  private parar() {
    for (const f of this.fuentes) { f.onended = null; try { f.stop() } catch (_) {} ; try { f.disconnect() } catch (_) {} }
    this.fuentes = []
    this.sonando = false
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
