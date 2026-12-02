/**
 * What the pages showed last time, kept on the device (an app: the web keeps nothing) so they show it at once, also
 * without connection, while the server's answer comes and replaces it: the library's lists and artists, a playlist's
 * songs. Kept in IndexedDB as JSON (a playlist of a thousand songs does not fit well in localStorage), and in memory
 * for this run. Each server has its own (`scope`).
 */
const DB = 'reproductor-memo'
const STORE = 'kv'

let db: Promise<IDBDatabase | null> | null = null
function open(): Promise<IDBDatabase | null> {
  if (db) return db
  db = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') { resolve(null); return }
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => { req.result.createObjectStore(STORE) }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch (_) { resolve(null) }
  })
  return db
}

export class Memo {
  private readonly memory = new Map<string, string>()
  constructor(private readonly scope: string) {}

  /** What was kept, or null. */
  async get<T>(key: string): Promise<T | null> {
    const k = `${this.scope}|${key}`
    let text = this.memory.get(k)
    if (text === undefined) {
      const d = await open()
      if (!d) return null
      text = await new Promise<string | undefined>((resolve) => {
        try {
          const req = d.transaction(STORE, 'readonly').objectStore(STORE).get(k)
          req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : undefined)
          req.onerror = () => resolve(undefined)
        } catch (_) { resolve(undefined) }
      })
      if (text === undefined) return null
      this.memory.set(k, text)
    }
    try { return JSON.parse(text) as T } catch (_) { return null }
  }

  /** Keeps it (as JSON: a page's reactive copy cannot go to IndexedDB as it is). */
  async put(key: string, value: unknown): Promise<void> {
    const k = `${this.scope}|${key}`
    let text: string
    try { text = JSON.stringify(value) } catch (_) { return }
    if (this.memory.get(k) === text) return
    this.memory.set(k, text)
    const d = await open()
    if (!d) return
    try { d.transaction(STORE, 'readwrite').objectStore(STORE).put(text, k) } catch (_) {}
  }

  async drop(key: string): Promise<void> {
    const k = `${this.scope}|${key}`
    this.memory.delete(k)
    const d = await open()
    if (!d) return
    try { d.transaction(STORE, 'readwrite').objectStore(STORE).delete(k) } catch (_) {}
  }
}
