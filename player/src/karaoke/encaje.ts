/**
 * The published lyrics put where this recording sings them. The words of the lyrics are right and their times often are
 * not (none at all, or those of another edition); what the pack hears in the separated voice (Whisper: generadas.ts)
 * is the other way round: right times, some words wrong. Both are aligned word by word: each line takes the times of
 * its words as they were heard; the lines not heard (a «pa papa pa») go to the voice's phrases left between the lines
 * around them. If the two have too little in common they are not the same song: then what was heard is the lyrics.
 *
 * Pure.
 */
import type { Linea, PalabraLinea } from './actuacion.ts'
import { silabas } from './letra.ts'

export interface Encaje {
  lineas: Linea[]
  /** published: the lyrics given, with the times heard; oida: what was heard, as it is */
  origen: 'publicada' | 'oida'
  /** how much of what was heard is in the lyrics given (0–1) */
  acierto: number
}

const plana = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** Under this, the lyrics given are another song's (or another language's). */
const ACIERTO_MIN = 0.4
/** Two words of a line heard further apart than this (seconds) are not the same singing of it. */
const SALTO = 3
/** About what a syllable takes to sing (seconds), for a word with no time of its own. */
const SILABA = 0.22

/** How alike two words are (1 the same; 0 nothing alike), by their edit distance. */
export function parecido(a: string, b: string): number {
  if (a === b) return 1
  const n = a.length
  const m = b.length
  if (Math.min(n, m) < 3 || Math.abs(n - m) > Math.max(n, m) / 2) return 0
  let fila = Array.from({ length: m + 1 }, (_, j) => j)
  for (let i = 1; i <= n; i++) {
    const otra = [i]
    for (let j = 1; j <= m; j++) otra[j] = Math.min(fila[j] + 1, otra[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    fila = otra
  }
  const s = 1 - fila[m] / Math.max(n, m)
  return s >= 0.6 ? s : 0
}

const valor = (w: string) => (w.length <= 2 ? 0.5 : 1)

/**
 * The words of `a` paired with those of `b`, in order: for each of `a`, the index in `b` (-1: none). The pairing that is
 * worth the most: alike words, and more when they come one after the other (a loose «de» far off is worth little).
 * `cerca(i, j)`: what is taken off a pair (0–1) for being out of its time.
 */
export function emparejar(a: string[], b: string[], cerca?: (i: number, j: number) => number): number[] {
  const n = a.length
  const m = b.length
  const W = m + 1
  // the best up to (i, j), and the best ending in the pair (i, j)
  const mejor = new Float32Array((n + 1) * W)
  const par = new Float32Array((n + 1) * W)
  const memoria = new Map<string, number>()
  const alike = (x: string, y: string) => {
    if (x === y) return 1
    const k = `${x} ${y}`
    let s = memoria.get(k)
    if (s === undefined) { s = parecido(x, y); memoria.set(k, s) }
    return s
  }
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const c = i * W + j
      let v = Math.max(mejor[c - W], mejor[c - 1])
      const s = alike(a[i - 1], b[j - 1])
      if (s > 0) {
        const vale = s * valor(a[i - 1]) - (cerca ? cerca(i - 1, j - 1) : 0)
        const seguida = par[c - W - 1] > 0 ? par[c - W - 1] + 0.6 : 0
        const p = Math.max(mejor[c - W - 1], seguida) + vale
        if (vale > 0) { par[c] = p; if (p > v) v = p }
      }
      mejor[c] = v
    }
  }
  const out: number[] = Array(n).fill(-1)
  let i = n
  let j = m
  let enPar = false
  while (i > 0 && j > 0) {
    const c = i * W + j
    if (enPar || (par[c] > 0 && par[c] >= mejor[c] - 1e-5)) {
      out[i - 1] = j - 1
      // whether it came from the pair right before it
      const antes = par[c - W - 1]
      enPar = antes > 0 && antes + 0.6 >= mejor[c - W - 1]
      i--
      j--
    } else if (mejor[c - W] >= mejor[c - 1]) i--
    else j--
  }
  return out
}

/** The voice's phrases (seconds): voiced runs, joined across silences under `silencio`, of at least 0.15 s. */
export function frases(f0: ArrayLike<number>, hop: number, silencio = 0.25): [number, number][] {
  const out: [number, number][] = []
  for (let k = 0; k < f0.length; k++) {
    if (!(f0[k] > 0)) continue
    const t = k * hop
    const u = out[out.length - 1]
    if (u && t - u[1] <= silencio) u[1] = t + hop
    else out.push([t, t + hop])
  }
  return out.filter(([a, b]) => b - a >= 0.15)
}

const silabasDe = (texto: string) => texto.split(/\s+/).reduce((s, w) => s + silabas(w), 0)

/**
 * Lines nobody heard, given to the voice's phrases `fs` between the lines around them: each takes some phrases in a
 * row, so that each lasts what its syllables ask for and starts after a silence; with fewer phrases than lines, they
 * share the time sung. Null: there is no voice for them (sung by nobody here).
 */
export function repartirEnFrases(pesos: number[], fs: [number, number][]): [number, number][] | null {
  const cantado = fs.reduce((s, [a, b]) => s + b - a, 0)
  const total = pesos.reduce((s, p) => s + p, 0)
  if (!fs.length || !total || cantado < total * 0.06) return null
  const n = pesos.length
  const m = fs.length
  if (m >= n) {
    const acum = [0]
    for (const [a, b] of fs) acum.push(acum[acum.length - 1] + b - a)
    const porSilaba = cantado / total
    // coste[i][j]: the first i lines on the first j phrases
    const coste = Array.from({ length: n + 1 }, () => Array(m + 1).fill(Infinity))
    const desde = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0))
    coste[0][0] = 0
    for (let i = 1; i <= n; i++) for (let j = i; j <= m - (n - i); j++) for (let k = i - 1; k < j; k++) {
      if (coste[i - 1][k] === Infinity) continue
      const pide = pesos[i - 1] * porSilaba
      const silencio = k > 0 ? Math.min(1, fs[k][0] - fs[k - 1][1]) : 1
      const c = coste[i - 1][k] + Math.abs(acum[j] - acum[k] - pide) / Math.max(0.5, pide) - 0.5 * silencio
      if (c < coste[i][j]) { coste[i][j] = c; desde[i][j] = k }
    }
    const out: [number, number][] = []
    for (let i = n, j = m; i > 0; j = desde[i][j], i--) out.unshift([fs[desde[i][j]][0], fs[j - 1][1]])
    return out
  }
  const en = (x: number) => { // the moment with `x` seconds sung
    for (const [a, b] of fs) { if (x <= b - a) return a + x; x -= b - a }
    return fs[m - 1][1]
  }
  let hecho = 0
  return pesos.map((p) => {
    const a = en((hecho / total) * cantado + 1e-6)
    hecho += p
    return [a, en((hecho / total) * cantado)] as [number, number]
  })
}

interface Hueco { t: number; e: number }

/** The words of a line with their times: the heard ones as they were heard, the rest between them by their syllables. */
function palabrasDe(textos: string[], oidas: (Hueco | null)[], a: number, b: number): PalabraLinea[] {
  const pesos = textos.map((w) => Math.max(1, silabas(w)))
  const out: PalabraLinea[] = []
  for (let i = 0; i < textos.length;) {
    const o = oidas[i]
    if (o) { out.push({ t: o.t, e: o.e, w: textos[i] }); i++; continue }
    let j = i
    while (j < textos.length && !oidas[j]) j++
    const x = Math.max(a, out[out.length - 1]?.e ?? a)
    const y = Math.max(x, oidas[j]?.t ?? b)
    const total = pesos.slice(i, j).reduce((s, p) => s + p, 0)
    let t = x
    for (; i < j; i++) {
      const e = t + ((y - x) * pesos[i]) / total
      out.push({ t, e, w: textos[i] })
      t = e
    }
  }
  return out
}

/**
 * The lyrics given (`letra`: its lines; without times, `conTiempos` false) fitted to what was heard (`oidas`: the lines
 * the pack wrote, with their words) and to the voice (`f0` every `hop` seconds). Null: nothing was heard to fit it to.
 */
export function encajar(letra: Linea[], conTiempos: boolean, oidas: Linea[], f0: ArrayLike<number>, hop: number): Encaje | null {
  const heard = oidas.flatMap((l) => l.palabras || []).filter((p) => plana(p.w)).sort((x, y) => x.t - y.t)
  if (heard.length < 8) return null
  const lo = oidas.filter((l) => l.text.trim())
  const sola: Encaje = { lineas: lo, origen: 'oida', acierto: 0 }
  const lineas = letra.filter((l) => plana(l.text))
  if (!lineas.length) return sola

  const palabras = lineas.map((l) => l.text.trim().split(/\s+/))
  const a: string[] = []
  const de: [number, number][] = [] // line and place in it of each word
  palabras.forEach((ws, i) => ws.forEach((w, k) => { const p = plana(w); if (p) { a.push(p); de.push([i, k]) } }))
  const b = heard.map((p) => plana(p.w))
  let pares = emparejar(a, b)
  // with times of their own: what they are off by is known now, and a repeated line goes to the one of its time
  let desfase = 0
  if (conTiempos) {
    const ds = pares.map((j, i) => (j >= 0 && de[i][1] === 0 ? heard[j].t - lineas[de[i][0]].t : NaN)).filter((d) => !isNaN(d)).sort((x, y) => x - y)
    if (ds.length >= 4) {
      desfase = ds[ds.length >> 1]
      pares = emparejar(a, b, (i, j) => Math.min(0.45, Math.max(0, Math.abs(heard[j].t - lineas[de[i][0]].t - desfase) - 4) / 20))
    }
  }

  const pesoOido = b.reduce((s, w) => s + valor(w), 0)
  const acierto = pares.reduce((s, j) => s + (j >= 0 ? valor(b[j]) : 0), 0) / pesoOido
  if (acierto < ACIERTO_MIN) return { ...sola, acierto }

  // ---- each line, from its words heard ----
  const suyas: (Hueco | null)[][] = palabras.map((ws) => ws.map(() => null))
  pares.forEach((j, i) => { if (j >= 0) suyas[de[i][0]][de[i][1]] = { t: heard[j].t, e: heard[j].e } })
  const sitio: (Hueco | null)[] = lineas.map((_, i) => {
    const ws = suyas[i]
    const con = ws.map((o, k) => (o ? k : -1)).filter((k) => k >= 0)
    if (!con.length) return null
    // words of it heard far apart (Whisper drags one over a break): only the bigger group is this line
    const grupos: number[][] = [[con[0]]]
    for (const k of con.slice(1)) {
      const g = grupos[grupos.length - 1]
      const u = g[g.length - 1]
      if (ws[k]!.t - ws[u]!.e > SALTO + (k - u - 1) * 2 * SILABA) grupos.push([k])
      else g.push(k)
    }
    const largo = (g: number[]) => g.reduce((s, k) => s + plana(palabras[i][k]).length, 0)
    const g = grupos.reduce((x, y) => (largo(y) > largo(x) ? y : x))
    for (const k of con) if (!g.includes(k)) ws[k] = null
    // too little of a line to say it is it («de», in a line of eight words)
    const total = palabras[i].reduce((s, w) => s + plana(w).length, 0)
    if (largo(g) < total * 0.25) { ws.fill(null); return null }
    const u = g[g.length - 1]
    const antes = silabasDe(palabras[i].slice(0, g[0]).join(' ')) * SILABA
    const despues = silabasDe(palabras[i].slice(u + 1).join(' ')) * SILABA
    return { t: Math.max(0, ws[g[0]]!.t - antes), e: ws[u]!.e + despues }
  })
  // in order, without stepping on each other: what was heard gives way to nothing, what was guessed around it does
  let previa = -1
  for (let i = 0; i < sitio.length; i++) {
    const s = sitio[i]
    if (!s) continue
    if (previa >= 0) {
      const p = sitio[previa]!
      if (s.t < p.e) {
        const primera = suyas[i].find((o) => o)!.t
        const ultima = [...suyas[previa]].reverse().find((o) => o)!.e
        const corte = Math.max(ultima, Math.min(primera, (s.t + p.e) / 2))
        p.e = Math.max(p.t + 0.05, Math.min(p.e, corte))
        s.t = Math.max(p.e, Math.min(primera, corte))
        s.e = Math.max(s.e, s.t + 0.1)
      }
    }
    previa = i
  }

  // squeezed between two others (a refrain written more times than it is sung here): there was no room to sing it
  lineas.forEach((l, i) => {
    const s = sitio[i]
    if (s && s.e - s.t < silabasDe(l.text) * 0.07) { sitio[i] = null; suyas[i].fill(null) }
  })

  // ---- the lines nobody heard, in the voice between those around them ----
  const fs = frases(f0, hop)
  const fin = f0.length * hop
  for (let i = 0; i < sitio.length;) {
    if (sitio[i]) { i++; continue }
    let j = i
    while (j < sitio.length && !sitio[j]) j++
    const x = i > 0 ? sitio[i - 1]?.e ?? 0 : 0
    const y = j < sitio.length ? sitio[j]!.t : fin
    const libres = fs.map(([p, q]) => [Math.max(p, x + 0.05), Math.min(q, y - 0.05)] as [number, number]).filter(([p, q]) => q - p >= 0.4)
    const pesos = lineas.slice(i, j).map((l) => Math.max(1, silabasDe(l.text)))
    const r = repartirEnFrases(pesos, libres)
    if (r) r.forEach(([p, q], k) => { sitio[i + k] = { t: p, e: Math.min(q, p + Math.max(2, pesos[k] * 0.6)) } })
    i = j
  }

  const r2 = (n: number) => Math.round(n * 100) / 100
  const out: Linea[] = []
  lineas.forEach((l, i) => {
    const s = sitio[i]
    if (!s) return
    const ps = palabrasDe(palabras[i], suyas[i], s.t, s.e).map((p) => ({ t: r2(p.t), e: r2(p.e), w: p.w }))
    out.push({ t: r2(s.t), e: r2(s.e), text: l.text.trim(), palabras: ps })
  })

  // ---- sung here and not in the lyrics given (another edition's verse): as it was heard ----
  const usadas = new Set(pares.filter((j) => j >= 0))
  const finDe = (l: Linea) => l.e ?? l.palabras?.[l.palabras.length - 1]?.e ?? l.t
  const nueva = lo.map((l) => (l.palabras || []).length >= 3 && !l.palabras!.some((p) => usadas.has(heard.indexOf(p)))
    && !out.some((o) => Math.min(o.e!, finDe(l)) - Math.max(o.t, l.t) > 0.25 * (finDe(l) - l.t)))
  // a loose one is more often a laugh or something said, badly heard: only two or more in a row
  lo.forEach((l, i) => { if (nueva[i] && (nueva[i - 1] || nueva[i + 1])) out.push({ ...l, e: finDe(l) }) })
  return { lineas: out.sort((p, q) => p.t - q.t), origen: 'publicada', acierto }
}
