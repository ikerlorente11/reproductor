/** Where the app opens (Ajustes › Apariencia): one of the tabs, or the page it was on last time («Donde lo dejé»).
 *  Kept in this page's storage; the last page too (its route, as the hash has it), always, so choosing «Donde lo dejé»
 *  works from the next time on. */
import { ref, watch } from 'vue'
import { queryFromView, viewFromQuery, type View } from 'reproductor-player'

export type Start = 'home' | 'search' | 'library' | 'downloads' | 'last'
export const STARTS: { value: Start; label: string }[] = [
  { value: 'home', label: 'Inicio' }, { value: 'search', label: 'Buscar' }, { value: 'library', label: 'Tu biblioteca' },
  { value: 'downloads', label: 'Descargas' }, { value: 'last', label: 'Donde lo dejé' }
]
const KEY = 'reproductor.start'
const LAST = 'reproductor.lastView'

function read(): Start {
  try { const v = localStorage.getItem(KEY); return STARTS.some((s) => s.value === v) ? v as Start : 'home' } catch (_) { return 'home' }
}
export const start = ref<Start>(read())
watch(start, (s) => { try { if (s === 'home') localStorage.removeItem(KEY); else localStorage.setItem(KEY, s) } catch (_) {} })

/** pages not to open on by themselves: Ajustes, and a year's story (it is watched once, from its start) */
const passing = new Set(['settings', 'year'])

/** The page it was on (called on every move). */
export function rememberView(v: View) {
  if (passing.has(v.v)) return
  try { localStorage.setItem(LAST, new URLSearchParams(queryFromView(v)).toString()) } catch (_) {}
}

/** The page to open on, as chosen. */
export function startView(): View {
  if (start.value === 'last') {
    try {
      const kept = localStorage.getItem(LAST)
      if (kept) return viewFromQuery(Object.fromEntries(new URLSearchParams(kept)))
    } catch (_) {}
    return { v: 'home' }
  }
  return start.value === 'search' ? { v: 'search', q: '' } : { v: start.value }
}
