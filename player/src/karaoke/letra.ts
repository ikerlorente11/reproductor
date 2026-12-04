/**
 * The lyrics on the stage, fitted to the song with what the karaoke pack measured of its voice (the separated voice's
 * notes and pitch): the whole lyrics' shift corrected when the lines start off the voice (LRC files often come a bit
 * early or late), and each line filled word by word as the voice sings it (the lyrics only say when each line starts).
 * Pure.
 */
import type { Linea } from './actuacion.ts'
import type { Nota } from './melodia.ts'

/** Where the voice comes in (seconds): a voiced frame after at least `silencio` seconds without voice. */
export function entradas(f0: ArrayLike<number>, hop: number, silencio = 0.25): number[] {
  const out: number[] = []
  let callado = Infinity
  for (let k = 0; k < f0.length; k++) {
    const voz = f0[k] > 0 && !Number.isNaN(f0[k])
    if (voz && callado * hop >= silencio) out.push(k * hop)
    callado = voz ? 0 : callado + 1
  }
  return out
}

const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * How far off the lyrics are (seconds to add to every line; 0 if they fit or it is not clear). Each sung line should
 * start where the voice comes in: the shift (±2.5 s) that brings the lines' starts closest to the voice's entries,
 * counting each line up to 0.5 s off (a line sung through without a breath does not pull it). Only a clear gain counts:
 * at least 0.15 s of shift and a tenth of a second closer on average.
 */
export function desfaseLetra(lineas: Linea[], f0: ArrayLike<number>, hop: number): number {
  const cantadas = lineas.filter((l) => plano(l.text).replace(/[^a-z0-9ñ]/g, '').length > 0).map((l) => l.t)
  const es = entradas(f0, hop)
  if (cantadas.length < 4 || es.length < 4) return 0
  const coste = (o: number) => {
    let s = 0
    let j = 0
    for (const t0 of cantadas) {
      const t = t0 + o
      while (j + 1 < es.length && es[j + 1] <= t) j++
      const d = Math.min(Math.abs(es[j] - t), j + 1 < es.length ? Math.abs(es[j + 1] - t) : Infinity)
      s += Math.min(0.5, d)
    }
    return s / cantadas.length
  }
  const base = coste(0)
  let mejor = 0
  let min = base
  for (let o = -2.5; o <= 2.5001; o += 0.02) {
    const c = coste(o)
    if (c < min - 1e-9 || (Math.abs(c - min) < 1e-9 && Math.abs(o) < Math.abs(mejor))) { min = c; mejor = o }
  }
  return Math.abs(mejor) >= 0.15 && base - min >= 0.1 ? Math.round(mejor * 100) / 100 : 0
}

/** About how many syllables a word has (groups of vowels; at least one): what it takes to sing it. */
export function silabas(palabra: string): number {
  const p = plano(palabra).replace(/[^a-zñ]/g, '')
  if (!p) return 0
  return Math.max(1, (p.match(/[aeiouy]+/g) || []).length)
}

/**
 * How far the filling of a line goes at second `t` (0–1 of its characters): the line runs from `a` to `b` (the next
 * one), and is sung while the voice sings (`notas`, the separated voice's): its words, by syllables, over the time the
 * voice is heard in the line. Silences hold it; without notes in the line, it goes evenly from `a` to `b`.
 */
export function rellenoLinea(texto: string, a: number, b: number, notas: Nota[], t: number): number {
  if (t <= a) return 0
  if (t >= b) return 1
  // the voice in the line: its notes, cut to it
  const tramos: [number, number][] = []
  for (const n of notas) {
    if (n.b <= a) continue
    if (n.a >= b) break
    tramos.push([Math.max(a, n.a), Math.min(b, n.b)])
  }
  const total = tramos.reduce((s, [x, y]) => s + (y - x), 0)
  let f: number
  if (total < 0.2) f = (t - a) / (b - a)
  else {
    let hecho = 0
    for (const [x, y] of tramos) { if (t <= x) break; hecho += Math.min(t, y) - x }
    f = hecho / total
  }
  // the words by syllables; what is filled, by characters (the gradient goes over the line's width)
  const palabras = texto.split(/(\s+)/)
  const pesos = palabras.map((w) => silabas(w))
  const suma = pesos.reduce((x, y) => x + y, 0)
  if (!suma) return f
  const largo = texto.length
  let acum = 0
  let chars = 0
  for (let i = 0; i < palabras.length; i++) {
    const w = pesos[i] / suma
    if (w > 0 && acum + w >= f) return Math.min(1, (chars + palabras[i].length * ((f - acum) / w)) / largo)
    acum += w
    chars += palabras[i].length
  }
  return 1
}
