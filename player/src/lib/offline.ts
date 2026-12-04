/**
 * Without connection: songs of the cloud kept on the device (an app connected to a server). The host copies them
 * into its music folder with the cloud's own folders, plays the copy when there is one and keeps them when there is
 * no network (they are then the device's music). Albums and playlists are saved from their pages; a playlist can
 * be «kept downloaded»: what is added to it later comes down by itself.
 */
import { reactive } from 'vue'
import type { Api } from './api.ts'
import { playlistSongs } from './library.ts'
import { logEvent } from './diary.ts'

export interface OfflineBackend {
  /** which of these cloud paths have a copy on the device */
  have(paths: string[]): Promise<string[]>
  /** copies them (in the background, one after another; `onProgress` says how it goes) */
  get(paths: string[]): Promise<void>
  /** removes the copies (the cloud's songs stay) */
  remove(paths: string[]): Promise<void>
  /** takes these out of the queue of copies (none: all of it); the one being copied finishes. An app older than this
   *  page does not know how: it is missing then */
  cancel?(paths: string[]): Promise<void>
  /** `done` of `total` in the queue; `path`: the copy just made; `failed`: the one that could not be made (`error`
   *  says why; an app older than this page says only `error`) */
  onProgress(fn: (p: Progress) => void): () => void
}

export interface Progress { done: number; total: number; path?: string | null; error?: string | null; failed?: string | null; reason?: string | null }

/** how long the news of the copies wait to be shown together: one change of the page for many copies (a page held
 *  back with the screen off gets hundreds at once when it comes back; one by one they froze it) */
const BATCH_MS = 400

const KEPT = 'reproductor.offline.kept'

export class Offline {
  readonly backend: OfflineBackend
  readonly state = reactive({
    have: new Set<string>(),
    /** what is being copied: done of total (0 of 0: nothing) */
    progress: { done: 0, total: 0 },
    /** paths waiting or being copied */
    queued: new Set<string>(),
    /** playlists kept downloaded (their ids) */
    kept: [] as number[],
    error: '',
    /** the copies that could not be made the last time they were asked, and why (by path) */
    failed: {} as Record<string, string>
  })
  private news: Progress[] = []
  private newsTimer: ReturnType<typeof setTimeout> | null = null

  constructor(backend: OfflineBackend) {
    this.backend = backend
    try { this.state.kept = JSON.parse(localStorage.getItem(KEPT) || '[]') } catch (_) {}
    backend.onProgress((p) => {
      this.news.push(p)
      if (!this.newsTimer) this.newsTimer = setTimeout(() => this.apply(), BATCH_MS)
    })
  }

  /** What the copies said since the last time, at once. */
  private apply() {
    this.newsTimer = null
    const news = this.news
    this.news = []
    if (!news.length) return
    for (const p of news) {
      if (p.path) { this.state.have.add(p.path); this.state.queued.delete(p.path); delete this.state.failed[p.path] }
      if (p.error) this.state.error = p.error
      if (p.failed) { this.state.failed[p.failed] = p.reason || p.error || 'no se pudo guardar'; this.state.queued.delete(p.failed) }
    }
    const last = news[news.length - 1]
    this.state.progress = { done: last.done, total: last.total }
    if (last.done >= last.total) this.state.queued.clear()
  }

  /** Asks which of these songs are on the device (the pages call it with the songs they show). */
  async check(paths: (string | null | undefined)[]): Promise<void> {
    const list = paths.filter((p): p is string => !!p)
    if (!list.length) return
    const got = new Set(await this.backend.have(list))
    for (const p of list) got.has(p) ? this.state.have.add(p) : this.state.have.delete(p)
  }

  has(path: string | null | undefined): boolean { return !!path && this.state.have.has(path) }

  /** `asked`: the user asked for it (the diary tells it); not what a list kept here gets by itself. */
  async download(paths: (string | null | undefined)[], asked = true): Promise<number> {
    const missing = [...new Set(paths.filter((p): p is string => !!p && !this.state.have.has(p) && !this.state.queued.has(p)))]
    if (!missing.length) return 0
    if (asked) logEvent('copy', { n: missing.length })
    this.state.error = ''
    missing.forEach((p) => { this.state.queued.add(p); delete this.state.failed[p] })
    await this.backend.get(missing)
    return missing.length
  }

  /** Whether the copies on their way can be stopped (the app knows how). */
  get cancellable(): boolean { return !!this.backend.cancel }

  /** Stops copying those (none given: all of it); what is copied already stays. The lists kept here that would ask
   *  for them again are no longer kept (`lists`). */
  async cancel(paths: (string | null | undefined)[] = [], lists: number[] = []): Promise<void> {
    if (!this.backend.cancel) throw new Error('Esta versión de la app aún no sabe parar lo que está guardando: actualízala.')
    const list = paths.filter((p): p is string => !!p)
    for (const id of lists) this.setKept(id, false)
    await this.backend.cancel(list)
    if (list.length) list.forEach((p) => this.state.queued.delete(p))
    else this.state.queued.clear()
  }

  async remove(paths: (string | null | undefined)[]): Promise<void> {
    const list = paths.filter((p): p is string => !!p)
    await this.backend.remove(list)
    list.forEach((p) => this.state.have.delete(p))
  }

  isKept(id: number): boolean { return this.state.kept.includes(id) }
  setKept(id: number, on: boolean) {
    this.state.kept = on ? [...new Set([...this.state.kept, id])] : this.state.kept.filter((k) => k !== id)
    try { localStorage.setItem(KEPT, JSON.stringify(this.state.kept)) } catch (_) {}
  }

  /** The playlists kept downloaded get what they have now and is not on the device yet. */
  async syncKept(api: Api): Promise<void> {
    for (const id of [...this.state.kept]) {
      try {
        const songs = playlistSongs((await api.playlist(id)).songs, false).map((s) => s.path)
        await this.check(songs)
        await this.download(songs, false)
      } catch (err: any) {
        if (err?.status === 404) this.setKept(id, false)   // the playlist is gone
      }
    }
  }
}
