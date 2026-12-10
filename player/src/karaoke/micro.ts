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
  private suelo = RMS_MIN / 2
  private racha = 0
  medir(tono: number, rms: number): { tono: number; tirar: number } {
    // down at once in the quiet moments; up slowly (a few seconds near it, much more slowly over it: the voice itself)
    if (rms < this.suelo) this.suelo += (rms - this.suelo) * 0.05
    else if (rms < this.suelo * 4) this.suelo += (rms - this.suelo) * 0.002
    else this.suelo *= 1.0005
    if (!isNaN(tono) && rms >= Math.max(RMS_MIN, this.suelo * SOBRE_SUELO)) { this.racha++; return { tono, tirar: 0 } }
    const tirar = this.racha > 0 && this.racha < RACHA_MIN ? this.racha : 0
    this.racha = 0
    return { tono: NaN, tirar }
  }
}

const YIN = `
const TARGET_RATE = 16000, WIN = 1024, HOP = 160, FMIN = 65, FMAX = 1100, THRESHOLD = 0.15
class Yin extends AudioWorkletProcessor {
  constructor() {
    super()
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
    if (rms < ${RMS_MIN / 2}) return { f0: 0, rms }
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
      if (d[tau] < THRESHOLD) { while (tau + 1 <= tauMax && d[tau + 1] < d[tau]) tau++; best = tau; break }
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

  private constructor(stream: MediaStream, nodos: AudioNode[], nombre: string) {
    this.stream = stream
    this.nodos = nodos
    this.nombre = nombre
  }

  /** Opens `entrada` (the default microphone if none) on `ctx`'s clock; each measure goes to `fn`, and each sharp sound
   *  after a silence (a click) to `golpe`, with its time. */
  static async abrir(ctx: AudioContext, fn: (m: Medida) => void, entrada?: MicInput, golpe?: (t: number) => void): Promise<Micro> {
    if (!cargados.has(ctx)) {
      const url = URL.createObjectURL(new Blob([YIN], { type: 'text/javascript' }))
      try { await ctx.audioWorklet.addModule(url) } finally { URL.revokeObjectURL(url) }
      cargados.add(ctx)
    }
    const deviceId = entrada && entrada.deviceId !== 'default' ? { exact: entrada.deviceId } : undefined
    // the voice as it is: no echo cancelling (it would eat the singing over the music), no noise suppression, no gain
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } }
    })
    const fuente = ctx.createMediaStreamSource(stream)
    const yin = new AudioWorkletNode(ctx, 'rk-yin', { channelCount: 1, channelCountMode: 'explicit' })
    yin.port.onmessage = ({ data }) => { if (data.onset !== undefined) golpe?.(data.onset); else fn(data as Medida) }
    const nodos: AudioNode[] = [fuente, yin]
    const canal = entrada?.channel || 0
    if (canal > 0 && fuente.channelCount > canal) {
      // one channel of a mixer (two microphones, one each)
      const split = ctx.createChannelSplitter(fuente.channelCount)
      fuente.connect(split)
      split.connect(yin, canal)
      nodos.push(split)
    } else fuente.connect(yin)
    const mudo = ctx.createGain()
    mudo.gain.value = 0
    yin.connect(mudo).connect(ctx.destination)
    nodos.push(mudo)
    return new Micro(stream, nodos, stream.getAudioTracks()[0]?.label || 'Micro')
  }

  cerrar() {
    for (const n of this.nodos) try { n.disconnect() } catch (_) {}
    this.stream.getTracks().forEach((t) => t.stop())
  }
}
