/**
 * The listening diary shared among the user's devices through the server: what this device records goes there (from
 * the outbox: a moment after each write, on coming back to the app, and all it kept before, the first time), and a year
 * is told with what every device sent (`mergeYear`).
 *
 * The songs only a device has (its music, its Subsonic or Jellyfin, what it downloaded without a server: `dev:…`,
 * `pocket:…`) are named there with the device too: two phones number their songs alike. On another device they play
 * from YouTube Music, where the app can.
 */
import { reactive, ref } from 'vue'
import type { Api, RemoteDiary } from './api.ts'
import { diaryOutbox, diaryPending, diarySent, mergeSong, onDiaryWrite, type DiaryBatch, type DiaryEvent, type DiarySong, type DiaryYear, type Listen } from './diary.ts'

const MARK = '@@'
const own = (key: string) => key.startsWith('dev:') || key.startsWith('pocket:')
/** A key as the server keeps it: a song only this device has, with the device. */
export const keyUp = (key: string, device: string) => (own(key) && !key.includes(MARK) ? `${key}${MARK}${device}` : key)
/** A key as this device keeps it: its own songs, as they were; another device's, as the server keeps them. */
export const keyDown = (key: string, device: string) => (key.endsWith(`${MARK}${device}`) ? key.slice(0, -(MARK.length + device.length)) : key)
/** A play's id is `at|key`: its key, changed. */
const idWith = (id: string, key: (k: string) => string) => { const i = id.indexOf('|'); return i < 0 ? id : `${id.slice(0, i + 1)}${key(id.slice(i + 1))}` }

/** A picture only this device serves (its music's covers: the app's own address, with its key; the desktop's `media:`). */
const localPicture = (url: string | null) => !!url && !/^https?:\/\/(?!(127\.0\.0\.1|localhost)[:/])/.test(url)

/** What the server keeps of a device's batch: its keys, with the device where they are its own; each event named for
 *  good (`<device>:<its number here>`); a song never heard, `first: null` (JSON has no infinity); no picture only this
 *  device can show. */
export function toServer(b: Pick<DiaryBatch, 'plays' | 'events' | 'songs'>, device: string) {
  const up = (k: string) => keyUp(k, device)
  // what has no key (an old history's song without one) cannot be kept: left out, not the batch with it
  const keyed = <T extends { key?: unknown }>(x: T | null | undefined): x is T & { key: string } => !!x && typeof x.key === 'string' && !!x.key
  return {
    plays: b.plays.filter(keyed).filter((p) => typeof p.id === 'string').map((p) => ({ ...p, id: idWith(p.id, up), key: up(p.key) })),
    events: b.events.filter(Boolean).map(({ id, ...e }) => ({ ...e, uid: `${device}:${id}`, ...(typeof e.key === 'string' && e.key ? { key: up(e.key) } : {}) })),
    songs: b.songs.filter(keyed).map((s) => ({ ...s, key: up(s.key), first: Number.isFinite(s.first) ? s.first : null, cover: localPicture(s.cover) ? null : s.cover }))
  }
}

/** A song another device has: here it plays from YouTube Music (if the app can), not from that device's music. */
function elsewhere(s: DiarySong): DiarySong {
  if (!s.key.includes(MARK)) return s
  const { device: _d, path: _p, ...rest } = s
  return s.title && !s.stream ? { ...rest, stream: { artist: s.artist, title: s.title, duration: s.duration, isrc: s.isrc ?? null } } : rest
}

/** The year told with every device's: what the server has, joined to what this device kept (and may not have sent
 *  yet), each play and event once. */
export function mergeYear(local: DiaryYear, remote: RemoteDiary, device: string): DiaryYear {
  const down = (k: string) => keyDown(k, device)
  const plays = new Map(local.plays.map((p) => [p.id, p]))
  for (const r of remote.plays as Listen[]) {
    const p = { ...r, id: idWith(r.id, down), key: down(r.key) }
    const had = plays.get(p.id)
    if (!had || (had.imported && !p.imported)) plays.set(p.id, p)
  }
  const mine = new Set(local.events.map((e) => `${device}:${e.id}`))
  const events: DiaryEvent[] = [...local.events]
  for (const r of remote.events as (DiaryEvent & { uid: string })[]) {
    if (mine.has(r.uid)) continue
    const { uid: _u, ...e } = r
    events.push(e.key ? { ...e, key: down(e.key) } : e)
  }
  const songs = new Map(local.songs)
  for (const r of remote.songs as (Omit<DiarySong, 'first'> & { first: number | null })[]) {
    const s = elsewhere({ ...r, key: down(r.key), first: r.first ?? Infinity })
    songs.set(s.key, mergeSong(songs.get(s.key), s))
  }
  const byTime = (a: { at: number }, b: { at: number }) => a.at - b.at
  return { year: local.year, plays: [...plays.values()].sort(byTime), events: events.sort(byTime), songs }
}

// ---- sending ----
let api: Api | null = null
let device = ''
let timer: ReturnType<typeof setTimeout> | null = null
let sending: Promise<void> | null = null
const stops: (() => void)[] = []
/** sharing the diary now (a server connected) */
export const diaryShared = ref(false)
/** How the sending goes, to tell it (Ajustes): what is still to go, when it last went, and why not if it failed. */
export const diaryState = reactive({ pending: null as number | null, sent: 0, error: '' })
const BATCH = 500
/** a step that takes this long is taken for stuck: the sending ends, and is tried again later */
const STUCK = 60_000
const inTime = <T>(p: Promise<T>, what: string) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error(`${what}: no responde`)), STUCK))])

/** What is in the outbox, to the server (a batch at a time); what fails goes again later. */
export function sendDiary(): Promise<void> {
  if (!api || !device) return Promise.resolve()
  if (sending) return sending
  const server = api
  const me = device
  sending = (async () => {
    let size = BATCH
    for (;;) {
      const batch = await inTime(diaryOutbox(size), 'Leer lo pendiente')
      if (!batch.keys.length) { diaryState.error = ''; return }
      try {
        await inTime(server.putDiary(toServer(batch, me)), 'El servidor')
      } catch (err: any) {
        // too big to send at once: in smaller batches (one alone that is too big is let go)
        if (err?.status === 413 && size > 1) { size = Math.ceil(size / 4); continue }
        // what the server will never take (it would stop the rest for good) is let go; the rest waits
        if (![400, 413, 422].includes(err?.status)) throw err
      }
      await diarySent(batch.keys)
      diaryState.sent = Date.now()
      diaryState.error = ''
      if (batch.keys.length < size || api !== server) return
    }
  })().catch((err: any) => { diaryState.error = `${err?.status ? `${err.status} ` : ''}${err?.message || err}`.slice(0, 200) })
    .finally(async () => { sending = null; diaryState.pending = await diaryPending().catch(() => null) })
  return sending
}
function soon(ms = 5000) {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => { timer = null; sendDiary() }, ms)
}

/** Starts sharing the diary with the server (connected, as device `deviceId`); gives back when the first sending ends. */
export function startDiary(server: Api, deviceId: string): Promise<void> {
  stopDiary()
  api = server
  device = deviceId
  diaryShared.value = true
  stops.push(onDiaryWrite(() => soon()))
  if (typeof document !== 'undefined') {
    const onVisible = () => { if (document.visibilityState === 'visible') soon(1000) }
    document.addEventListener('visibilitychange', onVisible)
    stops.push(() => document.removeEventListener('visibilitychange', onVisible))
  }
  return sendDiary()
}
export function stopDiary() {
  if (timer) { clearTimeout(timer); timer = null }
  stops.splice(0).forEach((s) => s())
  api = null
  device = ''
  diaryShared.value = false
}

// ---- reading ----
/** The years with plays on any of the user's devices (none without a server). */
export async function remoteYears(): Promise<number[]> {
  if (!api) return []
  return api.diaryYears(new Date().getTimezoneOffset()).catch(() => [])
}
/** A year of every device (this device's local time), joined to this device's (`local`); as it was without a server. */
export async function sharedYear(local: DiaryYear): Promise<DiaryYear> {
  if (!api) return local
  const me = device
  // what does not come in time is left out (the story starts with this device's)
  const asked = api.diary(new Date(local.year, 0, 1).getTime(), new Date(local.year + 1, 0, 1).getTime()).catch(() => null)
  const remote = await Promise.race([asked, new Promise<null>((r) => setTimeout(() => r(null), 12000))])
  return remote ? mergeYear(local, remote, me) : local
}
