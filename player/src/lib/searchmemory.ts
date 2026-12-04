/**
 * The search's memory, on this device: what one searched and opened from it lately («Recientes», shown when the box is
 * empty), and the last search itself (its words, its tab and its results), so «Buscar» takes one back to it as it was
 * instead of to an empty box.
 */
import { reactive } from 'vue'
import type { View } from './views.ts'
import { logEvent } from './diary.ts'

/** A recent search: words searched, or something opened from the results (its page, with its picture). */
export interface Recent {
  key: string
  kind: 'query' | 'artist' | 'release' | 'dzlist' | 'lartist' | 'lalbum'
  /** the words, or its name */
  name: string
  /** «Artista», «Disco · AC/DC»… */
  note?: string
  picture?: string | null
  /** where it leads (none: a search with `name`) */
  view?: View
  at: number
}

const KEY = 'reproductor.searchRecent'
const MAX = 20

function load(): Recent[] {
  try {
    const got = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(got) ? got.filter((r) => r && r.key && r.name).slice(0, MAX) : []
  } catch (_) { return [] }
}
export const recents = reactive<{ list: Recent[] }>({ list: load() })
function save() { try { localStorage.setItem(KEY, JSON.stringify(recents.list)) } catch (_) {} }

const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** Puts it first (once: the same words or the same page again only move up). */
export function remember(entry: Omit<Recent, 'key' | 'at'> & { key?: string }) {
  const name = entry.name.trim()
  if (!name) return
  const key = entry.key || (entry.kind === 'query' ? `q:${plain(name)}` : `${entry.kind}:${name}`)
  recents.list = [{ ...entry, name, key, at: Date.now() }, ...recents.list.filter((r) => r.key !== key)].slice(0, MAX)
  save()
  if (entry.kind === 'query') logEvent('search', { text: name })
}
export function forget(key: string) {
  recents.list = recents.list.filter((r) => r.key !== key)
  save()
}
export function forgetAll() {
  recents.list = []
  save()
}

// ---- the last search, while the app runs: «Buscar» goes back to it, with its results at once ----
export interface LastSearch { q: string; tab: string; results: unknown; scroll: number }
const last: LastSearch = { q: '', tab: 'all', results: null, scroll: 0 }
export function lastSearch(): LastSearch { return last }
export function keepSearch(change: Partial<LastSearch>) { Object.assign(last, change) }
/** Where «Buscar» leads: the last search (its words and tab), or an empty one. */
export function searchView(): View {
  return { v: 'search', ...(last.q ? { q: last.q } : {}), ...(last.q && last.tab !== 'all' ? { tab: last.tab } : {}) }
}
