/**
 * The singer's pitch, from the microphone: YIN (de Cheveigné & Kawahara, 2002) in an AudioWorklet, on the input brought
 * down to ~16 kHz, a 64 ms window every 10 ms (karaoke/fase0/micro measured it). Each measure comes with the audio
 * clock's time of its window's end, so the stage can tell which moment of the song it belongs to. The microphone is
 * only listened to: it never reaches the speakers (the worklet is pulled through a silent gain).
 */
import type { MicInput } from './actuacion.ts'

export interface Medida {
  /** the audio clock's time (AudioContext.currentTime) of the window's end */
  t: number
  /** Hz, 0 without a clear pitch */
  f0: number
  rms: number
}

/** The window's centre is this much before the time it is reported at. */
export const CENTRO_VENTANA = 0.032
/** Quieter than this is not singing (the room, the speakers far off). */
export const RMS_MIN = 0.01
/** The same with the computer's own microphone, 1–2 m away (its level evened out by the browser, as in a meeting). */
export const RMS_MIN_LEJOS = 0.005

/**
 * How the microphone is listened to. `cerca`: a microphone in the hand (or a headset), the voice as it is. `lejos`: the
 * computer's own (a laptop's, a webcam's), the singer 1 or 2 m away, as in a meeting: the browser takes out the song it
 * hears from the speakers (echo cancelling) and evens out the level, and only the voice's range is listened to.
 * `auto`: as it was calibrated for that microphone, or else by its name.
 */
export type ModoMicro = 'auto' | 'cerca' | 'lejos'

/** A microphone calibrated with the voice: how it is listened to, how much it is turned up, and from what level (once
 *  turned up) a sound is voice. Kept for each microphone, by its name. */
export interface AjusteMicro { modo: 'cerca' | 'lejos'; ganancia: number; umbral: number; fecha: number }
const AJUSTES = 'reproductor.karaoke.micros'
/** A microphone's name without what the system adds to the default one («Predeterminado - …», «Default - …»). */
export function nombreMicro(etiqueta: string): string {
  return etiqueta.replace(/^(predeterminado|default|comunicaciones|communications)\s*-\s*/i, '').trim()
}
function ajustes(): Record<string, AjusteMicro> {
  try { return JSON.parse(localStorage.getItem(AJUSTES) || '{}') || {} } catch (_) { return {} }
}
export function ajusteDe(etiqueta: string): AjusteMicro | null {
  const a = ajustes()[nombreMicro(etiqueta)]
  return a && (a.modo === 'cerca' || a.modo === 'lejos') && a.ganancia > 0 && a.umbral > 0 ? a : null
}
/** What is kept of every microphone (to know when it changed). */
export function firmaAjustes(): string {
  try { return localStorage.getItem(AJUSTES) || '' } catch (_) { return '' }
}
export function guardarAjuste(etiqueta: string, a: AjusteMicro | null) {
  const todos = ajustes()
  if (a) todos[nombreMicro(etiqueta)] = a
  else delete todos[nombreMicro(etiqueta)]
  try { localStorage.setItem(AJUSTES, JSON.stringify(todos)) } catch (_) {}
}

/** Whether a microphone, by its name, is the computer's own (far from the singer): a laptop's array, a webcam's, the
 *  sound card's input. A USB, wireless or headset microphone is held close. Unknown: close (the voice as it is). */
export function esDelPc(nombre: string): boolean {
  const n = nombre.toLowerCase()
  if (/webcam|cámara|camera|\bcam\b|array|matriz|integra[dt]|interno|internal|built-?in|smart sound|digital mic|micrófono digital/.test(n)) return true
  if (/usb|headset|auricular|cascos|bluetooth|hands-?free|manos libres|wireless|inal[aá]mbric|receiver|receptor|karaoke|yeti|rode|shure|hyperx|fifine|elgato|maono|samson|audio-technica|momentum|airpods|buds/.test(n)) return false
  return /realtek|conexant|intel|amd|high definition audio|sound blaster/.test(n)
}

/** Voice is this much louder than the room (what the microphone hears while nobody sings: the speakers, the sofa…). */
const SOBRE_SUELO = 1.8
/** A voice shorter than this (frames of 10 ms) is a stray noise (a knock, a cough, a click), not singing. */
export const RACHA_MIN = 6

/**
 * What of the microphone counts as voice: a clear pitch, louder than the room (its level followed as the song goes:
 * the quiet moments bring it down at once, the rest raise it slowly), and held at least RACHA_MIN frames. A run that
 * ends shorter is taken back (`tirar`: how many of the last voiced frames to drop).
 */
export class Depurador {
  private suelo: number
  private racha = 0
  private readonly minimo: number
  /** `minimo`: quieter than this is never voice (RMS_MIN; from afar, RMS_MIN_LEJOS) */
  constructor(minimo = RMS_MIN) { this.minimo = minimo; this.suelo = minimo / 2 }
  medir(tono: number, rms: number): { tono: number; tirar: number } {
    // down at once in the quiet moments; up slowly (a few seconds near it, much more slowly over it: the voice itself)
    if (rms < this.suelo) this.suelo += (rms - this.suelo) * 0.05
    else if (rms < this.suelo * 4) this.suelo += (rms - this.suelo) * 0.002
    else this.suelo *= 1.0005
    if (!isNaN(tono) && rms >= Math.max(this.minimo, this.suelo * SOBRE_SUELO)) { this.racha++; return { tono, tirar: 0 } }
    const tirar = this.racha > 0 && this.racha < RACHA_MIN ? this.racha : 0
    this.racha = 0
    return { tono: NaN, tirar }
  }
}

const YIN = `
const TARGET_RATE = 16000, WIN = 1024, HOP = 160, FMIN = 65, FMAX = 1100, THRESHOLD = 0.15
class Yin extends AudioWorkletProcessor {
  constructor(options) {
    super()
    const o = (options && options.processorOptions) || {}
    this.silencio = o.silencio || ${RMS_MIN / 2}
    this.umbral = o.umbral || THRESHOLD
    this.step = Math.max(1, Math.round(sampleRate / TARGET_RATE))
    this.rate = sampleRate / this.step
    this.buf = new Float32Array(WIN)
    this.filled = 0; this.sinceHop = 0; this.acc = 0; this.accN = 0; this.quiet = 0
    this.d = new Float32Array(Math.ceil(this.rate / FMIN) + 2)
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0]
    // no input (the browser stops passing silence along): it is quiet too
    if (!ch) { this.quiet += 128; return true }
    for (let i = 0; i < ch.length; i++) {
      // a sharp sound after a silence (the calibration's clicks), to the sample: loud within 20 ms of rising out of at
      // least 0.15 s of quiet (its rise does not count as noise breaking the quiet)
      const amp = Math.abs(ch[i])
      if (amp < 0.02) { this.quiet++; this.rise = 0 }
      else {
        if (!this.rise) this.before = this.quiet
        this.rise = (this.rise || 0) + 1
        this.quiet = 0
        if (amp > 0.08 && this.before > 0.15 * sampleRate && this.rise < 0.02 * sampleRate) {
          this.port.postMessage({ onset: currentTime + i / sampleRate })
          this.before = 0
        }
      }
      this.acc += ch[i]
      if (++this.accN < this.step) continue
      const v = this.acc / this.accN
      this.acc = 0; this.accN = 0
      if (this.filled < WIN) this.buf[this.filled++] = v
      else { this.buf.copyWithin(0, 1); this.buf[WIN - 1] = v }
      if (this.filled === WIN && ++this.sinceHop >= HOP) {
        this.sinceHop = 0
        const m = this.measure()
        this.port.postMessage({ t: currentTime + (i + 1) / sampleRate, f0: m.f0, rms: m.rms })
      }
    }
    return true
  }
  measure() {
    const x = this.buf, d = this.d
    let rms = 0
    for (let i = 0; i < WIN; i++) rms += x[i] * x[i]
    rms = Math.sqrt(rms / WIN)
    if (rms < this.silencio) return { f0: 0, rms }
    const tauMin = Math.floor(this.rate / FMAX), tauMax = Math.min(d.length - 1, Math.floor(this.rate / FMIN)), W = WIN - tauMax
    d[0] = 1
    let running = 0
    for (let tau = 1; tau <= tauMax; tau++) {
      let s = 0
      for (let j = 0; j < W; j++) { const e = x[j] - x[j + tau]; s += e * e }
      running += s
      d[tau] = running > 0 ? (s * tau) / running : 1
    }
    let best = -1
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (d[tau] < this.umbral) { while (tau + 1 <= tauMax && d[tau + 1] < d[tau]) tau++; best = tau; break }
    }
    if (best < 1) return { f0: 0, rms }
    const a = d[best - 1], b = d[best], c = best + 1 <= tauMax ? d[best + 1] : b
    const den = a + c - 2 * b
    return { f0: this.rate / (best + (den !== 0 ? (a - c) / (2 * den) : 0)), rms }
  }
}
registerProcessor('rk-yin', Yin)
`

const cargados = new WeakSet<BaseAudioContext>()

/** The microphone open, measuring; `cerrar` lets it go (the browser's red dot goes off). */
export class Micro {
  private readonly stream: MediaStream
  private readonly nodos: AudioNode[]
  readonly nombre: string
  /** listened to as the computer's own microphone, from afar */
  readonly lejos: boolean
  /** calibrated with the voice (its own level and gain), not guessed */
  readonly ajustado: boolean
  /** Quieter than this (once turned up) is not singing, with this microphone. */
  readonly rmsMin: number

  private constructor(stream: MediaStream, nodos: AudioNode[], nombre: string, lejos: boolean, ajustado: boolean, rmsMin: number) {
    this.stream = stream
    this.nodos = nodos
    this.nombre = nombre
    this.lejos = lejos
    this.ajustado = ajustado
    this.rmsMin = rmsMin
  }

  /** Opens `entrada` (the default microphone if none) on `ctx`'s clock; each measure goes to `fn`, and each sharp sound
   *  after a silence (a click) to `golpe`, with its time. `modo`: how it is listened to (close if not said); `auto`
   *  takes the microphone's calibration. `ganancia`/`umbral` instead of the calibration's (the calibration itself
   *  listens with no gain and to everything: `umbral` 0). */
  static async abrir(ctx: AudioContext, fn: (m: Medida) => void, entrada?: MicInput, golpe?: (t: number) => void,
    o: { modo?: ModoMicro; ganancia?: number; umbral?: number } = {}): Promise<Micro> {
    if (!cargados.has(ctx)) {
      const url = URL.createObjectURL(new Blob([YIN], { type: 'text/javascript' }))
      try { await ctx.audioWorklet.addModule(url) } finally { URL.revokeObjectURL(url) }
      cargados.add(ctx)
    }
    const deviceId = entrada && entrada.deviceId !== 'default' ? { exact: entrada.deviceId } : undefined
    // close: the voice as it is (no echo cancelling, it would eat the singing over the music; no noise suppression, no
    // gain). From afar, as in a meeting: echo cancelling takes the song out of what the microphone hears (this page plays
    // it, so the browser knows it) and the level is evened out; noise suppression stays off (it takes held notes for noise)
    const pedir = (lejos: boolean) => navigator.mediaDevices.getUserMedia({
      audio: { deviceId, echoCancellation: lejos, noiseSuppression: false, autoGainControl: lejos, channelCount: { ideal: lejos ? 1 : 2 } }
    })
    const modo = o.modo || 'cerca'
    let lejos = modo === 'lejos'
    let stream = await pedir(lejos)
    const etiqueta = stream.getAudioTracks()[0]?.label || ''
    const ajuste = modo === 'auto' ? ajusteDe(etiqueta) : null
    if (modo === 'auto' && (ajuste ? ajuste.modo === 'lejos' : esDelPc(etiqueta))) {
      stream.getTracks().forEach((t) => t.stop())
      lejos = true
      stream = await pedir(true)
    }
    // how much it is turned up and from what level it is voice: calibrated, said, or the usual for close or far
    const ganancia = o.ganancia ?? ajuste?.ganancia ?? (lejos ? 2.5 : 1)
    const umbral = o.umbral ?? ajuste?.umbral ?? (lejos ? RMS_MIN_LEJOS : RMS_MIN)
    const fuente = ctx.createMediaStreamSource(stream)
    const yin = new AudioWorkletNode(ctx, 'rk-yin', {
      channelCount: 1, channelCountMode: 'explicit',
      // under half the threshold no pitch is looked for; from afar the room's echo blurs it: a looser periodicity
      processorOptions: { silencio: Math.max(0.0002, umbral / 2), ...(lejos ? { umbral: 0.22 } : {}) }
    })
    yin.port.onmessage = ({ data }) => { if (data.onset !== undefined) golpe?.(data.onset); else fn(data as Medida) }
    const nodos: AudioNode[] = [fuente, yin]
    let entra: AudioNode = yin
    if (ganancia !== 1) {
      // up: a quiet microphone (or the voice 1–2 m off) reaches the level of singing
      const mas = new GainNode(ctx, { gain: ganancia })
      mas.connect(entra)
      nodos.push(mas)
      entra = mas
    }
    if (lejos) {
      // only the voice's range (the hum of a fan and the cymbals out)
      const graves = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 75, Q: 0.7 })
      const agudos = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1400, Q: 0.7 })
      graves.connect(agudos).connect(entra)
      nodos.push(graves, agudos)
      entra = graves
    }
    const canal = entrada?.channel || 0
    if (canal > 0 && fuente.channelCount > canal) {
      // one channel of a mixer (two microphones, one each)
      const split = ctx.createChannelSplitter(fuente.channelCount)
      fuente.connect(split)
      split.connect(entra, canal)
      nodos.push(split)
    } else fuente.connect(entra)
    const mudo = ctx.createGain()
    mudo.gain.value = 0
    yin.connect(mudo).connect(ctx.destination)
    nodos.push(mudo)
    return new Micro(stream, nodos, nombreMicro(stream.getAudioTracks()[0]?.label || '') || 'Micro', lejos, !!ajuste, umbral)
  }

  cerrar() {
    for (const n of this.nodos) try { n.disconnect() } catch (_) {}
    this.stream.getTracks().forEach((t) => t.stop())
  }
}
