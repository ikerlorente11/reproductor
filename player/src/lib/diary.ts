/**
 * The listening diary: what is needed to tell, at the end of a year, how one listened to music. Kept on this device
 * (IndexedDB), every year and with no limit (the history of mine.ts keeps only the last songs):
 *
 * - each play of a song (`Listen`): when it started sounding, how long it really sounded, where it started and was left,
 *   how it ended (to its end, skipped, stopped), and how it was playing: shuffled, repeating, from the radio, from a
 *   list, with the sleep timer, without connection, on which device;
 * - each song heard (`DiarySong`), whole as it was: title, artist, album, cover, length, genre and year when its tags
 *   give them, and the ids that find the rest on Deezer (its album's genres, its date) when the year is told; with
 *   when it was first and last heard here (what was discovered each year);
 * - what else was done (`DiaryEvent`): likes, lists made, searches, lyrics read, the sleep timer, the playback handed
 *   between devices.
 *
 * With a server connected, what is recorded is sent there too (diarysync.ts: from the outbox each write fills), and the
 * year is told with every device's. Without IndexedDB (the tests) it is kept in memory (`diaryMemory`).
 */
import type { Song } from './library.ts'
import { isPhone } from './phone.ts'

/** How a play ended: to its end, skipped (another song was chosen), stopped (the app was closed), or it failed. */
export type ListenEnd = 'end' | 'skip' | 'stop' | 'error'
/** Where a song plays from: this device's music, a Subsonic or Jellyfin library, the cloud of the server, YouTube
 *  Music, or what the app downloaded without a server. */
export type SongSource = 'device' | 'remote' | 'cloud' | 'yt' | 'pocket'

export interface Listen {
  /** `at|key`: the same play told twice is kept once */
  id: string
  /** when it started sounding (ms since 1970) */
  at: number
  key: string
  /** how long it really sounded (ms; seeks and pauses aside); null: not known (from the history before the diary) */
  ms: number | null
  /** the song's length (seconds) */
  dur: number
  /** where it started and where it was left (seconds) */
  from: number
  pos: number
  end: ListenEnd
  src: SongSource
  /** the device: phone, tablet (the Android app), desktop, web-phone, web */
  dev: string
  shuffle?: boolean
  repeat?: boolean
  /** added by the radio when the queue ended */
  radio?: boolean
  /** the sleep timer was on */
  sleep?: boolean
  offline?: boolean
  /** the speed, when not 1 */
  rate?: number
  /** where it sounded, as the app tells it: `speaker`, `wired`, `bt:<the device's name>` (the car, a speaker…) */
  out?: string
  /** the screen was off when it started (listened to with the phone in the pocket) */
  dark?: boolean
  /** the list it was played from (its key and name) */
  list?: string
  listName?: string
  /** from the history kept before the diary (only its song and when) */
  imported?: boolean
}

export interface DiarySong {
  key: string
  title: string
  artist: string
  /** the album's artist (this device's songs) */
  artistName?: string
  album: string
  albumKey?: string
  cover: string | null
  duration: number
  genre?: string
  year?: number
  /** Deezer's ids, and the recording's code: what finds its album's genres and date */
  albumId?: number | null
  releaseId?: number
  artistId?: number | null
  trackId?: number | null
  isrc?: string | null
  src: SongSource
  /** what plays it again (the year's summary plays a bit of it): its path, its id on this device, what finds it on
   *  YouTube Music */
  path?: string
  device?: string
  stream?: Song['stream']
  /** first and last heard here (ms since 1970; first 0: heard before the diary, when is not known) */
  first: number
  last: number
}

/**
 * - `like`/`unlike`: a song to «Me gusta» or out of it;
 * - `list`: a list made (here, or on the server); `list-add`: something put in one (`n`: how many songs, when known);
 * - `save`/`unsave`: an artist, album or Deezer list kept in «Guardado» or taken out; `follow`/`unfollow`: an artist
 *   followed on the server (what it releases comes by itself);
 * - `download`: music asked for (a song, a release, a Deezer list: on the server, or by the app itself); `copy`: songs
 *   copied to this device to listen without connection (`n`);
 * - `search`, `lyrics`, `sleep` (the timer set), `slept` (it stopped the music), `handoff-out`/`handoff-in`.
 */
export type DiaryEventKind = 'like' | 'unlike' | 'list' | 'list-add' | 'save' | 'unsave' | 'follow' | 'unfollow' | 'download' | 'copy'
  | 'search' | 'lyrics' | 'sleep' | 'slept' | 'handoff-out' | 'handoff-in'
export interface DiaryEvent {
  id?: number
  at: number
  kind: DiaryEventKind
  /** the song it is about */
  key?: string
  /** what else it is about, as `<kind>:<id>`: `artist:27`, `album:302127` (Deezer's ids), `dzlist:…`, `playlist:…`,
   *  `release:…`, `song:<Deezer's track id>`, `list:<a list of this device>` */
  item?: string
  /** what was searched, the list's or the artist's name, the timer's minutes ('song': at the end of the song), the
   *  other device */
  text?: string
  /** how many (songs added to a list, copied) */
  n?: number
  dev: string
}

// ---- what a play is ----
export function sourceOf(s: Song): SongSource {
  if (s.stream) return 'yt'
  if (s.device) return s.device.startsWith('r:') ? 'remote' : 'device'
  if (s.path.startsWith('pocket:')) return 'pocket'
  return 'cloud'
}

/** This device, as the diary names it: the Android app (phone, tablet), the desktop app, a browser (narrow: a phone's). */
export function deviceKind(): string {
  const w = typeof window !== 'undefined' ? (window as any) : null
  if (w?.ReactNativeWebView) return isPhone.value ? 'phone' : 'tablet'
  if (w?.__TAURI_INTERNALS__ || w?.__TAURI__) return 'desktop'
  return isPhone.value ? 'web-phone' : 'web'
}

/** A song as the diary keeps it. */
export function diarySong(s: Song, at: number): DiarySong {
  const out: DiarySong = {
    key: s.key, title: s.title, artist: s.artist, album: s.album, cover: s.cover || null, duration: s.duration || 0,
    src: sourceOf(s), first: at, last: at
  }
  if (s.artistName) out.artistName = s.artistName
  if (s.albumKey) out.albumKey = s.albumKey
  if (s.genre) out.genre = s.genre
  if (s.year) out.year = s.year
  if (s.albumId) out.albumId = s.albumId
  if (s.releaseId) out.releaseId = s.releaseId
  if (s.artistId) out.artistId = s.artistId
  if (s.trackId) out.trackId = s.trackId
  if (s.stream?.isrc) out.isrc = s.stream.isrc
  if (s.path) out.path = s.path
  if (s.device) out.device = s.device
  if (s.stream) out.stream = { ...s.stream }
  return out
}

/** The song the diary kept, as the player plays it (null: it kept too little of it to play it). */
export function songOfDiary(d: DiarySong): Song | null {
  // (a song another device has, `dev:…@@<device>`, is not this one's: diarysync.ts)
  const device = d.device || (d.key.startsWith('dev:') && !d.key.includes('@@') ? d.key.slice(4) : undefined)
  const path = d.path ?? (device || d.stream ? '' : d.key)
  if (!device && !d.stream && !path) return null
  const s: Song = { key: d.key, path, title: d.title, artist: d.artist, album: d.album, cover: d.cover, duration: d.duration }
  if (device) s.device = device
  if (d.stream) s.stream = { ...d.stream }
  for (const k of ['albumId', 'releaseId', 'artistId', 'trackId', 'albumKey', 'artistName', 'genre', 'year'] as const) if (d[k]) (s as any)[k] = d[k]
  return s
}

/** The song kept, with what is known now: its data as it is now (what it does not say, as it was), first and last. */
export function mergeSong(old: DiarySong | undefined, now: DiarySong): DiarySong {
  if (!old) return now
  const merged: DiarySong = { ...old }
  for (const [k, v] of Object.entries(now)) if (v !== undefined && v !== null && v !== '' && v !== 0) (merged as any)[k] = v
  merged.first = Math.min(old.first, now.first)
  merged.last = Math.max(old.last, now.last)
  return merged
}

/** What a play told by the player is, kept (null: it never sounded, a second or less). */
export function listenOf(song: Song, l: Omit<Listen, 'id' | 'key' | 'src' | 'dev' | 'dur'> & { dur?: number }, dev = deviceKind()): Listen | null {
  if (l.ms !== null && l.ms < 1000) return null
  const out: Listen = { ...l, id: `${l.at}|${song.key}`, key: song.key, dur: l.dur || song.duration || 0, src: sourceOf(song), dev }
  // what is not so is left out (the diary grows a year at a time)
  for (const k of ['shuffle', 'repeat', 'radio', 'sleep', 'offline', 'imported', 'list', 'listName', 'out', 'dark'] as const) if (!out[k]) delete out[k]
  if (!out.rate || out.rate === 1) delete out.rate
  if (out.ms !== null) out.ms = Math.round(out.ms)
  out.from = Math.round(out.from * 10) / 10
  out.pos = Math.round(out.pos * 10) / 10
  return out
}

// ---- where it is kept ----
const DB = 'reproductor-diario'
/** What is waiting to be sent to the server: a play (its id), an event (its id) or a song (its key). */
export type OutboxEntry = { t: 'play'; id: string } | { t: 'event'; id: number } | { t: 'song'; key: string }
let db: Promise<IDBDatabase | null> | null = null
function open(): Promise<IDBDatabase | null> {
  if (db) return db
  db = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') { resolve(null); return }
      const req = indexedDB.open(DB, 3)
      req.onupgradeneeded = (ev) => {
        const d = req.result
        if (ev.oldVersion < 1) {
          d.createObjectStore('plays', { keyPath: 'id' }).createIndex('at', 'at')
          d.createObjectStore('songs', { keyPath: 'key' })
          d.createObjectStore('events', { keyPath: 'id', autoIncrement: true }).createIndex('at', 'at')
        }
        // the outbox: what goes to the server; what was kept before it, too (every device's year counts it all)
        const out = ev.oldVersion < 2 ? d.createObjectStore('outbox', { autoIncrement: true }) : req.transaction!.objectStore('outbox')
        // v3: all of it once more (the server keeps each once): a server that refused a whole batch for one entry in it
        // had it given up, and lost
        if (ev.oldVersion >= 1) {
          const tx = req.transaction!
          out.clear()
          const each = (store: string, entry: (key: IDBValidKey) => OutboxEntry) => {
            tx.objectStore(store).openKeyCursor().onsuccess = (e) => {
              const c = (e.target as IDBRequest<IDBCursor | null>).result
              if (!c) return
              out.add(entry(c.primaryKey))
              c.continue()
            }
          }
          each('plays', (id) => ({ t: 'play', id: id as string }))
          each('events', (id) => ({ t: 'event', id: id as number }))
          each('songs', (key) => ({ t: 'song', key: key as string }))
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch (_) { resolve(null) }
  })
  return db
}

/** Without IndexedDB: kept here, for this run (the tests read it). */
export const diaryMemory = { plays: [] as Listen[], songs: new Map<string, DiarySong>(), events: [] as DiaryEvent[], outbox: [] as OutboxEntry[] }

/** Told after each write (diarysync.ts sends it a moment later). */
const written = new Set<() => void>()
export function onDiaryWrite(f: () => void): () => void { written.add(f); return () => { written.delete(f) } }

/** Writes go one after another (a song's data is read and merged before the next one's). */
let writes: Promise<unknown> = Promise.resolve()
function write(plays: Listen[], songs: DiarySong[], events: DiaryEvent[]): Promise<void> {
  const done = writes.then(async () => {
    const d = await open()
    if (!d) {
      const m = diaryMemory
      for (const p of plays) if (!m.plays.some((x) => x.id === p.id)) { m.plays.push(p); m.outbox.push({ t: 'play', id: p.id }) }
      for (const s of songs) { m.songs.set(s.key, mergeSong(m.songs.get(s.key), s)); m.outbox.push({ t: 'song', key: s.key }) }
      for (const e of events) { e.id = m.events.length + 1; m.events.push(e); m.outbox.push({ t: 'event', id: e.id }) }
      return
    }
    await new Promise<void>((resolve) => {
      try {
        const tx = d.transaction(['plays', 'songs', 'events', 'outbox'], 'readwrite')
        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
        tx.onabort = () => resolve()
        const out = tx.objectStore('outbox')
        const ps = tx.objectStore('plays')
        for (const p of plays) { ps.put(p); out.add({ t: 'play', id: p.id }) }
        const ss = tx.objectStore('songs')
        for (const s of songs) {
          const req = ss.get(s.key)
          req.onsuccess = () => ss.put(mergeSong(req.result as DiarySong | undefined, s))
          out.add({ t: 'song', key: s.key })
        }
        const es = tx.objectStore('events')
        for (const e of events) {
          const req = es.add(e)
          req.onsuccess = () => out.add({ t: 'event', id: req.result as number })
        }
      } catch (_) { resolve() }
    })
  })
  writes = done.catch(() => {})
  return done.then(() => { written.forEach((f) => { try { f() } catch (_) {} }) })
}

// ---- what goes to the server ----
export interface DiaryBatch {
  /** the outbox's keys (taken out once the server has them) */
  keys: IDBValidKey[]
  plays: Listen[]
  events: DiaryEvent[]
  songs: DiarySong[]
}
/** The first `max` waiting to be sent, as they are now (a song merged: as it is now). */
export async function diaryOutbox(max = 500): Promise<DiaryBatch> {
  await writes
  const d = await open()
  const batch: DiaryBatch = { keys: [], plays: [], events: [], songs: [] }
  const take = (entries: OutboxEntry[], found: (x: OutboxEntry) => any) => {
    const songs = new Set<string>()
    for (const x of entries) {
      if (x.t === 'song') { if (songs.has(x.key)) continue; songs.add(x.key) }
      const v = found(x)
      if (!v) continue
      if (x.t === 'play') batch.plays.push(v)
      else if (x.t === 'event') batch.events.push(v)
      else batch.songs.push(v)
    }
  }
  if (!d) {
    const m = diaryMemory
    const entries = m.outbox.slice(0, max)
    batch.keys = entries.map((_, i) => i)
    take(entries, (x) => x.t === 'play' ? m.plays.find((p) => p.id === x.id) : x.t === 'event' ? m.events.find((e) => e.id === x.id) : m.songs.get(x.key))
    return batch
  }
  return new Promise((resolve) => {
    try {
      const tx = d.transaction(['outbox', 'plays', 'events', 'songs'], 'readonly')
      const box = tx.objectStore('outbox')
      const keys = box.getAllKeys(undefined, max)
      const values = box.getAll(undefined, max)
      values.onsuccess = () => {
        batch.keys = keys.result
        const entries = values.result as OutboxEntry[]
        const found = new Map<OutboxEntry, any>()
        let left = entries.length
        if (!left) { resolve(batch); return }
        // every record asked at once, in this same transaction (one that cannot be asked, e.g. without its key, is
        // left out: the batch must end, or nothing would ever be sent again)
        const done = () => { if (--left === 0) { take(entries, (e) => found.get(e)); resolve(batch) } }
        for (const x of entries) {
          try {
            const req = x.t === 'play' ? tx.objectStore('plays').get(x.id) : x.t === 'event' ? tx.objectStore('events').get(x.id) : tx.objectStore('songs').get(x.key)
            req.onsuccess = () => { found.set(x, req.result); done() }
            req.onerror = (e) => { e.preventDefault(); done() }
          } catch (_) { done() }
        }
      }
      values.onerror = () => resolve(batch)
      tx.onabort = () => resolve(batch)
    } catch (_) { resolve(batch) }
  })
}
/** How much is waiting to go to the server. */
export async function diaryPending(): Promise<number> {
  const d = await open()
  if (!d) return diaryMemory.outbox.length
  return new Promise((resolve) => {
    try {
      const req = d.transaction('outbox', 'readonly').objectStore('outbox').count()
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(0)
    } catch (_) { resolve(0) }
  })
}
/** The server has them: out of the outbox. */
export async function diarySent(keys: IDBValidKey[]): Promise<void> {
  const d = await open()
  if (!d) {
    const gone = new Set(keys as number[])
    diaryMemory.outbox = diaryMemory.outbox.filter((_, i) => !gone.has(i))
    return
  }
  await new Promise<void>((resolve) => {
    try {
      const tx = d.transaction('outbox', 'readwrite')
      const out = tx.objectStore('outbox')
      for (const k of keys) out.delete(k)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    } catch (_) { resolve() }
  })
}

/** A play of `song` (what the player saw of it); nothing if it never sounded. */
export function logListen(song: Song, l: Parameters<typeof listenOf>[1]): Promise<void> {
  const listen = listenOf(song, l)
  if (!listen) return Promise.resolve()
  return write([listen], [diarySong(song, listen.at)], [])
}

/** Something done (a like, a search…), about `song` if it is about one. */
export function logEvent(kind: DiaryEventKind, extra: { text?: string; song?: Song | null; key?: string; item?: string; n?: number; at?: number } = {}): Promise<void> {
  const at = extra.at ?? Date.now()
  const e: DiaryEvent = { at, kind, dev: deviceKind() }
  const key = extra.song?.key ?? extra.key
  if (key) e.key = key
  if (extra.item) e.item = extra.item
  if (extra.text) e.text = extra.text
  if (extra.n) e.n = extra.n
  // a song liked is kept with its data (it may never be listened to here), but not as heard
  const songs = extra.song ? [{ ...diarySong(extra.song, at), first: Infinity, last: 0 }] : []
  return write([], songs, [e])
}

// ---- the history before the diary: what it kept counts for this year (only when and which song) ----
const IMPORTED = 'reproductor.diary.imported'
/** Once: the history's plays become the diary's first ones, and the songs counted before, heard before it. */
export function importHistory(history: { song: Song; at: number }[], counted: string[]): Promise<void> {
  try { if (typeof localStorage === 'undefined' || localStorage.getItem(IMPORTED)) return Promise.resolve() } catch (_) { return Promise.resolve() }
  const plays: Listen[] = []
  const songs = new Map<string, DiarySong>()
  for (const p of history) {
    const l = listenOf(p.song, { at: p.at, ms: null, from: 0, pos: 0, end: 'end', imported: true }, '')
    if (l) plays.push(l)
    songs.set(p.song.key, mergeSong(songs.get(p.song.key), diarySong(p.song, p.at)))
  }
  // the songs counted whose plays the history no longer has: heard before, when is not known
  for (const key of counted) {
    const s = songs.get(key)
    if (s) s.first = 0
    else songs.set(key, { key, title: '', artist: '', album: '', cover: null, duration: 0, src: 'cloud', first: 0, last: 0 })
  }
  return write(plays, [...songs.values()], []).then(() => { try { localStorage.setItem(IMPORTED, String(Date.now())) } catch (_) {} })
}

// ---- reading it ----
/** The years the diary has plays in (most recent first). */
export async function diaryYears(): Promise<number[]> {
  await writes
  const d = await open()
  const years = new Set<number>()
  if (!d) { for (const p of diaryMemory.plays) years.add(new Date(p.at).getFullYear()) }
  else {
    const ends = await Promise.all((['next', 'prev'] as const).map((dir) => new Promise<number | null>((resolve) => {
      try {
        const req = d.transaction('plays', 'readonly').objectStore('plays').index('at').openCursor(null, dir)
        req.onsuccess = () => resolve(req.result ? (req.result.value as Listen).at : null)
        req.onerror = () => resolve(null)
      } catch (_) { resolve(null) }
    })))
    if (ends[0] === null || ends[1] === null) return []
    const first = new Date(ends[0]).getFullYear()
    const last = new Date(ends[1]).getFullYear()
    const count = (y: number) => new Promise<number>((resolve) => {
      try {
        const req = d.transaction('plays', 'readonly').objectStore('plays').index('at')
          .count(IDBKeyRange.bound(new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime(), false, true))
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => resolve(0)
      } catch (_) { resolve(0) }
    })
    for (let y = first; y <= last; y++) if (await count(y)) years.add(y)
  }
  return [...years].sort((a, b) => b - a)
}

export interface DiaryYear { year: number; plays: Listen[]; events: DiaryEvent[]; songs: Map<string, DiarySong> }

/** A year of the diary (this device's local time): its plays and events in order, and every song heard (any year:
 *  `first` tells what was new). */
export async function diaryYear(year: number): Promise<DiaryYear> {
  const from = new Date(year, 0, 1).getTime()
  const to = new Date(year + 1, 0, 1).getTime()
  await writes
  const d = await open()
  if (!d) {
    const inYear = <T extends { at: number }>(x: T) => x.at >= from && x.at < to
    return { year, plays: diaryMemory.plays.filter(inYear).sort((a, b) => a.at - b.at), events: diaryMemory.events.filter(inYear),
             songs: new Map(diaryMemory.songs) }
  }
  const range = IDBKeyRange.bound(from, to, false, true)
  const all = <T>(store: string, index?: string): Promise<T[]> => new Promise((resolve) => {
    try {
      const s = d.transaction(store, 'readonly').objectStore(store)
      const req = index ? s.index(index).getAll(range) : s.getAll()
      req.onsuccess = () => resolve(req.result as T[])
      req.onerror = () => resolve([])
    } catch (_) { resolve([]) }
  })
  const [plays, events, songs] = await Promise.all([all<Listen>('plays', 'at'), all<DiaryEvent>('events', 'at'), all<DiarySong>('songs')])
  return { year, plays, events, songs: new Map(songs.map((s) => [s.key, s])) }
}
