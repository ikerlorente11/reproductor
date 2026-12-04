/**
 * The pitch of the microphone, as the stage would measure it: YIN (de Cheveigné & Kawahara, 2002) on the input brought
 * down to ~16 kHz, a 64 ms window every 10 ms. Each measure goes to the page with the audio clock's time of the
 * window's end, so the page can tell which moment of the song it belongs to.
 */
const TARGET_RATE = 16000
const WIN = 1024 // 64 ms at 16 kHz: two periods of the lowest voice
const HOP = 160 // 10 ms
const FMIN = 65
const FMAX = 1100
const THRESHOLD = 0.15

class Yin extends AudioWorkletProcessor {
  constructor() {
    super()
    this.step = Math.max(1, Math.round(sampleRate / TARGET_RATE))
    this.rate = sampleRate / this.step
    this.buf = new Float32Array(WIN)
    this.filled = 0
    this.sinceHop = 0
    this.acc = 0
    this.accN = 0
    this.d = new Float32Array(Math.ceil(this.rate / FMIN) + 2)
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0]
    if (!ch) return true
    for (let i = 0; i < ch.length; i++) {
      // sharp sounds after a silence (the latency test's clicks), to the sample
      const a = Math.abs(ch[i])
      if (a > 0.08 && this.quiet > 0.15 * sampleRate) this.port.postMessage({ onset: currentTime + i / sampleRate })
      this.quiet = a < 0.02 ? (this.quiet || 0) + 1 : 0
      // a plain average of `step` samples: enough of a low-pass for a voice
      this.acc += ch[i]
      if (++this.accN < this.step) continue
      const v = this.acc / this.accN
      this.acc = 0
      this.accN = 0
      if (this.filled < WIN) this.buf[this.filled++] = v
      else { this.buf.copyWithin(0, 1); this.buf[WIN - 1] = v }
      if (this.filled === WIN && ++this.sinceHop >= HOP) {
        this.sinceHop = 0
        const t = currentTime + (i + 1) / sampleRate
        this.port.postMessage({ t, ...this.measure() })
      }
    }
    return true
  }

  measure() {
    const x = this.buf
    let rms = 0
    for (let i = 0; i < WIN; i++) rms += x[i] * x[i]
    rms = Math.sqrt(rms / WIN)
    const tauMin = Math.floor(this.rate / FMAX)
    const tauMax = Math.min(this.d.length - 1, Math.floor(this.rate / FMIN))
    const W = WIN - tauMax
    const d = this.d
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
      if (d[tau] < THRESHOLD) {
        while (tau + 1 <= tauMax && d[tau + 1] < d[tau]) tau++
        best = tau
        break
      }
    }
    if (best < 0) return { f0: 0, rms, clarity: 0 }
    // parabolic interpolation around the minimum
    const a = d[best - 1], b = d[best], c = best + 1 <= tauMax ? d[best + 1] : b
    const den = a + c - 2 * b
    const shift = den !== 0 ? (a - c) / (2 * den) : 0
    return { f0: this.rate / (best + shift), rms, clarity: 1 - b }
  }
}

registerProcessor('yin', Yin)
