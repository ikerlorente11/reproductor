/**
 * How hard a song is to sing (1–5), from its melody and its lyrics: how fast the words go (syllables per second of
 * singing: a rap is many, a children's song few), how wide the melody is (the semitones between its low and high
 * notes) and how much it jumps from one note to the next. Each is brought to 0–1 between an easy and a hard value;
 * the speed alone can make it hard, else the three are weighed. Measured (syllables/s · semitones · jump): Dragon Ball
 * Rap 6.4 · 4 · 1.8 → 5; Partiendo la pana 3.7 · 18 · 3.4 → 4; Paseo 2.9 · 13 · 3 → 3; Pastillas de freno
 * 3.1 · 12 · 2.7 → 3.
 */
import type { Linea } from './actuacion.ts'
import type { Nota } from './melodia.ts'

export type NivelDificultad = 1 | 2 | 3 | 4 | 5
export interface Dificultad {
  nivel: NivelDificultad
  /** syllables per second while singing (or notes, without lyrics) */
  velocidad: number
  /** semitones between the low and high notes (most of them) */
  rango: number
  /** semitones from one note to the next, on average */
  saltos: number
}
export const NOMBRE_DIFICULTAD: Record<NivelDificultad, string> = { 1: 'Muy fácil', 2: 'Fácil', 3: 'Media', 4: 'Difícil', 5: 'Muy difícil' }

/** Syllables of a text, about (Spanish and English): each group of vowels, at least one a word. */
export function silabas(texto: string): number {
  let n = 0
  for (const w of texto.toLowerCase().split(/[^a-záéíóúüñ']+/)) {
    if (!w) continue
    // «y» before a vowel is a consonant (haya, yo); at the end, a vowel (muy, hey)
    n += Math.max(1, (w.replace(/y(?=[aeiouáéíóú])/g, 'j').match(/[aeiouáéíóúüy]+/g) || []).length)
  }
  return n
}

const entre = (x: number, facil: number, dificil: number) => Math.max(0, Math.min(1, (x - facil) / (dificil - facil)))
const percentil = (xs: number[], p: number) => {
  const o = [...xs].sort((a, b) => a - b)
  return o.length ? o[Math.min(o.length - 1, Math.floor(p * o.length))] : 0
}

/** How hard it is, from its notes and (if it has them) its lines; null without a melody. */
export function dificultadDe(notas: Nota[], lineas: Linea[] | null | undefined): Dificultad | null {
  if (notas.length < 10) return null
  // speed: each line's syllables over how long it lasts (to the next line, at most 6 s: a pause after it is not
  // singing). Not over the melody's notes: a rap barely has any (it is spoken)
  let sil = 0
  let tiempo = 0
  const ls = (lineas || []).filter((l) => l.text.trim())
  for (let i = 0; i < ls.length; i++) {
    const dura = Math.min((ls[i + 1]?.t ?? ls[i].t + 4) - ls[i].t, 6)
    if (dura < 0.5) continue
    sil += silabas(ls[i].text)
    tiempo += dura
  }
  const total = notas.reduce((s, n) => s + (n.b - n.a), 0)
  // without lyrics: the notes per second of singing, a syllable each, about (fewer than there are: under-counts a rap)
  const conLetra = tiempo > 20
  const velocidad = conLetra ? sil / tiempo : notas.length / Math.max(1, total)
  const ns = notas.map((n) => n.n)
  // the melody's extraction slips an octave now and then: the middle 80 % of the notes
  const rango = percentil(ns, 0.9) - percentil(ns, 0.1)
  let suma = 0
  let k = 0
  for (let i = 1; i < notas.length; i++) {
    if (notas[i].a - notas[i - 1].b > 0.4) continue
    suma += Math.abs(notas[i].n - notas[i - 1].n)
    k++
  }
  const saltos = k ? suma / k : 0
  // the speed alone can make it hard (a rap: fast, on two notes); if not, all three together
  const rapidez = conLetra ? entre(velocidad, 2, 6) : entre(velocidad, 4, 9)
  const s = Math.max(rapidez, 0.45 * rapidez + 0.35 * entre(rango, 5, 16) + 0.2 * entre(saltos, 1.5, 4.5))
  const nivel = Math.max(1, Math.min(5, 1 + Math.round(s * 4))) as NivelDificultad
  return { nivel, velocidad: Math.round(velocidad * 10) / 10, rango, saltos: Math.round(saltos * 10) / 10 }
}
