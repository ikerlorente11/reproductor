/**
 * «Tu banda sonora» around the app: which years can be seen (a past one, and the year going on once December comes),
 * the banner of Inicio (December only, until it is closed), getting a year ready to tell (the diary's, or one made up:
 * `demo`) and the notice on the 1st of December (where the app can give notices).
 */
import { reactive } from 'vue'
import { deezerArtistPicture, deezerSongInfo, type Fetcher } from './deezer.ts'
import { diaryYear, diaryYears, songOfDiary, type DiarySong } from './diary.ts'
import { remoteYears, sharedYear } from './diarysync.ts'
import { mine } from './mine.ts'
import { reminders } from './system.ts'
import { demoYear } from './yeardemo.ts'
import { withGenres, yearSummary, type YearSummary } from './yearstats.ts'
import type { Song } from './library.ts'

/** December: the year going on can be told. */
export const isDecember = (now = new Date()) => now.getMonth() === 11
/** A year that can be told now: a past one, or this one in December. */
export const yearReady = (year: number, now = new Date()) => year < now.getFullYear() || (year === now.getFullYear() && isDecember(now))

const SEEN = 'reproductor.year.seen'
const HIDDEN = 'reproductor.year.hidden'
const flags = (key: string): number[] => { try { return JSON.parse(localStorage.getItem(key) || '[]') } catch (_) { return [] } }
const flag = (key: string, year: number) => { try { localStorage.setItem(key, JSON.stringify([...new Set([...flags(key), year])])) } catch (_) {} }

/** What the banner and «Tus bandas sonoras» know: the years with music (on this device or, with a server, on any of
 *  the user's), which were seen, which banner was closed. */
export const years = reactive({ list: [] as number[], loaded: false, seen: flags(SEEN), hidden: flags(HIDDEN) })
export async function loadYears() {
  const [here, there] = await Promise.all([diaryYears().catch(() => [] as number[]), remoteYears()])
  years.list = [...new Set([...here, ...there])].sort((a, b) => b - a)
  years.loaded = true
}
export function markSeen(year: number) { flag(SEEN, year); years.seen = flags(SEEN) }
export function hideBanner(year: number) { flag(HIDDEN, year); years.hidden = flags(HIDDEN) }
/** The year the banner of Inicio offers (null: none now). */
export function bannerYear(now = new Date()): number | null {
  const y = now.getFullYear()
  return isDecember(now) && years.list.includes(y) && !years.hidden.includes(y) ? y : null
}

/** Asks Deezer what is missing (genres, the artists' pictures): the app's own fetch, or the server's (the web); null:
 *  neither (left out). */
let fetcher: Fetcher | null = null
export function setYearFetcher(f: Fetcher | null) { fetcher = f }

export interface ToldYear {
  summary: YearSummary
  /** artist (as the summary names them) → a picture */
  pictures: Record<string, string>
  demo: boolean
}

/** A year ready to tell; `demo`: made up of `pool` (the user's songs: they play). `coverOf`: a song's cover as this
 *  device shows it now (its own music's: their address changes each time the app starts); undefined, as kept. */
export async function tellYear(year: number, demo: boolean, pool: Song[] = [], coverOf?: (d: DiarySong) => string | null | undefined): Promise<ToldYear> {
  let summary: YearSummary
  if (demo) summary = yearSummary(demoYear(year, pool.length ? pool : poolOfMine()), { knownBefore: true })
  else {
    if (!years.loaded) await loadYears()
    // every device's (with a server), this one's as it is now
    const diary = await sharedYear(await diaryYear(year))
    if (coverOf) for (const s of diary.songs.values()) { const c = coverOf(s); if (c !== undefined) s.cover = c }
    summary = yearSummary(diary, { knownBefore: years.list.includes(year - 1) })
  }
  const pictures: Record<string, string> = {}
  if (fetcher) {
    const f = fetcher
    const genres = (s: DiarySong) => {
      const song = songOfDiary(s) || { key: s.key, path: '', title: s.title, artist: s.artist, album: s.album, cover: s.cover, duration: s.duration }
      return deezerSongInfo(song, f).then((i) => i?.album?.genres || [])
    }
    // what Deezer does not answer in time is left out (the story starts anyway)
    const within = <T>(p: Promise<T>, ms: number, or: T) => Promise.race([p.catch(() => or), new Promise<T>((r) => setTimeout(() => r(or), ms))])
    const [withG] = await Promise.all([
      within(withGenres(summary, genres, 24), 8000, summary),
      within(Promise.all(summary.topArtists.slice(0, 5).map(async (a) => {
        const url = await deezerArtistPicture(a.name, f).catch(() => null)
        if (url) pictures[a.name] = url
      })), 6000, [])
    ])
    summary = withG
  }
  return { summary, pictures, demo }
}

/** The songs one has heard lately and likes: what a made-up year is made of. */
export function poolOfMine(): Song[] {
  return [...mine.history.map((h) => h.song), ...mine.likes.map((l) => l.song), ...mine.lists.flatMap((l) => l.songs)]
}

/** The notice of «Tu banda sonora» on the 1st of December (once a year, set again each time the app starts). */
export async function remindYear(now = new Date()) {
  const r = reminders()
  if (!r) return
  const y = now.getFullYear()
  const at = new Date(y, 11, 1, 12, 0).getTime()
  if (now.getTime() >= at) return
  try {
    if (!(await r.allowed())) return
    await r.set({ id: `year-${y}`, at, title: `Tu banda sonora ${y} ya está aquí`, text: 'Tus artistas, tus canciones y todo lo que escuchaste este año. Tócalo para verlo.',
                  view: { v: 'year', year: y } })
  } catch (_) {}
}
