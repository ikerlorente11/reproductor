/**
 * The microphone calibrated with the voice, on this computer. Two things, each kept here:
 *  - how the microphone hears the singer (close, or the computer's own 1–2 m away): the room quiet and a held «aaa» give
 *    how much to turn it up and from what level a sound is voice (micro.ts keeps it for each microphone);
 *  - the delay from the song to the voice: «ta» with each beep, as one sings along with what one hears. It works with
 *    headphones too (the microphone does not need to hear the speakers), and the stage takes it off the voice, so what
 *    is sung is matched with the moment of the song that was heard.
 */
import { CENTRO_VENTANA } from './micro.ts'

const CLAVE = 'reproductor.karaoke.retraso'
/** What a microphone takes, about: what is left of the delay is what the speakers take. */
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

/** One measure of the microphone (raw: no gain). */
export interface Oido { t: number; rms: number; f0: number }

/** The level a held voice is turned up to (RMS): well over the room, well under clipping. */
export const NIVEL_OBJETIVO = 0.08

export type AjusteVoz =
  | { ok: true; ganancia: number; umbral: number; deteccion: number; nivel: number; suelo: number }
  /** mudo: nothing at all (muted, or another microphone); bajo: the voice does not stand out from the room; tono: it is
   *  heard but its pitch is not clear (too far, a whisper, the room's echo) */
  | { ok: false; motivo: 'mudo' | 'bajo' | 'tono'; nivel: number; suelo: number }

const percentil = (xs: number[], p: number) => {
  if (!xs.length) return 0
  const o = [...xs].sort((a, b) => a - b)
  return o[Math.min(o.length - 1, Math.floor(p * o.length))]
}

/**
 * The microphone's adjustment from the room quiet (`silencio`) and a held «aaa» (`voz`), both raw: the voice's level (the
 * median of what stands out from the room) turned up to NIVEL_OBJETIVO, and voice from a level between the room and a
 * soft singing (a sixth of the «aaa», at least twice the room). Or why it cannot be.
 */
export function ajusteDeVoz(silencio: number[], voz: Oido[]): AjusteVoz {
  const suelo = Math.max(1e-5, percentil(silencio, 0.8))
  const todo = Math.max(0, ...silencio, ...voz.map((v) => v.rms))
  const sobre = voz.filter((v) => v.rms > Math.max(3 * suelo, 2e-4))
  const nivel = percentil(sobre.map((v) => v.rms), 0.5)
  if (todo < 1e-4) return { ok: false, motivo: 'mudo', nivel: 0, suelo }
  // the voice for at least a third of the time, and clearly over the room
  if (sobre.length < voz.length / 3 || nivel < 3 * suelo) return { ok: false, motivo: 'bajo', nivel, suelo }
  const deteccion = sobre.filter((v) => v.f0 > 0).length / sobre.length
  if (deteccion < 0.5) return { ok: false, motivo: 'tono', nivel, suelo }
  const ganancia = Math.min(12, Math.max(0.5, NIVEL_OBJETIVO / nivel))
  const umbral = Math.max(0.001, Math.min(0.4 * nivel, Math.max(2 * suelo, nivel / 6)) * ganancia)
  return { ok: true, ganancia: Math.round(ganancia * 100) / 100, umbral: Math.round(umbral * 1e5) / 1e5, deteccion, nivel, suelo }
}

/**
 * Where the voice starts (each «ta»): the first measure over `umbral` (once turned up by `ganancia`) after at least 0.12 s
 * under it, at its window's centre.
 */
export function arranques(oidos: Oido[], ganancia: number, umbral: number): number[] {
  const out: number[] = []
  let quieto = 12
  for (const o of oidos) {
    if (o.rms * ganancia >= umbral) {
      if (quieto >= 12) out.push(o.t - CENTRO_VENTANA)
      quieto = 0
    } else quieto++
  }
  return out
}

/**
 * The delay from the beeps played (`golpes`, the audio clock's times) and what the microphone heard (`oidos`, its times):
 * for each beep, the first sound within [desde, hasta] of it; the median of them (a cough, one «ta» late do not move it).
 * Null if fewer than half the beeps were answered.
 */
export function retrasoDe(golpes: number[], oidos: number[], desde = 0, hasta = 0.5): number | null {
  const medidas: number[] = []
  for (const g of golpes) {
    const o = oidos.find((x) => x > g + desde && x < g + hasta)
    if (o != null) medidas.push(o - g)
  }
  if (medidas.length < Math.max(2, Math.ceil(golpes.length / 2))) return null
  medidas.sort((x, y) => x - y)
  const m = medidas.length >> 1
  return medidas.length % 2 ? medidas[m] : (medidas[m - 1] + medidas[m]) / 2
}

/** The delay from the «ta» said with each beep (seconds, never under 0), or null if too few were heard in time. */
export function retrasoDeTa(golpes: number[], oidos: Oido[], ganancia: number, umbral: number): number | null {
  const r = retrasoDe(golpes, arranques(oidos, ganancia, umbral), -0.15, 0.6)
  return r == null ? null : Math.max(0, Math.round(r * 1000) / 1000)
}

const NOMBRES = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si']
/** A MIDI note's name («La 4» is 69). */
export function nombreNota(m: number): string {
  const n = Math.round(m)
  return `${NOMBRES[((n % 12) + 12) % 12]} ${Math.floor(n / 12) - 1}`
}
