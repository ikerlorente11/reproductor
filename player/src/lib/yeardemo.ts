/**
 * A year made up, to see «Tu banda sonora» with everything in it (the story's example, and its tests): a whole year
 * of plays as a person listens (commuting, the afternoon, nights with the sleep timer; more in summer, a week away in
 * August), with its outputs, searches, likes, lists… Its songs are those given (the user's own: they play), and made-up
 * ones when there are few. The same year always gives the same one.
 */
import { diarySong, sourceOf, type DiaryEvent, type DiarySong, type DiaryYear, type Listen } from './diary.ts'
import type { Song } from './library.ts'

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const FAKE_ARTISTS: [string, string][] = [
  ['Marea Alta', 'Pop'], ['Los Ecos del Sur', 'Rock'], ['Luna Roja', 'Indie'], ['Kira Vega', 'Pop'], ['Distrito 9', 'Rap/Hip Hop'],
  ['Arena y Sal', 'Flamenco'], ['Neón Azul', 'Electro'], ['La Pequeña Orquesta', 'Jazz'], ['Bruma', 'Alternativo'], ['Sombra MC', 'Rap/Hip Hop'],
  ['Los Faroles', 'Rock'], ['Valeria Sol', 'Latino'], ['Tormenta', 'Metal'], ['Café Noir', 'Jazz'], ['Rumbo Norte', 'Folk']
]
const WORDS = ['Noches', 'Fuego', 'Camino', 'Verano', 'Ciudad', 'Mar', 'Luz', 'Silencio', 'Ritmo', 'Horizonte', 'Tormenta', 'Abril',
  'Calles', 'Volver', 'Latido', 'Estrellas', 'Viento', 'Cometa', 'Lejos', 'Domingo']

function fakeSongs(n: number, r: () => number): Song[] {
  const out: Song[] = []
  for (let i = 0; i < n; i++) {
    const [artist, genre] = FAKE_ARTISTS[i % FAKE_ARTISTS.length]
    const title = `${WORDS[Math.floor(r() * WORDS.length)]} ${['de', 'sin', 'en', 'contra'][Math.floor(r() * 4)]} ${WORDS[Math.floor(r() * WORDS.length)].toLowerCase()}`
    out.push({ key: `demo:${i}`, path: '', title, artist, album: `${WORDS[(i * 7) % WORDS.length]} (${artist})`, cover: null,
               duration: 150 + Math.floor(r() * 140), genre })
  }
  return out
}

/** `pool`: the songs it is made of (they play); `until`: the year is made up to then (a year going on: up to now). */
export function demoYear(year: number, pool: Song[], until = Date.now()): DiaryYear {
  const r = rng(year * 7919)
  const pick = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)]
  const seen = new Set<string>()
  let songs = pool.filter((s) => s.title && s.duration > 30 && !seen.has(s.key) && !!seen.add(s.key)).slice(0, 600)
  if (songs.length < 60) songs = songs.concat(fakeSongs(60 - songs.length, r))
  // the artists, each weighing less than the one before (a few are heard most); within each, its songs the same
  const byArtist = new Map<string, Song[]>()
  for (const s of songs) { const a = s.artist.split(/,|&|feat\./i)[0].trim(); byArtist.set(a, [...(byArtist.get(a) || []), s]) }
  const artists = [...byArtist.entries()].sort(() => r() - 0.5)
  const weights: { song: Song; w: number }[] = []
  artists.forEach(([, list], ai) => list.forEach((song, si) => weights.push({ song, w: Math.pow(ai + 1, -0.75) * Math.pow(si + 1, -0.45) / Math.sqrt(list.length) })))
  const total = weights.reduce((a, b) => a + b.w, 0)
  const weighted = () => { let x = r() * total; for (const w of weights) { x -= w.w; if (x <= 0) return w.song } return weights[0].song }
  const listNames = ['Para correr', 'En el coche', 'Para concentrarse', 'Fiesta', 'Domingo tranquilo']

  const plays: Listen[] = []
  const events: DiaryEvent[] = []
  const firstHeard = new Map<string, number>()
  const ev = (kind: DiaryEvent['kind'], at: number, extra: Partial<DiaryEvent> = {}) => events.push({ at, kind, dev: 'phone', ...extra })
  const end = Math.min(until, new Date(year + 1, 0, 1).getTime())
  const obsessionDay = new Date(year, 4, 17).getTime()
  const obsessive = weights[3]?.song || weights[0].song

  for (let day = new Date(year, 0, 1); day.getTime() < end; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) {
    const month = day.getMonth()
    const weekend = day.getDay() === 0 || day.getDay() === 6
    // a week away in August, and a quiet day now and then
    if (month === 7 && day.getDate() >= 4 && day.getDate() <= 10) continue
    if (r() < (weekend ? 0.1 : 0.16)) continue
    const busy = 1 + (month >= 5 && month <= 7 ? 0.35 : 0) + (month === 11 ? 0.2 : 0)
    const sessions: { hour: number; minutes: number; kind: 'commute' | 'day' | 'night' }[] = []
    if (!weekend) sessions.push({ hour: 7.6 + r() * 1.2, minutes: 20 + r() * 20, kind: 'commute' })
    if (r() < 0.75) sessions.push({ hour: (weekend ? 11 : 16) + r() * 4, minutes: (20 + r() * 60) * busy, kind: 'day' })
    if (!weekend && r() < 0.55) sessions.push({ hour: 18 + r() * 1.5, minutes: 20 + r() * 15, kind: 'commute' })
    if (r() < (weekend ? 0.5 : 0.3)) sessions.push({ hour: 22.5 + r() * 3, minutes: 15 + r() * 35, kind: 'night' })
    for (const s of sessions) {
      let at = day.getTime() + s.hour * 3_600_000
      const stop = at + s.minutes * 60_000
      const shuffle = r() < 0.4
      const list = r() < 0.35 ? pick(listNames) : undefined
      const out = s.kind === 'commute' ? (r() < 0.6 ? 'bt:Coche' : 'wired') : s.kind === 'night' ? 'speaker' : r() < 0.3 ? 'bt:JBL Flip 5' : 'speaker'
      const dev = s.kind === 'day' && !weekend && r() < 0.3 ? 'desktop' : 'phone'
      const offline = s.kind === 'commute' && r() < 0.3
      const sleep = s.kind === 'night' && r() < 0.5
      if (sleep) ev('sleep', at - 30_000, { text: String(pick([15, 30, 45, 60])) })
      let n = 0
      while (at < stop && at < end) {
        const song = obsessionDay <= at && at < obsessionDay + 86_400_000 && n < 9 && s.kind === 'day' ? obsessive : weighted()
        const dur = song.duration
        const skip = r() < 0.22
        const ms = skip ? (4 + r() * 50) * 1000 : dur * 1000
        const radio = n > 6 && r() < 0.15
        const l: Listen = { id: `${Math.round(at)}|${song.key}`, at: Math.round(at), key: song.key, ms: Math.round(ms), dur, from: 0,
                            pos: Math.round(ms / 100) / 10, end: skip ? 'skip' : 'end', src: sourceOf(song), dev, out }
        if (shuffle) l.shuffle = true
        if (radio) l.radio = true
        if (offline) l.offline = true
        if (sleep) l.sleep = true
        if (dev === 'phone' && (s.kind !== 'day' || r() < 0.2)) l.dark = true
        if (list) { l.list = `list:${list}`; l.listName = list }
        if (dev === 'desktop') delete l.out
        plays.push(l)
        if (!firstHeard.has(song.key)) firstHeard.set(song.key, l.at)
        at += ms + 1500 + r() * 2000
        n++
      }
      if (sleep && r() < 0.8) ev('slept', at)
      if (r() < 0.12) ev('lyrics', at - 60_000, { key: plays[plays.length - 1]?.key })
      if (r() < 0.05) ev(r() < 0.5 ? 'handoff-out' : 'handoff-in', at, { text: 'Escritorio' })
    }
    // what else is done
    if (r() < 0.35) ev('search', day.getTime() + 13 * 3_600_000, { text: r() < 0.6 ? pick(artists.slice(0, 8))[0] : pick(artists)[0] })
    if (r() < 0.12) { const s = weighted(); ev('like', day.getTime() + 20 * 3_600_000, { key: s.key }) }
    if (r() < 0.07) ev('list-add', day.getTime() + 21 * 3_600_000, { text: pick(listNames), n: 1 + Math.floor(r() * 4) })
    if (r() < 0.03) ev('save', day.getTime() + 21 * 3_600_000, { item: `artist:${Math.floor(r() * 1000)}`, text: pick(artists)[0] })
    if (r() < 0.02) ev('follow', day.getTime() + 21 * 3_600_000, { item: `artist:${Math.floor(r() * 1000)}`, text: pick(artists)[0] })
    if (r() < 0.04) ev('download', day.getTime() + 22 * 3_600_000, { item: `release:${Math.floor(r() * 1000)}` })
    if (r() < 0.015) ev('copy', day.getTime() + 22 * 3_600_000, { n: 5 + Math.floor(r() * 20) })
    if (r() < 0.012) ev('list', day.getTime() + 22 * 3_600_000, { text: pick(listNames) })
  }

  // a third of the songs, heard for the first time this year (the rest, the year before)
  const kept = new Map<string, DiarySong>()
  const before = new Date(year - 1, 5, 1).getTime()
  for (const [key, at] of firstHeard) {
    const song = songs.find((s) => s.key === key)!
    const d = diarySong(song, at)
    if (r() < 0.66) d.first = before
    kept.set(key, d)
  }
  return { year, plays: plays.sort((a, b) => a.at - b.at), events: events.sort((a, b) => a.at - b.at), songs: kept }
}
