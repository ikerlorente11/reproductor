/**
 * YouTube Music, what the songs one does not have play from (an app that can: Files.stream). It leads: what is searched
 * is searched on it, and a song of Deezer's catalogue (an album, a list) is only offered to play once it is found here;
 * Deezer adds what it knows of it (its album, its artist's page, its code).
 *
 * A song is the same one only if its title, its artist and its length say so (`sameSong`): another one of the same artist
 * as long is not. What was found is kept on this device, so a song is looked for once.
 */
import { reactive } from 'vue'
import type { TrackHit } from './api.ts'
import type { Fetcher } from './deezer.ts'
import type { Song } from './library.ts'

/** A song of YouTube Music. `artist`: everyone on it, as it says («KAROL G, Judeline y rusowsky»). */
export interface YtHit { video: string; title: string; artist: string; album: string; duration: number; cover: string | null }
/** What a song is looked for by. */
export interface Wanted { artist: string; title: string; duration: number; isrc?: string | null }

const SEARCH = 'https://music.youtube.com/youtubei/v1/search?prettyPrint=false'
/** its search's filter: only songs */
const SONGS_ONLY = 'EgWKAQIIAWoKEAkQBRAKEAMQBA=='
const CACHE = 'reproductor.ytmusic'
const CACHE_MAX = 3000
const DAY = 86400000
const KEEP_FOUND = 30 * DAY
/** one not found is asked again soon: it may have come out since */
const KEEP_MISSING = DAY
/** songs looked for at once */
const AT_ONCE = 4
/** ms between two songs looked for by themselves (`check`): many in a row, and Google takes it for a robot and refuses
 *  every search from that network for a while */
const GAP = 400
/** refused like that, nothing is looked for by itself for this long */
const REST = 15 * 60000
/** videos kept of each song: if the first one does not play, the next */
const VIDEOS = 3

// ---- is it the same song ----
const base = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
const letters = (s: string) => base(s).replace(/[^\p{L}\p{N}]/gu, '')
/** What makes a recording another one, as titles say it (in Spanish or English). */
const VERSIONS: [string, RegExp][] = [
  ['live', /\b(live|en vivo|en directo|directo|unplugged)\b/], ['remix', /\b(remix|rmx|bootleg|mashup|turreo)\b/],
  ['acoustic', /\b(acoustic|acustic[oa])\b/], ['instrumental', /\b(instrumental|karaoke|backing track)\b/],
  ['fast', /\b(sped up|speed up|nightcore)\b/], ['slow', /\b(slowed|reverb)\b/], ['demo', /\bdemo\b/],
  ['cover', /\b(cover|tribute|tributo|version de|made famous)\b/]
]
/** the versions a title names (only after its name: in brackets or behind a dash, «Live Forever» is not live) */
function versions(title: string): Set<string> {
  const extra = (base(title).match(/[([][^)\]]*[)\]]|\s[-–—]\s.*$/g) || []).join(' ')
  return new Set(VERSIONS.filter(([, re]) => re.test(extra)).map(([name]) => name))
}
/** a title's name, without what goes with it: brackets, «- Remastered 2011», «feat. …» */
function core(title: string): string {
  const name = title.replace(/[([][^)\]]*[)\]]/g, ' ').replace(/\s[-–—]\s.*$/, ' ').replace(/\s(feat|ft|featuring)\.?\s.*$/i, ' ')
  return letters(name) || letters(title)
}
/** what follows a title's dash */
const tail = (title: string) => letters(title.match(/\s[-–—]\s(.*)$/)?.[1] || '')
/** the names in «A, B y C», «A & B», «A feat. B» */
const names = (artist: string) => artist.split(/\s*(?:,|;|&|\/|\+|\s(?:y|e|and|x|con|with|feat\.?|ft\.?|featuring)\s)\s*/i).map(letters).filter(Boolean)
function sameArtist(a: string, b: string): boolean {
  const [x, y] = [letters(a), letters(b)]
  if (!x || !y) return false
  if (x === y) return true
  const [m, n] = [names(a), names(b)]
  // one of them is in both, or a whole name with a «y» or a comma of its own («Tyler, The Creator») is
  return m.some((k) => n.includes(k)) || (Math.min(x.length, y.length) > 3 && (x.includes(y) || y.includes(x)))
}

/** How well a song of YouTube Music is the one wanted: 0, it is not; else the more the better. `byCode`: found by its
 *  ISRC, its artist may be written otherwise. */
export function sameSong(want: Wanted, hit: Pick<YtHit, 'title' | 'artist' | 'duration'>, byCode = false): number {
  const off = want.duration && hit.duration ? Math.abs(want.duration - hit.duration) : null
  if (off !== null && off > 8) return 0
  const [a, b] = [core(want.title), core(hit.title)]
  const whole = a === b || letters(want.title) === letters(hit.title)
  // one title inside the other («Título» / «Título, Pt. 1»): only if as long
  if (!whole && !(Math.min(a.length, b.length) >= 4 && (a.includes(b) || b.includes(a)) && off !== null && off <= 2)) return 0
  // two pieces of one work («Concierto – I. Allegro», «Concierto – II. Largo»): what follows the dash is their name
  const [t, u] = [tail(want.title), tail(hit.title)]
  if (t && u && t !== u && ![t, u].some((x) => /remaster|version|edit|mix|live|vivo|directo|mono|stereo|feat|\d{4}/.test(x))) return 0
  const artist = sameArtist(want.artist, hit.artist)
  if (!artist && !(byCode && whole && off !== null && off <= 2)) return 0
  const [v, w] = [versions(want.title), versions(hit.title)]
  const different = [...v, ...w].filter((x) => v.has(x) !== w.has(x))
  // a version only one of them names: its length tells (not an instrumental's or a cover's, as long as the song)
  if (different.some((x) => x === 'instrumental' || x === 'cover') || (different.length && (off === null || off > 2))) return 0
  return 20 + (whole ? 6 : 0) + (artist ? 4 : 0) - different.length * 3 - (off ?? 4)
}

// ---- its search ----
const text = (o: any): string => (o?.runs || []).map((r: any) => r.text || '').join('')
const seconds = (s: string) => (/^\d+(:\d+)+$/.test(s.trim()) ? s.split(':').reduce((n, p) => n * 60 + Number(p), 0) : 0)

/** The songs of an answer of its search (those it shows greyed out, which it does not play, left out). */
export function parseSongs(data: any): YtHit[] {
  const out: YtHit[] = []
  const shelves = data?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || []
  for (const shelf of shelves) {
    for (const item of shelf?.musicShelfRenderer?.contents || []) {
      const r = item?.musicResponsiveListItemRenderer
      const video = r?.playlistItemData?.videoId
      if (!video || /GREY_OUT/.test(r.musicItemRendererDisplayPolicy || '')) continue
      const col = (i: number) => text(r.flexColumns?.[i]?.musicResponsiveListItemFlexColumnRenderer?.text)
      const parts = col(1).split(' • ')
      const duration = seconds(parts[parts.length - 1] || '')
      if (duration) parts.pop()
      const cover = r.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails?.slice(-1)[0]?.url || null
      out.push({ video, title: col(0), artist: parts[0] || '', album: parts[1] || '', duration, cover: cover?.replace(/=w\d+-h\d+/, '=w300-h300') || null })
    }
  }
  return out
}

/** what was found of each song: its videos (the best first; none: it does not have it) and when */
type Kept = Record<string, { v: string[]; at: number }>
const keyFor = (w: Wanted) => `${letters(w.artist)}|${base(w.title).trim()}|${Math.round(w.duration || 0)}`

export class YtMusic {
  /** songs known to be missing from it, by `keyFor` (the pages show it as it is found out) */
  private missing = reactive(new Set<string>())
  private kept: Kept = {}
  private asking = new Map<string, Promise<string[]>>()
  private running = 0
  private waiting: (() => void)[] = []
  private saving: ReturnType<typeof setTimeout> | null = null
  private open: Fetcher
  /** until when it refuses the searches (ms since 1970) */
  private restUntil = 0
  /** the songs looked for by themselves go one after another */
  private turn: Promise<unknown> = Promise.resolve()

  constructor(open: Fetcher) {
    this.open = open
    try { this.kept = JSON.parse(localStorage.getItem(CACHE) || '{}') || {} } catch (_) {}
    for (const [k, x] of Object.entries(this.kept)) if (!x.v.length && this.fresh(x)) this.missing.add(k)
  }

  private fresh(x?: { v: string[]; at: number }): boolean { return !!x && Date.now() - x.at < (x.v.length ? KEEP_FOUND : KEEP_MISSING) }
  private keep(key: string, v: string[]) {
    this.kept[key] = { v, at: Date.now() }
    if (v.length) this.missing.delete(key)
    else this.missing.add(key)
    if (this.saving) return
    this.saving = setTimeout(() => {
      this.saving = null
      const keys = Object.keys(this.kept)
      if (keys.length > CACHE_MAX) keys.sort((a, b) => this.kept[a].at - this.kept[b].at).slice(0, keys.length - CACHE_MAX).forEach((k) => delete this.kept[k])
      try { localStorage.setItem(CACHE, JSON.stringify(this.kept)) } catch (_) {}
    }, 1000)
  }

  /** Its songs for some words, as it orders them. */
  async search(query: string): Promise<YtHit[]> {
    if (this.running >= AT_ONCE) await new Promise<void>((r) => this.waiting.push(r))
    this.running++
    try {
      const res = await this.open(SEARCH, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20251119.01.00', hl: 'es', gl: 'ES' } }, query, params: SONGS_ONLY })
      })
      if (res.status === 403 || res.status === 429) {
        this.restUntil = Date.now() + REST
        throw new Error('YouTube Music está limitando las búsquedas desde tu red')
      }
      if (!res.ok) throw new Error(`YouTube Music respondió ${res.status}`)
      const data = await res.json()
      // an answer that is not a search's (it changed, or a wall): not «nothing found»
      if (!data?.contents) throw new Error('YouTube Music no respondió a la búsqueda')
      return parseSongs(data)
    } finally {
      this.running--
      this.waiting.shift()?.()
    }
  }

  /** The videos of a song, the best first; none: YouTube Music does not have it. Fails if it could not be asked. */
  find(want: Wanted): Promise<string[]> {
    const key = keyFor(want)
    const known = this.kept[key]
    if (this.fresh(known)) return Promise.resolve(known.v)
    let asked = this.asking.get(key)
    if (!asked) {
      asked = this.look(want).then((v) => { this.keep(key, v); return v }).finally(() => this.asking.delete(key))
      this.asking.set(key, asked)
    }
    return asked
  }
  private async look(want: Wanted): Promise<string[]> {
    const best = (hits: YtHit[], byCode = false) => hits.map((h, i) => ({ h, n: sameSong(want, h, byCode), i })).filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n || a.i - b.i).slice(0, VIDEOS).map((x) => x.h.video)
    let found = best(await this.search(`${want.artist} ${want.title}`))
    if (!found.length && want.isrc) found = best(await this.search(want.isrc), true)
    if (!found.length) {
      // its bare name (without «(feat. …)», «- 2011 Remaster»), which its search finds better
      const bare = want.title.replace(/[([][^)\]]*[)\]]/g, ' ').replace(/\s[-–—]\s.*$/, '').trim()
      const first = want.artist.split(/,|&|;| feat/i)[0].trim()
      if (bare && `${first} ${bare}` !== `${want.artist} ${want.title}`) found = best(await this.search(`${first} ${bare}`))
    }
    return found
  }

  /** What is known now of a song: its videos; null, not looked for yet. */
  known(want: Wanted): string[] | null {
    const x = this.kept[keyFor(want)]
    return this.fresh(x) ? x.v : null
  }
  /** YouTube Music does not have it (reactive; false while it is not known). */
  isMissing(want: Wanted | undefined | null): boolean { return !!want && this.missing.has(keyFor(want)) }
  /** Its video failed for good (YouTube does not give any of them): as if it did not have it, for a day. */
  lost(want: Wanted) { this.keep(keyFor(want), []) }
  /** Something of its search, already known to be that song. */
  learn(want: Wanted, video: string) { this.keep(keyFor(want), [video, ...(this.known(want) || []).filter((v) => v !== video)].slice(0, VIDEOS)) }

  /** Looks for those songs (what is not known yet) unhurriedly, one after another; one that cannot be asked stays
   *  unknown. `wanted`: false once they are not needed any more (another page). */
  check(songs: Song[], wanted: () => boolean = () => true): Promise<void> {
    const one = async () => {
      for (const s of songs) {
        if (!s.stream || this.known(s.stream)) continue
        if (!wanted() || Date.now() < this.restUntil) return
        await this.find(s.stream).catch(() => null)
        await new Promise((r) => setTimeout(r, GAP))
      }
    }
    const mine = this.turn.then(one)
    this.turn = mine
    return mine
  }

  /** A search's songs: YouTube Music's, in its order, each with what Deezer knows of it (`deezer`: the catalogue's hits
   *  for the same words; `more`: asks it for one song). Those only Deezer has are not there, but the ones one has.
   *  `partial` gets the list as soon as there is one, before the last of Deezer's answers. */
  async searchTracks(query: string, deezer: Promise<TrackHit[]>, more: (q: string) => Promise<TrackHit[]>, partial?: (hits: TrackHit[]) => void): Promise<TrackHit[]> {
    const [found, catalogue] = await Promise.all([this.search(query), deezer.catch(() => [] as TrackHit[])])
    const asWanted = (t: TrackHit): Wanted => ({ artist: t.artist_name, title: t.title, duration: t.duration, isrc: t.isrc })
    const used = new Set<number>()
    const pair = (h: YtHit, from: TrackHit[]): TrackHit | null => {
      const best = from.filter((t) => !used.has(t.id)).map((t) => ({ t, n: sameSong(asWanted(t), h) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)[0]?.t
      if (!best) return null
      used.add(best.id)
      this.learn(asWanted(best), h.video)
      return best
    }
    const rows: { h: YtHit; t: TrackHit | null }[] = found.map((h) => ({ h, t: pair(h, catalogue) }))
    const mine = catalogue.filter((t) => t.have === 'done' && !used.has(t.id))
    const list = () => {
      const all = [...rows.map((r) => r.t || this.alone(r.h)), ...mine.filter((t) => !used.has(t.id))]
      return all.filter((t, i) => all.findIndex((x) => x.id === t.id) === i)
    }
    partial?.(list())
    // those Deezer did not bring for the same words, asked one by one (the first ones)
    await Promise.all(rows.filter((r) => !r.t).slice(0, 8).map(async (r) => {
      r.t = pair(r.h, await more(`${r.h.artist.split(/,| y | & /)[0]} ${r.h.title}`).catch(() => []))
    }))
    return list()
  }
  /** A song only YouTube Music has: listened to all the same, without what comes from Deezer (its id is negative). */
  private alone(h: YtHit): TrackHit {
    let n = 7
    for (const c of h.video) n = (n * 31 + c.charCodeAt(0)) % 4503599627370449
    const t = { id: -n, title: h.title, duration: h.duration, isrc: null, artist_id: null, artist_name: h.artist, album_id: null, album_title: h.album, cover: h.cover,
                link: `https://music.youtube.com/watch?v=${h.video}`, have: null, file: null } as unknown as TrackHit
    this.learn({ artist: h.artist, title: h.title, duration: h.duration }, h.video)
    return t
  }
}

/** The app's (null: it does not play from YouTube Music, the web). */
let current: YtMusic | null = null
export const ytMusic = () => current
export function setYtMusic(y: YtMusic | null) { current = y }
/** A song to listen to that YouTube Music does not have: it is not offered to play (reactive). */
export const notOnYt = (s: Pick<Song, 'stream' | 'path' | 'device'> | null | undefined): boolean => !!s?.stream && !s.path && !s.device && !!current?.isMissing(s.stream)
