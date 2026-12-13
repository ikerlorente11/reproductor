/**
 * The melody of a song as the stage draws it: the karaoke pack leaves the separated voice's pitch every 10 ms
 * (`melodia.json`: `{ hop, f0 }`, Hz, 0 where nobody sings); here it becomes notes (a held semitone, as bars) and the
 * singer's voice is brought to the octave of the note it sings (the score does not mind the octave, nor the drawing).
 */

export interface Melodia { hop: number; f0: number[] }

/** A note of the melody: from `a` to `b` (seconds of the song), `n` its semitone (MIDI: 60 is the middle C). */
export interface Nota { a: number; b: number; n: number }

/** Hz → MIDI semitones (fractional); NaN for silence. */
export const midi = (f: number) => (f > 0 ? 69 + 12 * Math.log2(f / 440) : NaN)

/** The shortest note drawn (shorter ones are slides and leftovers of the separation). */
const NOTA_MIN = 0.06
/** frames of the median: vibrato and slides do not split a note */
const VENTANA = 3

/** The melody's pitch per frame (MIDI, NaN without voice), smoothed by a median of 7 frames (one-frame gaps closed). */
export function suavizada(m: Melodia): number[] {
  const crudo = m.f0.map(midi)
  return crudo.map((_, i) => {
    const w = crudo.slice(Math.max(0, i - VENTANA), i + VENTANA + 1).filter((v) => !isNaN(v)).sort((x, y) => x - y)
    return w.length >= 4 ? w[w.length >> 1] : NaN
  })
}

/** a note goes on while the voice stays this close (semitones) to it: vibrato, a wobble or a note sung a bit flat do
 *  not split it, a step to the next semitone does. Cut exactly at each semitone, about half of the voice was left in
 *  leftovers too short to draw (bars on 26–41 % of the singing; so, 57–62 %, of the 61–77 % with a clear voice) */
const TOLERANCIA = 0.8
/** a gap this short (frames) inside a note does not end it (a consonant, the pitch lost a moment) */
const HUECO = 6

/**
 * The notes of the melody: each run of the voice that stays near the same pitch (within TOLERANCIA of its running mean,
 * across gaps of up to HUECO frames), at least NOTA_MIN long; its semitone, the median of its frames.
 */
export function notas(m: Melodia): Nota[] {
  const hop = m.hop || 0.01
  const s = suavizada(m)
  const out: Nota[] = []
  const minimo = Math.round(NOTA_MIN / hop)
  let a = -1
  let vals: number[] = []
  let media = 0
  let hueco = 0
  const cierra = (fin: number) => {
    if (a >= 0 && fin - a >= minimo) {
      const o = [...vals].sort((x, y) => x - y)
      out.push({ a: a * hop, b: fin * hop, n: Math.round(o[o.length >> 1]) })
    }
    a = -1
    vals = []
    hueco = 0
  }
  for (let i = 0; i < s.length; i++) {
    const v = s[i]
    if (isNaN(v)) {
      if (a >= 0 && ++hueco > HUECO) cierra(i - hueco + 1)
      continue
    }
    if (a >= 0 && Math.abs(v - media) <= TOLERANCIA) {
      vals.push(v)
      media += (v - media) / vals.length
      hueco = 0
      continue
    }
    if (a >= 0) cierra(i - hueco)
    a = i
    vals = [v]
    media = v
  }
  if (a >= 0) cierra(s.length - hueco)
  return out
}

/** The semitones the drawing spans: the song's notes (the lowest and highest most of them reach) with some room, at
 *  least an octave and a half. */
export function rango(ns: Nota[]): { min: number; max: number } {
  if (!ns.length) return { min: 52, max: 72 }
  const orden = ns.map((x) => x.n).sort((x, y) => x - y)
  // a stray note far off does not squash the rest
  const bajo = orden[Math.floor(orden.length * 0.02)]
  const alto = orden[Math.min(orden.length - 1, Math.ceil(orden.length * 0.98) - 1)]
  let min = bajo - 2
  let max = alto + 2
  const falta = 18 - (max - min)
  if (falta > 0) { min -= Math.floor(falta / 2); max += Math.ceil(falta / 2) }
  return { min, max }
}

/** The singer's pitch brought to the octave nearest `objetivo` (the note that should sound): singing an octave lower
 *  or higher is singing it right. */
export function plegar(voz: number, objetivo: number): number {
  if (isNaN(voz) || isNaN(objetivo)) return voz
  return voz - 12 * Math.round((voz - objetivo) / 12)
}

/** The note sounding at second `t` (or the nearest one within `margen` seconds), by binary search. */
export function notaEn(ns: Nota[], t: number, margen = 0): Nota | null {
  let lo = 0
  let hi = ns.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (ns[mid].b + margen < t) lo = mid + 1
    else if (ns[mid].a - margen > t) hi = mid - 1
    else return ns[mid]
  }
  return null
}

/** The melody's pitch at second `t` (MIDI, NaN without voice), from the smoothed frames. */
export function tonoEn(s: number[], hop: number, t: number): number {
  const i = Math.round(t / hop)
  return i >= 0 && i < s.length ? s[i] : NaN
}

const NOMBRES = ['do', 'do♯', 're', 're♯', 'mi', 'fa', 'fa♯', 'sol', 'sol♯', 'la', 'la♯', 'si']
/** A semitone in words, as Spain names them: 60 → «do». */
export const nombreNota = (n: number) => NOMBRES[((Math.round(n) % 12) + 12) % 12]
