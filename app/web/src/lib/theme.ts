/** The app's theme: the system's (as the app says it, see main.ts and android.css) or one chosen in Ajustes. Kept in this
 * page's storage; the colours are android.css's (`data-theme` on <html> when one is chosen), and the app (React Native)
 * is told the one chosen (null: the system's): light or dark, for the status bar's icons, and its background, for
 * what is behind the page. */
import { ref, watch } from 'vue'
import { tellApp } from './host'

export type Theme = 'system' | 'light' | 'dark' | 'black' | 'midnight' | 'wine' | 'sand'
export interface ThemeInfo {
  value: Theme
  label: string
  /** what it says of itself in Ajustes */
  note: string
  /** light or dark (the system's: none) */
  scheme: 'light' | 'dark' | null
  /** its background (android.css's --oc-role-background) and accent, for its swatch and for the app */
  background: string
  accent: string
}
const GREEN = '#1fb866'
export const THEMES: ThemeInfo[] = [
  { value: 'system', label: 'Sistema', note: 'Claro u oscuro, como tengas el teléfono.', scheme: null, background: '', accent: GREEN },
  { value: 'light', label: 'Claro', note: 'Siempre claro.', scheme: 'light', background: '#fafafc', accent: GREEN },
  { value: 'dark', label: 'Oscuro', note: 'Siempre oscuro.', scheme: 'dark', background: '#141417', accent: GREEN },
  { value: 'black', label: 'Negro', note: 'Negro puro: en las pantallas OLED gasta menos batería.', scheme: 'dark', background: '#000000', accent: GREEN },
  { value: 'midnight', label: 'Medianoche', note: 'Oscuro, en azul.', scheme: 'dark', background: '#0d1321', accent: '#4da3ff' },
  { value: 'wine', label: 'Vino', note: 'Oscuro, en granate y rosa.', scheme: 'dark', background: '#170f16', accent: '#e65c9f' },
  { value: 'sand', label: 'Arena', note: 'Claro y cálido, en tonos crema.', scheme: 'light', background: '#f6f0e6', accent: '#d2692e' }
]
const KEY = 'reproductor.theme'

export const themeOf = (t: Theme) => THEMES.find((x) => x.value === t) || THEMES[0]

function read(): Theme {
  try { const v = localStorage.getItem(KEY); return THEMES.some((t) => t.value === v) ? v as Theme : 'system' } catch (_) { return 'system' }
}
export const theme = ref<Theme>(read())

function apply() {
  const t = themeOf(theme.value)
  if (t.value === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = t.value
  tellApp({ type: 'theme', scheme: t.scheme, background: t.background || null })
}
watch(theme, (t) => {
  try { if (t === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, t) } catch (_) {}
  apply()
})
apply()
