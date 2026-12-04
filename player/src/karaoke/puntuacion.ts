/**
 * The karaoke's score: up to 10 000, without difficulty levels. Each note of the melody is marked as it is sung, on
 * three things:
 *
 * - tono (afinación): how close the singer is to the melody, without minding the octave (a man singing a woman's song
 *   an octave down sings it right). Within 40 cents, all; from there down to nothing at 150 cents. A small slack in time
 *   (the voice shifted up to ±80 ms as a whole, per note) so neither the pitch nor the rhythm are marked down for the delay
 *   from the speakers to the microphone (until it is calibrated).
 * - ritmo: coming in when the note starts (within 100 ms, all; nothing at 400 ms). A note bound to the one before it has
 *   no start to hear: there, singing all of it is the rhythm.
 * - constancia: holding the note steady (the spread of the voice within it; vibrato is allowed for). Only notes of
 *   0.3 s or more: in shorter ones it is the tuning.
 *
 * The voice's delay is calibrated (calibracion.ts); what is left is found as the song goes: each note is looked for
 * around the shift the last notes sung came with (up to ±250 ms), so a delay of the speakers is not marked as rhythm.
 *
 * A note is worth its length (up to 1.2 s: long notes do not take the song) and what was sung of it (`cobertura`). A
 * run of good notes raises the multiplier (×2 at 8, ×3 at 16, ×4 at 24) and a missed note drops it. 80 % of the score
 * is how each note was sung against singing them all perfectly; 20 %, the same under the multiplier (against a run from
 * the first note to the last): the runs count, without half a song sung perfectly being a quarter of the points.
 * 10 000 is still the most.
 *
 * Pure: the melody (its notes and its pitch every 10 ms) and the singer's voice (its pitch every 10 ms, NaN quiet)
 * go in; the score comes out. The stage feeds it as it goes (`Marcador`) to show the score, the run and «¡Perfecto!».
 */
import type { Nota } from './melodia.ts'

export interface Calidad {
  /** the note as a whole (0–1): what counts towards the score */
  q: number
  afinacion: number
  ritmo: number
  constancia: number
  /** how much of the note was sung (0–1) */
  cobertura: number
  /** how far the voice was shifted to fit it (frames; +: it came late) */
  desplaz?: number
}

/** how a line went, as the stage says it */
export type Nivel = 'perfecto' | 'genial' | 'bien' | 'casi' | 'fallo'

/** What the score says as it goes. */
export type Evento =
  | { tipo: 'nota'; i: number; calidad: Calidad; combo: number; multi: number; puntos: number }
  | { tipo: 'linea'; linea: number; nivel: Nivel; q: number }

export interface Resultado {
  puntos: number
  estrellas: number
  afinacion: number
  ritmo: number
  constancia: number
  cobertura: number
  notas: number
  perfectas: number
  comboMax: number
  comentario: string
}

const TOLERANCIA = 8 // frames (±80 ms) the voice may be shifted, per note
/** the most the song's shift is followed (frames: ±250 ms): beyond, it is not the delay, it is singing out of time */
const ALINEADO_MAX = 25
const PESO_MAX = 1.2
export const COMBO_PASO = 8
export const MULTI_MAX = 4
/** a note this good keeps the run going; this bad, breaks it */
const BUENA = 0.6
const MALA = 0.3

const clamp = (x: number) => Math.min(1, Math.max(0, x))

/** How far apart two pitches are (cents, 0–600), without minding the octave. */
export function distancia(voz: number, ref: number): number {
  const d = Math.abs((voz - ref) * 100) % 1200
  return d > 600 ? 1200 - d : d
}

/** A frame's tuning (0–1): all within 40 cents, nothing at 150. */
export function afinado(cents: number): number {
  return clamp(1 - (cents - 40) / 110)
}

/** The multiplier a note is sung under, after `combo` good notes in a row. */
export const multiplicador = (combo: number) => Math.min(MULTI_MAX, 1 + Math.floor(combo / COMBO_PASO))
/** What a note is worth (its length, up to PESO_MAX). */
export const peso = (n: Nota) => Math.min(PESO_MAX, Math.max(0.05, n.b - n.a))

/**
 * How note `n` was sung: `tono` the melody's pitch per frame (MIDI, NaN without voice), `voz` the singer's (the same
 * frames), `hop` the frame (s), `antes` where the note before ends (s): right before this one, there is no start to
 * hear; and coming in is looked for after it, not in the tail of that one. `base`: the shift the song's voice has been
 * found to come with so far (frames): this note is looked for around it.
 */
export function evaluarNota(n: Nota, tono: ArrayLike<number>, voz: ArrayLike<number>, hop: number, antes?: number, base = 0): Calidad {
  const ligada = antes != null && n.a - antes < 0.08
  const a = Math.round(n.a / hop)
  const b = Math.max(a + 1, Math.round(n.b / hop))
  const ref = (k: number) => { const r = k >= 0 && k < tono.length ? tono[k] : NaN; return isNaN(r) ? n.n : r }
  const cantado = (k: number) => k >= 0 && k < voz.length && !isNaN(voz[k])
  // the voice shifted as a whole (±80 ms around `base`, the shift that fits it best): the measuring's delay does not
  // cost tuning, and a voice that wanders does not find a tuned frame at every turn
  let suma = 0
  let desplaz = base
  for (let j = base - TOLERANCIA; j <= base + TOLERANCIA; j++) {
    let s = 0
    for (let k = a; k < b; k++) if (cantado(k + j)) s += afinado(distancia(voz[k + j], ref(k)))
    if (s > suma || (s === suma && Math.abs(j - base) < Math.abs(desplaz - base))) { suma = s; desplaz = j }
  }
  let sonadas = 0
  for (let k = a; k < b; k++) if (cantado(k + desplaz)) sonadas++
  const desvios: number[] = []
  let conVoz = 0
  for (let k = a; k < b; k++) {
    if (!cantado(k + desplaz)) continue
    conVoz++
    // signed, for the spread: the voice brought to the reference's octave
    let d = (voz[k + desplaz] - ref(k)) * 100
    d = ((d % 1200) + 1800) % 1200 - 600
    if (Math.abs(d) < 150) desvios.push(d)
  }
  suma = conVoz ? (suma / conVoz) * sonadas : 0
  const total = b - a
  const cobertura = sonadas / total
  if (!sonadas) return { q: 0, afinacion: 0, ritmo: 0, constancia: 0, cobertura: 0, desplaz: base }
  const afinacion = suma / sonadas

  // coming in on time: the first frame (from a bit before) that sings the note
  let ritmo = cobertura
  if (!ligada) {
    const desde = base + Math.max(a - Math.round(0.3 / hop), antes != null ? Math.round(antes / hop) + 2 : -Infinity)
    const hasta = base + Math.min(b, a + Math.round(0.45 / hop))
    ritmo = 0
    for (let k = desde; k < hasta; k++) {
      if (cantado(k) && afinado(distancia(voz[k], ref(Math.max(a, k - base)))) >= 0.7) {
        // against the song's shift, not this note's: the note's own slack is for the tuning, not for coming in late
        const e = Math.abs(k - base - a) * hop
        ritmo = clamp(1 - Math.max(0, e - 0.1) / 0.3)
        break
      }
    }
  }

  // steady: the spread around its own centre (a vibrato of ±30 cents is fine)
  let constancia = afinacion
  if (n.b - n.a >= 0.3 && desvios.length >= 5) {
    const media = desvios.reduce((x, y) => x + y, 0) / desvios.length
    const sd = Math.sqrt(desvios.reduce((x, y) => x + (y - media) ** 2, 0) / desvios.length)
    constancia = clamp(1 - Math.max(0, sd - 25) / 60)
  }

  const q = clamp(Math.min(1, cobertura / 0.75) * (0.6 * afinacion + 0.25 * ritmo + 0.15 * constancia))
  return { q, afinacion, ritmo, constancia, cobertura, desplaz }
}

export function nivel(q: number): Nivel {
  return q >= 0.88 ? 'perfecto' : q >= 0.72 ? 'genial' : q >= 0.5 ? 'bien' : q >= 0.25 ? 'casi' : 'fallo'
}

export function estrellas(puntos: number): number {
  return puntos >= 9000 ? 5 : puntos >= 7500 ? 4 : puntos >= 6000 ? 3 : puntos >= 4000 ? 2 : puntos >= 2000 ? 1 : 0
}

/** A comment on how it went: by the score, and what to work on (the weakest of the three). */
export function comentario(r: Pick<Resultado, 'puntos' | 'afinacion' | 'ritmo' | 'constancia' | 'cobertura'>): string {
  if (r.cobertura < 0.15) return 'El micro apenas te ha oído: acércatelo y canta sin miedo.'
  const base = r.puntos >= 9000 ? '¡Actuación de estudio!' : r.puntos >= 7500 ? '¡Qué bien cantas!' : r.puntos >= 6000 ? 'Muy bien cantada.'
    : r.puntos >= 4000 ? 'Nada mal.' : r.puntos >= 2000 ? 'Se nota que lo disfrutas.' : 'Lo importante es pasarlo bien.'
  if (r.puntos >= 9000) return base
  const flojo = [['afinacion', r.afinacion], ['ritmo', r.ritmo], ['constancia', r.constancia]].sort((x, y) => (x[1] as number) - (y[1] as number))[0][0]
  const peor = Math.min(r.afinacion, r.ritmo, r.constancia)
  if (r.cobertura < 0.6 && peor >= 0.8) return `${base} Te has dejado muchas notas sin cantar: síguelas aunque no te sepas la letra.`
  const consejo = { afinacion: 'Fíjate en las barras: tu línea tiene que ir encima de ellas.', ritmo: 'Entra justo cuando empieza cada nota, ni antes ni después.',
                    constancia: 'Aguanta las notas largas sin que se te vayan.' }[flojo as 'afinacion' | 'ritmo' | 'constancia']
  return `${base} ${consejo}`
}

/**
 * The score of one part as the song goes: its notes (in order), with the line each one falls in (-1: none), and the
 * melody's pitch. `evaluar` marks the notes ended by second `hasta` against the singer's voice so far.
 */
export class Marcador {
  readonly notas: Nota[]
  private readonly lineas: number[]
  private readonly tono: ArrayLike<number>
  private readonly hop: number
  private readonly maximo: number
  private readonly maximoBase: number
  private base = 0
  private hechas = 0
  /** the shift the voice comes with in this song (frames): the median of the last notes sung well enough */
  private alineado = 0
  private desplazados: number[] = []
  private crudo = 0
  private combo = 0
  readonly calidades: Calidad[] = []
  comboMax = 0

  constructor(notas: Nota[], lineas: number[], tono: ArrayLike<number>, hop: number) {
    this.notas = notas
    this.lineas = lineas
    this.tono = tono
    this.hop = hop
    // all of them perfect, each under the multiplier its run would give
    this.maximo = notas.reduce((s, n, i) => s + peso(n) * multiplicador(i), 0)
    this.maximoBase = notas.reduce((s, n) => s + peso(n), 0)
  }

  /** the score so far (out of 10 000 for the whole song) */
  get puntos(): number {
    return this.maximo ? Math.round(10000 * (0.8 * (this.base / this.maximoBase) + 0.2 * (this.crudo / this.maximo))) : 0
  }
  get racha(): number { return this.combo }
  get multi(): number { return multiplicador(this.combo) }
  get terminado(): boolean { return this.hechas >= this.notas.length }
  /** the voice's shift found in the song (seconds; +: it comes late) */
  get desfase(): number { return this.alineado * this.hop }

  evaluar(voz: ArrayLike<number>, hasta: number): Evento[] {
    const out: Evento[] = []
    while (this.hechas < this.notas.length && this.notas[this.hechas].b <= hasta) {
      const i = this.hechas++
      const n = this.notas[i]
      const c = evaluarNota(n, this.tono, voz, this.hop, i > 0 ? this.notas[i - 1].b : undefined, this.alineado)
      // the song's shift, from the notes sung (its tuning tells where the voice is): what the delay to the microphone
      // left after the calibration, so the rest of the song is looked for there
      if (c.cobertura >= 0.4 && c.afinacion >= 0.6 && c.desplaz != null) {
        this.desplazados.push(c.desplaz)
        if (this.desplazados.length > 9) this.desplazados.shift()
        const orden = [...this.desplazados].sort((x, y) => x - y)
        this.alineado = Math.max(-ALINEADO_MAX, Math.min(ALINEADO_MAX, orden[orden.length >> 1]))
      }
      this.calidades.push(c)
      const m = multiplicador(this.combo)
      this.crudo += peso(n) * c.q * m
      this.base += peso(n) * c.q
      if (c.q >= BUENA) this.combo++
      else if (c.q < MALA) this.combo = 0
      this.comboMax = Math.max(this.comboMax, this.combo)
      out.push({ tipo: 'nota', i, calidad: c, combo: this.combo, multi: multiplicador(this.combo), puntos: this.puntos })
      // the line is over when its last note is: how it went, as a whole
      const l = this.lineas[i]
      if (l >= 0 && this.lineas[i + 1] !== l) {
        let s = 0
        let w = 0
        for (let k = i; k >= 0 && this.lineas[k] === l; k--) { s += peso(this.notas[k]) * this.calidades[k].q; w += peso(this.notas[k]) }
        const q = w ? s / w : 0
        out.push({ tipo: 'linea', linea: l, nivel: nivel(q), q })
      }
    }
    return out
  }

  /** The song sung (what is left marked as it is). */
  resultado(voz: ArrayLike<number>): Resultado {
    this.evaluar(voz, Infinity)
    let w = 0
    const suma = { afinacion: 0, ritmo: 0, constancia: 0, cobertura: 0 }
    this.notas.forEach((n, i) => {
      const p = peso(n)
      const c = this.calidades[i]
      w += p
      // the tuning, the rhythm and the steadiness of what was sung (what was not is the coverage)
      const sonada = c.cobertura > 0 ? 1 : 0
      suma.afinacion += p * c.afinacion * sonada
      suma.constancia += p * c.constancia * sonada
      suma.ritmo += p * c.ritmo * sonada
      suma.cobertura += p * c.cobertura
    })
    const cantadas = this.notas.reduce((s, n, i) => s + (this.calidades[i].cobertura > 0 ? peso(n) : 0), 0)
    const puntos = this.puntos
    const r = {
      puntos, estrellas: estrellas(puntos),
      afinacion: cantadas ? suma.afinacion / cantadas : 0,
      constancia: cantadas ? suma.constancia / cantadas : 0,
      ritmo: cantadas ? suma.ritmo / cantadas : 0,
      cobertura: w ? suma.cobertura / w : 0,
      notas: this.notas.length,
      perfectas: this.calidades.filter((c) => c.q >= 0.88).length,
      comboMax: this.comboMax
    }
    return { ...r, comentario: comentario(r) }
  }
}
