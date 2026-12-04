/**
 * «Tu banda sonora»: what a year of the listening diary (diary.ts) tells, worked out (`yearSummary`), and the cards
 * the story shows of it, in order (`yearSlides`). Only what was so: a card whose numbers would all be 0 (headphones
 * never used, the sleep timer never set…) is left out, and so is each 0 inside a card. Pure: the tests run it.
 */
import type { DiaryEvent, DiarySong, DiaryYear, Listen } from './diary.ts'

export interface SongStat { song: DiarySong; ms: number; plays: number }
export interface ArtistStat { name: string; ms: number; plays: number; songs: number; cover: string | null; artistId: number | null; top: DiarySong }
export interface AlbumStat { name: string; artist: string; cover: string | null; ms: number; plays: number; top: DiarySong }
export interface Named { name: string; ms: number }
export interface Counted { text: string; n: number }

export interface YearSummary {
  year: number
  /** time listened (ms) */
  ms: number
  /** plays that count (half the song, or 30 s) */
  plays: number
  songs: number
  artists: number
  albums: number
  /** days with music */
  days: number
  /** ms of each day with music (YYYY-MM-DD, local) */
  dayMs: Record<string, number>
  topSongs: SongStat[]
  topArtists: ArtistStat[]
  topAlbums: AlbumStat[]
  /** ms by month (0: January), by hour of the day, by weekday (0: Monday) */
  months: number[]
  hours: number[]
  weekdays: number[]
  /** day: YYYY-MM-DD (local) */
  topDay: { day: string; ms: number; plays: number; song: SongStat | null } | null
  streak: { days: number; from: string; to: string } | null
  /** the longest session (songs one after another, with less than 5 minutes between them) */
  marathon: { ms: number; at: number; songs: number } | null
  first: { song: DiarySong; at: number } | null
  /** one song played most times in one day (3 or more) */
  obsession: { song: DiarySong; day: string; plays: number } | null
  /** first heard this year (only when the diary knew the year before) */
  discoveries: { songs: number; artists: number; best: SongStat | null } | null
  full: number
  skipped: number
  shuffleMs: number
  radioMs: number
  speedMs: number
  offlineMs: number
  darkMs: number
  /** between midnight and 6 */
  nightMs: number
  morningMs: number
  outputs: { speakerMs: number; wiredMs: number; bt: Named[] }
  devices: Named[]
  /** the lists played from */
  lists: Named[]
  sleepTimers: number
  /** the timer stopped the music */
  slept: number
  /** songs heard with the timer on */
  sleptPlays: number
  searches: number
  topSearches: Counted[]
  lyrics: number
  likes: number
  listsMade: number
  listAdds: number
  saves: number
  follows: number
  downloads: number
  copies: number
  handoffs: number
  /** share of the time (0–1), most first: from the tags, or Deezer's (`withGenres`) */
  genres: { name: string; share: number }[]
}

const MIN_GAP = 5 * 60_000

/** How long a play sounded: measured, or (the history before the diary) its length. */
export const playMs = (p: Listen) => (p.ms ?? (p.dur || 0) * 1000)
/** A play that counts as listened: half the song, or 30 s. */
export const counts = (p: Listen) => p.ms === null || p.ms >= Math.min(30_000, (p.dur || 60) * 500)

/** The first artist of a song («Porta, Rozalén», «X feat. Y» → the first one). */
export const mainArtist = (artist: string) => (artist || '').split(/\s*(?:,|;|&|•|·|\bfeat\.?|\bft\.?)\s*|\s+\/\s+/i)[0]?.trim() || artist || ''
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

export const dayOf = (at: number) => {
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const nextDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  return dayOf(new Date(y, m - 1, d + 1, 12).getTime())
}

function rank<T extends { ms: number; plays: number }>(m: Map<string, T>, byPlays: boolean, n: number): T[] {
  return [...m.values()].filter((x) => x.ms > 0 || x.plays > 0)
    .sort((a, b) => byPlays ? b.plays - a.plays || b.ms - a.ms : b.ms - a.ms || b.plays - a.plays).slice(0, n)
}

/**
 * What a year tells. `knownBefore`: the diary has the year before (else every song would look discovered this year,
 * the diary's first one).
 */
export function yearSummary(y: DiaryYear, { knownBefore = false } = {}): YearSummary {
  const plays = [...y.plays].sort((a, b) => a.at - b.at)
  const songOf = (key: string): DiarySong => y.songs.get(key) || { key, title: '', artist: '', album: '', cover: null, duration: 0, src: 'cloud', first: 0, last: 0 }
  const songs = new Map<string, SongStat>()
  const artists = new Map<string, ArtistStat & { keys: Set<string> }>()
  const albums = new Map<string, AlbumStat>()
  const days = new Map<string, { ms: number; plays: number; songs: Map<string, SongStat> }>()
  const months = Array(12).fill(0)
  const hours = Array(24).fill(0)
  const weekdays = Array(7).fill(0)
  const devices = new Map<string, Named>()
  const lists = new Map<string, Named>()
  const bt = new Map<string, Named>()
  const outputs = { speakerMs: 0, wiredMs: 0, bt: [] as Named[] }
  let ms = 0, counted = 0, full = 0, skipped = 0, shuffleMs = 0, radioMs = 0, speedMs = 0, offlineMs = 0, darkMs = 0, nightMs = 0, morningMs = 0
  let first: YearSummary['first'] = null
  let marathon: YearSummary['marathon'] = null
  let session = { ms: 0, at: 0, songs: 0, ends: 0 }
  const add = (m: Map<string, Named>, name: string, t: number) => { const x = m.get(name) || { name, ms: 0 }; x.ms += t; m.set(name, x) }

  for (const p of plays) {
    const t = playMs(p)
    const c = counts(p)
    const s = songOf(p.key)
    const date = new Date(p.at)
    ms += t
    if (c) counted++
    if (c && !first) first = { song: s, at: p.at }
    // the song, its artist, its album
    const st = songs.get(p.key) || { song: s, ms: 0, plays: 0 }
    st.ms += t; if (c) st.plays++
    songs.set(p.key, st)
    const artist = mainArtist(s.artist)
    if (artist) {
      const k = plain(artist)
      const a = artists.get(k) || { name: artist, ms: 0, plays: 0, songs: 0, cover: null, artistId: null, top: s, keys: new Set<string>() }
      a.ms += t; if (c) a.plays++
      a.keys.add(p.key)
      if (!a.artistId && s.artistId) a.artistId = s.artistId
      artists.set(k, a)
    }
    if (s.album) {
      const k = `${plain(s.album)}|${plain(s.artistName || artist)}`
      const al = albums.get(k) || { name: s.album, artist: s.artistName || artist, cover: s.cover, ms: 0, plays: 0, top: s }
      al.ms += t; if (c) al.plays++
      if (!al.cover && s.cover) al.cover = s.cover
      albums.set(k, al)
    }
    // when
    const day = dayOf(p.at)
    const d = days.get(day) || { ms: 0, plays: 0, songs: new Map() }
    d.ms += t; if (c) d.plays++
    const ds = d.songs.get(p.key) || { song: s, ms: 0, plays: 0 }
    ds.ms += t; if (c) ds.plays++
    d.songs.set(p.key, ds)
    days.set(day, d)
    months[date.getMonth()] += t
    hours[date.getHours()] += t
    weekdays[(date.getDay() + 6) % 7] += t
    if (date.getHours() < 6) nightMs += t
    else if (date.getHours() < 10) morningMs += t
    // how (only what the diary measured)
    if (p.ms !== null) {
      if (p.end === 'end') full++
      else if (p.end === 'skip') skipped++
      if (p.shuffle) shuffleMs += t
      if (p.radio) radioMs += t
      if (p.rate && p.rate !== 1) speedMs += t
      if (p.offline) offlineMs += t
      if (p.dark) darkMs += t
      if (p.out === 'speaker') outputs.speakerMs += t
      else if (p.out === 'wired') outputs.wiredMs += t
      else if (p.out?.startsWith('bt:')) add(bt, p.out.slice(3) || 'Bluetooth', t)
      if (p.dev) add(devices, p.dev, t)
      if (p.listName) add(lists, p.listName, t)
      // sessions: one after another
      if (session.songs && p.at <= session.ends + MIN_GAP) { session.ms += t; session.songs++ }
      else session = { ms: t, at: p.at, songs: 1, ends: 0 }
      session.ends = Math.max(session.ends, p.at + t)
      if (!marathon || session.ms > marathon.ms) marathon = { ms: session.ms, at: session.at, songs: session.songs }
    }
  }
  outputs.bt = [...bt.values()].sort((a, b) => b.ms - a.ms)

  const topSongs = rank(songs, true, 10).filter((x) => x.plays > 0)
  const topArtists = rank(artists, false, 10).map(({ keys, ...a }) => {
    const own = [...keys].map((k) => songs.get(k)!).sort((x, z) => z.plays - x.plays || z.ms - x.ms)
    return { ...a, songs: keys.size, top: own[0].song, cover: own.find((x) => x.song.cover)?.song.cover || null }
  })
  const topAlbums = rank(albums, false, 5)

  // the days
  const dayList = [...days.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))
  let topDay: YearSummary['topDay'] = null
  let obsession: YearSummary['obsession'] = null
  let streak: YearSummary['streak'] = null
  let run: { days: number; from: string; to: string } | null = null
  for (const [day, d] of dayList) {
    if (!topDay || d.ms > topDay.ms) {
      const best = [...d.songs.values()].sort((a, b) => b.plays - a.plays || b.ms - a.ms)[0] || null
      topDay = { day, ms: d.ms, plays: d.plays, song: best }
    }
    for (const st of d.songs.values()) if (st.plays >= 3 && (!obsession || st.plays > obsession.plays)) obsession = { song: st.song, day, plays: st.plays }
    run = run && nextDay(run.to) === day ? { ...run, days: run.days + 1, to: day } : { days: 1, from: day, to: day }
    if (!streak || run.days > streak.days) streak = { ...run }
  }

  // what was new this year
  let discoveries: YearSummary['discoveries'] = null
  if (knownBefore) {
    const from = new Date(y.year, 0, 1).getTime()
    const fresh = [...songs.values()].filter((x) => x.song.first >= from)
    const known = new Set<string>()
    for (const s of y.songs.values()) if (s.first > 0 && s.first < from && s.artist) known.add(plain(mainArtist(s.artist)))
    const freshArtists = new Set(fresh.map((x) => plain(mainArtist(x.song.artist))).filter((a) => a && !known.has(a)))
    discoveries = { songs: fresh.length, artists: freshArtists.size, best: fresh.sort((a, b) => b.plays - a.plays || b.ms - a.ms)[0] || null }
  }

  // what else was done
  const ev = (k: DiaryEvent['kind']) => y.events.filter((e) => e.kind === k)
  const searches = new Map<string, Counted>()
  for (const e of ev('search')) {
    if (!e.text?.trim()) continue
    const k = plain(e.text)
    const x = searches.get(k) || { text: e.text.trim(), n: 0 }
    x.n++
    searches.set(k, x)
  }
  const sleptPlays = plays.filter((p) => p.sleep).length

  // the genres the tags give (Deezer's: withGenres)
  const genreMs = new Map<string, number>()
  for (const st of songs.values()) if (st.song.genre) for (const g of splitGenres(st.song.genre)) genreMs.set(g, (genreMs.get(g) || 0) + st.ms)

  return {
    year: y.year, ms, plays: counted, songs: [...songs.values()].filter((x) => x.plays).length, artists: artists.size, albums: albums.size,
    days: days.size, dayMs: Object.fromEntries(dayList.map(([k, d]) => [k, d.ms])), topSongs, topArtists, topAlbums, months, hours, weekdays, topDay, streak, marathon, first, obsession, discoveries,
    full, skipped, shuffleMs, radioMs, speedMs, offlineMs, darkMs, nightMs, morningMs, outputs,
    devices: [...devices.values()].sort((a, b) => b.ms - a.ms), lists: [...lists.values()].sort((a, b) => b.ms - a.ms),
    sleepTimers: ev('sleep').length, slept: ev('slept').length, sleptPlays,
    searches: ev('search').length, topSearches: [...searches.values()].sort((a, b) => b.n - a.n).slice(0, 5),
    lyrics: ev('lyrics').length, likes: ev('like').length, listsMade: ev('list').length, listAdds: ev('list-add').length,
    saves: ev('save').length, follows: ev('follow').length, downloads: ev('download').length, copies: ev('copy').length,
    handoffs: ev('handoff-out').length + ev('handoff-in').length,
    genres: shares(genreMs)
  }
}

/** «Rock; Pop», «Hip-Hop/Rap» → each. */
export const splitGenres = (g: string) => g.split(/\s*[;,|]\s*/).map((x) => x.trim()).filter((x) => x && !/^\d+$/.test(x))

function shares(m: Map<string, number>): { name: string; share: number }[] {
  const total = [...m.values()].reduce((a, b) => a + b, 0)
  if (!total) return []
  return [...m.entries()].map(([name, ms]) => ({ name, share: ms / total })).sort((a, b) => b.share - a.share).slice(0, 8)
}

/** The genres, from Deezer's for the songs heard most (`genresOf`: a song's, [] when not known), weighed by time;
 *  with those of the tags where Deezer had none. */
export async function withGenres(s: YearSummary, genresOf: (song: DiarySong) => Promise<string[]>, songs = 30): Promise<YearSummary> {
  const m = new Map<string, number>()
  const top = [...s.topSongs]
  // the artists' top songs too: what was listened to most, by time
  for (const a of s.topArtists) if (!top.some((x) => x.song.key === a.top.key)) top.push({ song: a.top, ms: a.ms, plays: a.plays })
  await Promise.all(top.slice(0, songs).map(async (st) => {
    let gs: string[] = []
    try { gs = await genresOf(st.song) } catch (_) {}
    if (!gs.length && st.song.genre) gs = splitGenres(st.song.genre)
    for (const g of gs) m.set(g, (m.get(g) || 0) + st.ms / gs.length)
  }))
  const genres = shares(m)
  return genres.length ? { ...s, genres } : s
}

// ---- the story's cards ----
export type SlideId = 'intro' | 'minutes' | 'days' | 'months' | 'topDay' | 'clock' | 'topArtist' | 'artists' | 'topSong' | 'songs'
  | 'album' | 'genres' | 'discoveries' | 'first' | 'obsession' | 'marathon' | 'habits' | 'where' | 'sleep' | 'curious'
  | 'collection' | 'devices' | 'personality' | 'final'

/** The cards with something to tell, in the order they are told. */
export function yearSlides(s: YearSummary): SlideId[] {
  if (!s.ms) return []
  const out: SlideId[] = ['intro', 'minutes']
  if (s.days > 1) out.push('days')
  if (s.months.filter(Boolean).length >= 2) out.push('months')
  if (s.topDay && s.days >= 2) out.push('topDay')
  if (s.plays >= 5) out.push('clock')
  if (s.topArtists.length) out.push('topArtist')
  if (s.topArtists.length >= 3) out.push('artists')
  if (s.topSongs.length) out.push('topSong')
  if (s.topSongs.length >= 3) out.push('songs')
  if (s.topAlbums[0]?.plays >= 3) out.push('album')
  if (s.genres.length >= 2) out.push('genres')
  if (s.discoveries?.songs) out.push('discoveries')
  if (s.obsession) out.push('obsession')
  if (s.first) out.push('first')
  if (s.marathon && s.marathon.ms >= 30 * 60_000) out.push('marathon')
  if (habits(s).length >= 2) out.push('habits')
  if (places(s).length) out.push('where')
  if (s.sleepTimers || s.slept || s.sleptPlays) out.push('sleep')
  if (s.searches || s.lyrics) out.push('curious')
  if (collection(s).length) out.push('collection')
  if (s.devices.length >= 2 || s.handoffs) out.push('devices')
  if (s.plays >= 10) out.push('personality')
  out.push('final')
  return out
}

/** How one listened: each what was so (none at 0). `value`: a number to count up to, `unit` after it. */
export interface Tile { key: string; value: number; unit: string; label: string; icon: string }
const hoursOf = (ms: number) => ms / 3_600_000
const tileTime = (key: string, ms: number, label: string, icon: string): Tile =>
  hoursOf(ms) >= 1 ? { key, value: Math.round(hoursOf(ms)), unit: Math.round(hoursOf(ms)) === 1 ? 'hora' : 'horas', label, icon }
    : { key, value: Math.max(1, Math.round(ms / 60_000)), unit: Math.round(ms / 60_000) === 1 ? 'minuto' : 'minutos', label, icon }

export function habits(s: YearSummary): Tile[] {
  const out: Tile[] = []
  const ended = s.full + s.skipped
  if (s.full && ended >= 5) out.push({ key: 'full', value: Math.round((s.full / ended) * 100), unit: '%', label: 'de las canciones, escuchadas hasta el final', icon: 'check' })
  if (s.skipped) out.push({ key: 'skipped', value: s.skipped, unit: s.skipped === 1 ? 'salto' : 'saltos', label: 'a la siguiente', icon: 'next' })
  if (s.shuffleMs && s.ms) out.push({ key: 'shuffle', value: Math.max(1, Math.round((s.shuffleMs / s.ms) * 100)), unit: '%', label: 'del tiempo, en aleatorio', icon: 'shuffle' })
  if (s.radioMs >= 60_000) out.push(tileTime('radio', s.radioMs, 'de radio, cuando se acababa la cola', 'music'))
  if (s.speedMs >= 60_000) out.push(tileTime('speed', s.speedMs, 'a otra velocidad', 'time'))
  return out
}
export function places(s: YearSummary): Tile[] {
  const out: Tile[] = []
  if (s.outputs.wiredMs >= 60_000) out.push(tileTime('wired', s.outputs.wiredMs, 'con auriculares de cable', 'headphones'))
  for (const b of s.outputs.bt.slice(0, 3)) if (b.ms >= 60_000) out.push(tileTime(`bt:${b.name}`, b.ms, `en «${b.name}»`, 'bluetooth'))
  if (s.outputs.speakerMs >= 60_000) out.push(tileTime('speaker', s.outputs.speakerMs, 'por el altavoz del móvil', 'volume'))
  if (s.darkMs >= 60_000) out.push(tileTime('dark', s.darkMs, 'con la pantalla apagada: música en el bolsillo', 'phone'))
  if (s.offlineMs >= 60_000) out.push(tileTime('offline', s.offlineMs, 'sin conexión', 'cloud'))
  return out
}
export function collection(s: YearSummary): Tile[] {
  const t = (key: string, n: number, one: string, many: string, label: string, icon: string): Tile[] =>
    n ? [{ key, value: n, unit: n === 1 ? one : many, label, icon }] : []
  return [
    ...t('likes', s.likes, 'canción', 'canciones', 'a «Me gusta»', 'heart'),
    ...t('lists', s.listsMade, 'lista', 'listas', 'creadas', 'playlist'),
    ...t('adds', s.listAdds, 'vez', 'veces', 'añadiste algo a una lista', 'add-list'),
    ...t('saves', s.saves, 'cosa', 'cosas', 'guardadas: artistas, discos, listas', 'saved'),
    ...t('follows', s.follows, 'artista', 'artistas', 'seguidos', 'follow'),
    ...t('downloads', s.downloads, 'descarga', 'descargas', 'pedidas', 'download'),
    ...t('copies', s.copies, 'vez', 'veces', 'guardaste música para escucharla sin conexión', 'save')
  ]
}

/** What kind of listener the year says one is: the trait that stands out most. */
export interface Personality { key: string; title: string; text: string; icon: string }
export function personality(s: YearSummary): Personality {
  const share = (x: number) => (s.ms ? x / s.ms : 0)
  const elapsed = Math.max(1, Math.min(365, Math.round((Math.min(Date.now(), new Date(s.year + 1, 0, 1).getTime()) - new Date(s.year, 0, 1).getTime()) / 86_400_000)))
  const ended = s.full + s.skipped
  const traits: [number, Personality][] = [
    [share(s.nightMs) * 3, { key: 'night', title: 'Alma nocturna', text: 'Cuando todos duermen, tú le das al play. La madrugada suena mejor contigo.', icon: 'moon' }],
    [share(s.morningMs) * 2.2, { key: 'morning', title: 'Mañanas con banda sonora', text: 'Tus mañanas empiezan con banda sonora. El café, después.', icon: 'sun' }],
    [(s.topArtists[0] ? share(s.topArtists[0].ms) : 0) * 2.2, { key: 'loyal', title: 'Fan de primera fila', text: `Lo tuyo con ${s.topArtists[0]?.name || 'tu artista'} es amor verdadero. Pocos lo escuchan tanto.`, icon: 'heart' }],
    [s.plays ? Math.min(1, (s.artists / s.plays) * 4) * 0.8 : 0, { key: 'explorer', title: 'Espíritu explorador', text: `${s.artists} artistas distintos. Siempre con algo nuevo en los cascos.`, icon: 'compass' }],
    [s.marathon ? Math.min(1, s.marathon.ms / (5 * 3_600_000)) * 0.75 : 0, { key: 'marathon', title: 'Sesiones de maratón', text: 'Sesiones larguísimas sin soltar la música. Aguante de campeón.', icon: 'time' }],
    [ended >= 20 ? (s.skipped / ended) * 1.1 : 0, { key: 'skipper', title: 'A la caza del tema perfecto', text: 'Saltas sin piedad hasta dar con la canción exacta para el momento.', icon: 'next' }],
    [(s.days / elapsed) * 0.85, { key: 'daily', title: 'Constante como el ritmo', text: `${s.days} días con música. Para ti no hay un día sin canción.`, icon: 'calendar' }],
    [s.obsession ? Math.min(1, s.obsession.plays / 12) * 0.8 : 0, { key: 'loop', title: 'Modo repetición', text: 'Cuando una canción te atrapa, no la sueltas hasta exprimirla.', icon: 'repeat' }]
  ]
  return traits.sort((a, b) => b[0] - a[0])[0][1]
}
