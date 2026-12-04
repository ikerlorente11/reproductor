/**
 * What the app can do with the system around it, for the pages that hand something out of it (the year's summary):
 * share files and text with other apps, keep pictures in the gallery, vibrate, and notices at a day and time. Each
 * platform gives what it can (`setSystem`: the Android app, through its host; the desktop app, its «Guardar como…»);
 * without it, what the browser can (the
 * Web Share API, a download, `navigator.vibrate`; no notices).
 */
import type { View } from './views.ts'

export interface SharedFile { blob: Blob; name: string }
/** A notice at a time (`at`, ms since 1970): touching it opens the app at `view`. The same `id` again replaces it. */
export interface Reminder { id: string; at: number; title: string; text?: string; view?: View }

export interface SystemActions {
  share?(files: SharedFile[], text?: string, title?: string): Promise<void>
  /** keeps the files; false: the user let it be (cancelled the dialog) */
  save?(files: SharedFile[]): Promise<boolean | void>
  /** what saving is called, and what is told after (by default, the gallery's words) */
  saving?: { label: string; done: string }
  vibrate?(pattern: number | number[]): void
  reminders?: {
    /** notices are allowed (asked with `ask`, Android 13 on) */
    allowed(): Promise<boolean>
    ask(): Promise<boolean>
    set(r: Reminder): Promise<void>
    cancel(id: string): Promise<void>
  }
}

let actions: SystemActions = {}
/** What the platform can do (the Android app: its host). */
export function setSystem(given: SystemActions) { actions = given }

const nav = (typeof navigator !== 'undefined' ? navigator : null) as (Navigator & { canShare?: (d: any) => boolean }) | null

/** Files (and text) can be shared with other apps. */
export function canShare(files: SharedFile[] = []): boolean {
  if (actions.share) return true
  if (!nav?.share) return false
  if (!files.length) return true
  try { return !!nav.canShare?.({ files: files.map(toFile) }) } catch (_) { return false }
}
export async function share(files: SharedFile[], text?: string, title?: string): Promise<void> {
  if (actions.share) return actions.share(files, text, title)
  if (!nav?.share) throw new Error('Este navegador no sabe compartir')
  await nav.share({ ...(files.length ? { files: files.map(toFile) } : {}), ...(text ? { text } : {}), ...(title ? { title } : {}) })
}

/** Keeps the files: in the gallery (the Android app), where one chooses (the desktop app) or downloaded (a browser).
 *  False: the user let it be. */
export async function save(files: SharedFile[]): Promise<boolean> {
  if (actions.save) return (await actions.save(files)) !== false
  for (const f of files) {
    const url = URL.createObjectURL(f.blob)
    const a = document.createElement('a')
    a.href = url
    a.download = f.name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  return true
}
/** What saving is called here, and what is told once done. */
export function savingWords(): { label: string; done: string } {
  if (actions.saving) return actions.saving
  return actions.save ? { label: 'Guardar en la galería', done: 'Guardada en la galería, en «El Reproductor».' }
    : { label: 'Descargar imagen', done: 'Imagen descargada.' }
}

/** A short vibration (ms), or a pattern (on, off, on… in ms); nothing where it cannot. */
export function vibrate(pattern: number | number[] = 30) {
  if (actions.vibrate) { actions.vibrate(pattern); return }
  try { nav?.vibrate?.(pattern) } catch (_) {}
}

/** Notices at a time, where the platform has them (null: none). */
export const reminders = () => actions.reminders || null

const toFile = (f: SharedFile) => new File([f.blob], f.name, { type: f.blob.type })
