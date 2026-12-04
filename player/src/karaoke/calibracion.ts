/**
 * The delay from the sound to the microphone, on this computer: what the speakers (a TV by HDMI adds 50–150 ms) and the
 * microphone take, measured once with clicks (the speakers play them, the microphone hears them) and kept here. The
 * stage takes it off the voice, so what is sung is matched with the moment of the song that was heard.
 */
import { Micro } from './micro.ts'

const CLAVE = 'reproductor.karaoke.retraso'
/** What a microphone takes, about (the click's way back): what is left of the round trip is what the speakers take. */
export const ENTRADA = 0.02

/** The delay measured (seconds) and when, if it was. */
export function retrasoGuardado(): { s: number; fecha: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) || 'null')
    return v && typeof v.s === 'number' && v.s >= 0 && v.s < 1 ? v : null
  } catch (_) { return null }
}
export function guardarRetraso(s: number | null) {
  try {
    if (s == null) localStorage.removeItem(CLAVE)
    else localStorage.setItem(CLAVE, JSON.stringify({ s, fecha: Date.now() }))
  } catch (_) {}
}

/**
 * The round trip from the clicks played (`golpes`, the audio clock's times) and the sharp sounds the microphone heard
 * (`oidos`): for each click, the first sound heard within half a second; the median of them (a door, a cough do not
 * move it). Null if fewer than half the clicks were heard.
 */
export function retrasoDe(golpes: number[], oidos: number[]): number | null {
  const medidas: number[] = []
  for (const g of golpes) {
    const o = oidos.find((x) => x > g && x < g + 0.5)
    if (o != null) medidas.push(o - g)
  }
  if (medidas.length < Math.max(2, Math.ceil(golpes.length / 2))) return null
  medidas.sort((x, y) => x - y)
  const m = medidas.length >> 1
  return medidas.length % 2 ? medidas[m] : (medidas[m - 1] + medidas[m]) / 2
}

/** Plays `n` clicks and measures the delay (seconds) with the microphone; null if it did not hear enough of them. */
export async function calibrar(n = 8): Promise<{ s: number | null; oidos: number; golpes: number }> {
  const ctx = new AudioContext({ latencyHint: 'interactive' })
  await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))])
  const oidos: number[] = []
  const micro = await Micro.abrir(ctx, () => {}, undefined, (t) => oidos.push(t))
  try {
    // a moment of quiet first: the microphone's own noise settles
    const ini = ctx.currentTime + 0.8
    const golpes: number[] = []
    for (let k = 0; k < n; k++) {
      const t = ini + k * 0.6
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = 1500
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(0.9, t + 0.002)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.05)
      o.connect(g).connect(ctx.destination)
      o.start(t)
      o.stop(t + 0.06)
      golpes.push(t)
    }
    await new Promise((r) => setTimeout(r, (0.8 + n * 0.6 + 0.8) * 1000))
    const enTiempo = oidos.filter((o) => o >= ini)
    const s = retrasoDe(golpes, enTiempo)
    return { s, oidos: golpes.filter((g) => enTiempo.some((o) => o > g && o < g + 0.5)).length, golpes: n }
  } finally {
    micro.cerrar()
    ctx.close().catch(() => {})
  }
}
