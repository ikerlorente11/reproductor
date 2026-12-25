/**
 * A performance on the stage: who sings which lines, through which microphone, in how many rounds. Pure, so the duel
 * and the duet with two microphones (still to come) only change what goes in, not the stage.
 *
 * - solo: one part, every line.
 * - duelo: two parts with every line. With one microphone, by turns (two rounds: the second right after the first);
 *   with two, at once.
 * - dueto: two parts, the lines shared out by stanzas (alternating), a stanza already sung (the chorus) by both.
 */
import type { Forma } from './mesa.ts'

/** A line of the lyrics: when it starts (seconds of the song, the lyrics' offset applied) and its text. */
export interface Linea {
  t: number
  text: string
  /** when its singing ends, and each of its words' times, once fitted to the voice (encaje.ts) */
  e?: number
  palabras?: PalabraLinea[]
}
export interface PalabraLinea { t: number; e: number; w: string }

/** A microphone: the input device and its channel (a mixer with two microphones gives one per channel). */
export interface MicInput { deviceId: string; channel: number }

/** Who sings in a round: a participant, their microphone and the lines that are theirs (indices of the lyrics). */
export interface Parte { participante: string; micro: MicInput; lineas: number[] }

/** A pass of the song on the stage: the parts that sing it at once. */
export interface Ronda { partes: Parte[] }

/** The computer's default microphone. */
export const MICRO_DEFECTO: MicInput = { deviceId: 'default', channel: 0 }

/** A silence this long between two lines starts another stanza. */
const PAUSA = 5.5
/** At most this many lines before the other singer takes over. */
const BLOQUE = 4

const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ]+/g, ' ').trim()
/** Whether a line has words to sing (not an empty line nor a ♪). */
export const cantable = (l: Linea) => plano(l.text).length > 0

/** The lyrics' sung lines in blocks: stanzas (split by a long silence or an empty line), each of at most BLOQUE lines. */
export function bloques(lineas: Linea[]): number[][] {
  const out: number[][] = []
  let actual: number[] = []
  const cierra = () => {
    // a long stanza in even blocks (8 lines: 4 and 4, not 4, 3 and 1)
    const partes = Math.ceil(actual.length / BLOQUE)
    const tam = Math.ceil(actual.length / partes)
    for (let i = 0; i < actual.length; i += tam) out.push(actual.slice(i, i + tam))
    actual = []
  }
  for (let i = 0; i < lineas.length; i++) {
    if (!cantable(lineas[i])) { cierra(); continue }
    const prev = actual[actual.length - 1]
    if (prev != null && lineas[i].t - lineas[prev].t > PAUSA) cierra()
    actual.push(i)
  }
  cierra()
  return out
}

/**
 * The duet's lines: for each line, who sings it (0 the first, 1 the second, 2 both; -1 nobody: an empty line). Blocks
 * alternate; a block with the words of one sung before (the chorus) is for both.
 */
export function repartir(lineas: Linea[]): number[] {
  const quien = lineas.map(() => -1)
  const vistos = new Set<string>()
  let turno = 0
  for (const b of bloques(lineas)) {
    const texto = b.map((i) => plano(lineas[i].text)).join('|')
    const estribillo = vistos.has(texto)
    vistos.add(texto)
    const q = estribillo ? 2 : turno
    if (!estribillo) turno = 1 - turno
    for (const i of b) quien[i] = q
  }
  return quien
}

/** The rounds of a song sung so: `cantantes` already complete (as the queue checks), `micros` the ones there are. */
export function rondas(forma: Pick<Forma, 'modo' | 'cantantes'>, lineas: Linea[], micros: MicInput[] = [MICRO_DEFECTO]): Ronda[] {
  const mics = micros.length ? micros : [MICRO_DEFECTO]
  const todas = lineas.map((_, i) => i).filter((i) => cantable(lineas[i]))
  const [a, b] = forma.cantantes
  if (forma.modo === 'solo' || !b) return [{ partes: [{ participante: a, micro: mics[0], lineas: todas }] }]
  if (forma.modo === 'duelo') {
    const pa: Parte = { participante: a, micro: mics[0], lineas: todas }
    const pb: Parte = { participante: b, micro: mics[1] || mics[0], lineas: todas }
    return mics.length > 1 ? [{ partes: [pa, pb] }] : [{ partes: [pa] }, { partes: [pb] }]
  }
  const quien = repartir(lineas)
  const de = (k: number) => todas.filter((i) => quien[i] === k || quien[i] === 2)
  // one microphone: they pass it (or sing close to it) — each line is scored for whoever it belongs to
  return [{ partes: [{ participante: a, micro: mics[0], lineas: de(0) }, { participante: b, micro: mics[1] || mics[0], lineas: de(1) }] }]
}

/** The line that is sounding at second `t` (the last one started), -1 before the first. */
export function lineaEn(lineas: Linea[], t: number): number {
  let lo = 0
  let hi = lineas.length - 1
  let res = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (lineas[mid].t <= t) { res = mid; lo = mid + 1 } else hi = mid - 1
  }
  return res
}

/** Who sings line `i` in a round: the participants whose part has it. */
export function quienCanta(r: Ronda, i: number): string[] {
  return r.partes.filter((p) => p.lineas.includes(i)).map((p) => p.participante)
}

/** How far into the line the song is (0–1), for the lyrics' fill: up to the next line's start (at most 6 s). */
export function avanceLinea(lineas: Linea[], i: number, t: number, fin?: number): number {
  if (i < 0 || i >= lineas.length) return 0
  const a = lineas[i].t
  const b = Math.min(lineas[i + 1]?.t ?? fin ?? a + 4, a + 6)
  return b > a ? Math.min(1, Math.max(0, (t - a) / (b - a))) : 1
}
