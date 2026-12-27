/** The page's side of the host (modules/reproductor-host, HostServer.kt): the local server the app serves this page
 * from. Everything goes over HTTP on 127.0.0.1 with the token the app put in the URL (`?t=`), kept for the session. */
import type { AudioOutput, DeviceBackend, DeviceTrack, HeardPlay, Listing, OfflineBackend, OutputEvents, OutputItem, SharedFile, SleepTimer, SystemActions, View } from 'reproductor-player'
import { queryFromView } from 'reproductor-player'

const TOKEN_KEY = 'reproductor.host.token'
const BASE_KEY = 'reproductor.host.base'
function remembered(key: string, param: string): string {
  const given = new URLSearchParams(window.location.search).get(param)
  if (given !== null) { try { sessionStorage.setItem(key, given) } catch (_) {} return given }
  try { return sessionStorage.getItem(key) || '' } catch (_) { return '' }
}
export const TOKEN: string = remembered(TOKEN_KEY, 't')
/** Where the host is: '' (this page's own origin), or another origin in development, when the page comes from Vite on
 * the PC and the host runs on the phone (`?host=http://127.0.0.1:48143`). */
export const HOST_BASE: string = remembered(BASE_KEY, 'host').replace(/\/+$/, '')

export interface HostInfo {
  version: string
  /** what the app's host knows how to do (`yt`: songs one does not have, from YouTube Music) */
  features?: string[]
  /** what the person calls this phone (or its model) */
  device: string
  /** the permission to read the music was given */
  library: boolean
  /** the app's music folder (the cloud's songs kept on the phone) */
  music: string
}

/** A URL of the host with the token, absolute (the native player gets it too). */
export function hostUrl(path: string): string {
  return new URL(`${HOST_BASE}${path}${path.includes('?') ? '&' : '?'}t=${TOKEN}`, location.href).href
}

export async function host<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(HOST_BASE + path, { ...init, headers: { 'X-Host-Token': TOKEN, 'Content-Type': 'application/json', ...((init.headers as any) || {}) } })
  if (!res.ok) {
    const detail = await res.json().then((b) => b.detail).catch(() => res.statusText)
    const err: any = new Error(typeof detail === 'string' ? detail : res.statusText)
    err.status = res.status
    throw err
  }
  const text = await res.text()
  return (text ? JSON.parse(text) : null) as T
}
const post = <T>(path: string, body: unknown = {}) => host<T>(path, { method: 'POST', body: JSON.stringify(body) })

export const info = () => host<HostInfo>('/host/info')

/** The app (React Native) listens for these: open-url goes to the browser, permission asks for the music again. */
export function tellApp(message: Record<string, unknown>): void {
  const rn = (window as any).ReactNativeWebView
  if (rn?.postMessage) rn.postMessage(JSON.stringify(message))
}

// ---- what happens on the host, as it happens ----
type Listener = (event: any) => void
const listeners = new Set<Listener>()
const reopened = new Set<() => void>()
let source: EventSource | null = null
/** `onOpen`: the stream (re)connected, so what happened meanwhile may have been missed */
export function onHostEvent(listener: Listener, onOpen?: () => void): () => void {
  listeners.add(listener)
  if (onOpen) reopened.add(onOpen)
  if (!source) openEvents()
  return () => { listeners.delete(listener); if (onOpen) reopened.delete(onOpen) }
}
function openEvents() {
  source?.close()
  const es = new EventSource(hostUrl('/host/events'))
  source = es
  es.onmessage = (e) => {
    let data: any
    try { data = JSON.parse(e.data) } catch (_) { return }
    for (const l of listeners) l(data)
  }
  es.onopen = () => { for (const f of reopened) f() }
  // the browser gives up for good on some errors (an answer that is not a stream): try again ourselves
  es.onerror = () => { if (es.readyState === EventSource.CLOSED && source === es) setTimeout(() => { if (source === es) openEvents() }, 2000) }
}
/** The stream looks alive but says nothing (it can stall while the web view is held back): a new one. */
export function reopenHostEvents(): void { if (source) openEvents() }

// ---- what the page hands out of the app (Sharing.kt, Reminders.kt): only what the app's host says it can ----
/** A file as the host takes it: base64. */
function encoded(f: SharedFile): Promise<{ data: string; name: string; mime: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({ data: String(reader.result).replace(/^data:[^,]*,/, ''), name: f.name, mime: f.blob.type || 'application/octet-stream' })
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(f.blob)
  })
}
/** Answers of the app to what the page asked it (App.tsx: `window.__reproductorPermission`). */
const asked = new Map<string, (granted: boolean) => void>()
;(window as any).__reproductorPermission = (name: string, granted: boolean) => { asked.get(name)?.(!!granted); asked.delete(name) }

/** A link that opens the app at `view` (a notice's): App.tsx hands it to the page (`window.__reproductorLink`). */
export const appLink = (view: View) => `reproductor://abrir?${new URLSearchParams(queryFromView(view)).toString()}`

export function androidSystem(features: string[]): SystemActions {
  const can = (f: string) => features.includes(f)
  return {
    ...(can('share') ? { share: async (files, text, title) => { await post('/host/share', { files: await Promise.all(files.map(encoded)), text, title }) } } as SystemActions : {}),
    ...(can('save') ? { save: async (files) => { await post('/host/save', { files: await Promise.all(files.map(encoded)) }) } } as SystemActions : {}),
    ...(can('vibrate') ? { vibrate: (p) => { post('/host/vibrate', Array.isArray(p) ? { pattern: p } : { ms: p }).catch(() => {}) } } as SystemActions : {}),
    ...(can('remind') ? {
      reminders: {
        allowed: async () => (await host<{ allowed: boolean }>('/host/remind')).allowed,
        ask: () => new Promise<boolean>((resolve) => {
          asked.set('notifications', resolve)
          tellApp({ type: 'permission', name: 'notifications' })
          // an app older than this page does not answer
          setTimeout(() => { if (asked.get('notifications') === resolve) { asked.delete('notifications'); resolve(false) } }, 60_000)
        }),
        set: async (r) => { await post('/host/remind', { id: r.id, at: r.at, title: r.title, text: r.text || '', link: r.view ? appLink(r.view) : '' }) },
        cancel: async (id) => { await host(`/host/remind?id=${encodeURIComponent(id)}`, { method: 'DELETE' }) }
      }
    } : {})
  }
}

// ---- the page's settings and secrets, kept by the app ----
export const prefs = {
  all: () => host<Record<string, string>>('/host/prefs'),
  set: (values: Record<string, string | null>) => host<Record<string, string>>('/host/prefs', { method: 'PUT', body: JSON.stringify(values) })
}
export const secrets = {
  get: (key: string) => host<{ value: string | null }>(`/host/secret?key=${encodeURIComponent(key)}`).then((r) => r?.value ?? null),
  set: async (key: string, value: string) => { await host<void>(`/host/secret?key=${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify({ value }) }) },
  delete: async (key: string) => { await host<void>(`/host/secret?key=${encodeURIComponent(key)}`, { method: 'DELETE' }) }
}

// ---- any server, reached through the host: no CORS ----
/** A header value carries only Latin-1: the JSON of the headers goes with everything else escaped (\uXXXX). */
function headerJson(headers: Record<string, string>): string {
  return JSON.stringify(headers).replace(/[\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
}

/** `fetch` as the page's code uses it (the service, soundlift, Subsonic, LRCLIB…), made by the host: the server's own
 * answer comes back (status, type, body); when it cannot be reached it rejects, like the browser's. */
export const hostFetch: typeof fetch = async (input, init: RequestInit = {}) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const given: Record<string, string> = {}
  new Headers(init.headers || (input instanceof Request ? input.headers : undefined)).forEach((v, k) => { given[k] = v })
  const headers: Record<string, string> = { 'X-Host-Token': TOKEN, 'X-Fetch-Headers': headerJson(given) }
  if (init.body !== undefined && init.body !== null) headers['Content-Type'] = given['content-type'] || 'text/plain;charset=UTF-8'
  const res = await fetch(`${HOST_BASE}/host/fetch?url=${encodeURIComponent(new URL(url, location.href).href)}`, {
    method: (init.method || 'GET').toUpperCase(), headers, body: init.body, signal: init.signal
  })
  const final = res.headers.get('X-Fetch-Url')
  if (!final) {     // the host's own answer, not the server's: the address was refused or not reached
    const detail = await res.json().then((b) => b.detail).catch(() => null)
    throw new TypeError(typeof detail === 'string' ? detail : `No se pudo pedir ${url} (${res.status})`)
  }
  try { Object.defineProperty(res, 'url', { value: final }) } catch (_) {}
  return res
}

// ---- this phone's music (Android's media index, read by the host) ----
export function androidDevice(): DeviceBackend {
  return {
    get: () => host<{ roots: string[]; tracks: DeviceTrack[]; scanning: boolean }>('/host/library'),
    scan: () => post<void>('/host/library/scan'),
    // there is no folder to choose (Android's index has all the music): the folders left out come back
    addRoot: async () => (await post<{ shown: boolean }>('/host/library/show')).shown,
    removeRoot: (path) => post<void>('/host/library/hide', { path }),
    async lyrics(id) {
      const res = await fetch(hostUrl(`/l/${encodeURIComponent(id)}`))
      return res.ok ? res.text() : null
    },
    fileUrl: (id) => hostUrl(`/f/${encodeURIComponent(id)}`),
    coverUrl: (cover) => hostUrl(`/c/${encodeURIComponent(cover)}`),
    onProgress: (fn) => onHostEvent((e) => { if (e.type === 'library-progress') fn({ done: e.done, total: e.total }) }),
    onChanged: (fn) => onHostEvent((e) => { if (e.type === 'library-changed') fn(e.error ?? null) })
  }
}

/** A song another app opened with El Reproductor, as a track (of the library, or one apart). */
export const openUri = (uri: string) => post<DeviceTrack>('/host/library/open', { uri })

// ---- the cloud of the server connected ----
export const cloud = {
  set: (c: { webdav: string; user: string; password: string } | null) =>
    c ? host<void>('/host/cloud', { method: 'PUT', body: JSON.stringify(c) }) : host<void>('/host/cloud', { method: 'DELETE' }),
  list: (dir: string) => post<Listing>('/host/cloud/list', { dir }),
  remove: (path: string) => post<void>('/host/cloud/remove', { path }),
  /** where a song of the cloud plays from (its copy on the phone when there is one) */
  url: (path: string) => hostUrl('/w' + path.split('/').map(encodeURIComponent).join('/'))
}

export function androidOffline(canCancel: () => boolean = () => true): OfflineBackend {
  return {
    have: (paths) => post<string[]>('/host/offline/have', { paths }),
    get: (paths) => post<void>('/host/offline/get', { paths }),
    remove: (paths) => post<void>('/host/offline/remove', { paths }),
    // only an app that knows how (it says `offline-cancel` in /host/info)
    get cancel() { return canCancel() ? (paths: string[]) => post<void>('/host/offline/cancel', { paths }) : undefined },
    onProgress: (fn) => onHostEvent((e) => { if (e.type === 'offline-progress') fn(e) })
  }
}

// ---- the sound: Android's player (it goes on with the screen off; see Playback.kt) ----
/** An absolute URL; a host's one with this run's token (the queue kept from an earlier run brings the old one, which the
 * host refuses: the system showed those songs without their cover). */
function current(url: string): string {
  const u = new URL(url, location.href)
  const host = new URL(hostUrl('/'))
  if (u.origin === host.origin && u.searchParams.has('t')) u.searchParams.set('t', TOKEN)
  return u.href
}

/** ms between two times the page asks the player which song it is on, while it plays on screen */
const CHECK_EVERY = 4000

export function nativeOutput(): AudioOutput {
  let paused = true
  let time = 0
  let loaded = false
  let on: OutputEvents | null = null
  /** what the app's player knows how to do (an older app, with a newer page from an update, says nothing) */
  let features: string[] = []
  /** the speed, the equaliser and the extra volume asked (sent once the app's player says it can) */
  let rate = 1
  let eqBands: number[] | null = null
  let boost = 0
  const cmd = (body: Record<string, unknown>) =>
    post<{ loaded: boolean; key?: string | null; t?: number; d?: number; playing?: boolean; ended?: boolean
           saved?: { key: string; t: number; at: number } | null; features?: string[]; sleeping?: boolean
           output?: { key: string; name: string }; journal?: (HeardPlay & { id: number })[] }>('/host/audio', body)
  const absolute = (it: OutputItem): OutputItem => ({ ...it, url: it.url ? current(it.url) : '', cover: it.cover ? current(it.cover) : null })
  /** songs this page asked the player for (`load`), and those still on their way to it */
  let loads = 0
  let loading = 0
  /** the song the page knows the player is on (the one it asked for, or the last one the player said): the player is
   *  only believed about another one. Saying again the one it knows would take the page back from a song just chosen
   *  there, still on its way here. */
  let told: string | null = null
  /** What the player did while this page slept (or before it was loaded again): its song, its second, whether it plays.
   *  False: it did not answer. */
  async function resync(journal = true): Promise<boolean> {
    if (!on) return false
    try {
      const asked = loads
      const busy = loading > 0
      const s = await cmd({ op: 'state' })
      const could = new Set(features)
      features = s.features || []
      const now = (f: string) => !could.has(f) && features.includes(f)
      if (now('rate') && rate !== 1) cmd({ op: 'rate', r: rate }).catch(() => {})
      if (now('eq') && eqBands) cmd({ op: 'eq', bands: eqBands }).catch(() => {})
      if (now('boost') && boost) cmd({ op: 'boost', db: boost }).catch(() => {})
      if (s.output?.key) on.output?.(s.output.key, s.output.name)
      if (journal) takeJournal()
      // the sleep timer went off while this page slept
      if (s.sleeping === false) on.slept?.()
      // a song was asked for meanwhile: this may be where the player was before it (the page would go back to that
      // song while the new one sounds); the song asked for says where it is as it loads
      if (busy || loading > 0 || asked !== loads) return true
      // the app was closed: where the player was kept (it went on while this page slept)
      if (!s.loaded) { if (s.saved) on.resumed?.(s.saved.key, s.saved.t, s.saved.at); return true }
      loaded = true
      if (s.key && s.key !== told) { told = s.key; on.moved?.(s.key) }
      if (s.d) on.duration(s.d)
      if (typeof s.t === 'number') { time = s.t; on.time(s.t) }
      if (s.playing && paused) { paused = false; on.play() } else if (!s.playing && !paused) { paused = true; on.pause() }
      return true
    } catch (_) { return false }
  }
  /** The player says it went to another song: which one it is on is asked of it now, not taken from the event. A page
   *  held back (the screen off) gets, when it wakes, the events that were waiting for it: an old one arriving after the
   *  player's answer left the page (the player, the lyrics) on a song that had ended while another one sounded. The
   *  event's song, only if the player does not answer. */
  let asking = false
  let pending: string | null = null
  async function movedTo(key: string) {
    if (asking) { pending = key; return }
    asking = true
    try {
      if (!await resync()) { told = key; on?.moved?.(key) }
    } finally {
      asking = false
      if (pending !== null) { const next = pending; pending = null; movedTo(next) }
    }
  }
  // ---- what the app's player played by itself (Journal.kt): taken as it comes, and when this page wakes up ----
  const TAKEN = 'reproductor.journal.taken'
  /** the last entry this page took (the app forgets those up to it the next time it is asked) */
  let taken = 0
  try { taken = Number(localStorage.getItem(TAKEN) || 0) } catch (_) {}
  let taking: Promise<void> | null = null
  let again = false
  async function takeJournal() {
    if (!on || !features.includes('journal')) return
    if (taking) { again = true; return taking }
    taking = (async () => {
      try {
        for (let round = 0; round < 50; round++) {
          const got = (await cmd({ op: 'journal', ack: taken })).journal || []
          const fresh = got.filter((e) => e.id > taken)
          if (!fresh.length) break
          // what the app forgets is what is kept in the diary already
          await on?.listened?.(fresh)
          taken = fresh[fresh.length - 1].id
          try { localStorage.setItem(TAKEN, String(taken)) } catch (_) {}
        }
        // the app forgets what was taken (asked once more with the last one)
        if (taken) await cmd({ op: 'journal', ack: taken }).catch(() => {})
      } catch (_) {}
    })().finally(() => { taking = null; if (again) { again = false; takeJournal() } })
    return taking
  }
  let journalTimer: ReturnType<typeof setTimeout> | null = null
  /** soon (the song that just ended is in the journal by now) */
  const takeSoon = () => { if (journalTimer) clearTimeout(journalTimer); journalTimer = setTimeout(() => { journalTimer = null; takeJournal() }, 1500) }

  /** when the player last said something: while it plays it tells the second twice a second */
  let heard = Date.now()
  /** when the player was last asked which song it is on */
  let checked = Date.now()
  setInterval(() => {
    if (paused || document.hidden) return
    if (Date.now() - heard < 3000) {
      // playing and on screen: every few seconds the player is asked which song it is on. Its saying so (`moved`) is
      // not all the page goes by: with the screen on, it went on to the next song and the page (the player, the
      // lyrics) stayed on the one before
      if (Date.now() - checked >= CHECK_EVERY) { checked = Date.now(); resync(false) }
      return
    }
    // playing, on screen and silent: the events stopped coming (the bar froze until the screen went off and on)
    heard = checked = Date.now()
    resync()
    reopenHostEvents()
  }, 1000)
  onHostEvent((e) => {
    if (e.type !== 'audio' || !on) return
    heard = Date.now()
    switch (e.ev) {
      case 'time': time = e.t; on.time(e.t); break
      case 'duration': on.duration(e.d); break
      // (it may have been started from the widget, with nothing loaded from here)
      case 'play': loaded = true; if (paused) { paused = false; on.play() } break
      case 'pause': if (typeof e.t === 'number') time = e.t; if (!paused) { paused = true; on.pause() } takeSoon(); break
      case 'ended': paused = true; on.ended(); takeSoon(); break
      case 'moved': loaded = true; movedTo(e.key); takeSoon(); break
      case 'slept': on.slept?.(); takeSoon(); break
      case 'output': on.output?.(e.key, e.name); break
      case 'error': on.error?.(e.message); break
    }
  }, resync)
  // back on screen: the events that waited for this page while it was held back are old (a new stream: they go with the
  // old one), and the player says where it is
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { reopenHostEvents(); resync() } })
  return {
    continuous: true,
    // the app's player keeps what it plays (Journal.kt): the page does not count it itself
    get journals() { return features.includes('journal') },
    async load(items, index, from) {
      loaded = true
      time = from
      told = items[index]?.key ?? null
      loads++
      loading++
      try { await cmd({ op: 'load', items: items.map(absolute), index, from }) } finally { loading-- }
      // the song it was on ended there (skipped): into the diary now, not at the next pause
      takeSoon()
    },
    window(items, index) { cmd({ op: 'window', items: items.map(absolute), index }).catch(() => {}) },
    async play() { await cmd({ op: 'play' }) },
    pause() { cmd({ op: 'pause' }).catch(() => {}) },
    seek(t) { time = t; cmd({ op: 'seek', t }).catch(() => {}) },
    setVolume(v) { cmd({ op: 'volume', v }).catch(() => {}) },
    setRate(r) { rate = r; if (features.includes('rate')) cmd({ op: 'rate', r }).catch(() => {}) },
    setEq(bands) { eqBands = bands; if (features.includes('eq')) cmd({ op: 'eq', bands }).catch(() => {}) },
    setBoost(db) { boost = db; if (features.includes('boost')) cmd({ op: 'boost', db }).catch(() => {}) },
    // the timer goes in the app's player, which plays on while this page sleeps (without it, the page's own timer)
    get sleep() {
      return features.includes('sleep') ? (timer: SleepTimer | null) => { cmd({ op: 'sleep', ...(timer || {}) }).catch(() => {}) } : undefined
    },
    clear() { loaded = false; paused = true; told = null; cmd({ op: 'clear' }).catch(() => {}) },
    get paused() { return paused },
    get currentTime() { return time },
    get loaded() { return loaded },
    listen(events) { on = events; resync() }
  }
}
