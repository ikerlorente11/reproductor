<template>
  <aside class="rp-lyrics" aria-label="Letra">
    <header class="rp-lyrics-head">
      <img v-if="song?.cover" :src="song.cover" alt="" class="rp-lyrics-cover" />
      <span v-else class="rp-lyrics-cover rp-cover-none"><i class="rp-i rp-i-album" aria-hidden="true"></i></span>
      <span class="rp-lyrics-title">
        <small class="rp-lyrics-kicker">Letra</small>
        <strong class="rp-ellipsis">{{ song?.title }}</strong>
        <small class="rp-muted rp-ellipsis">{{ [song?.artist, song?.album].filter(Boolean).join(' · ') }}</small>
      </span>
      <span class="rp-lyrics-actions">
        <button v-if="canEdit && !adjusting && !editing" class="rp-btn rp-small" title="Corregir las palabras que el karaoke entendió mal" @click="startEdit">Editar</button>
        <button v-if="lyrics?.synced && !adjusting && !editing" class="rp-btn rp-small" title="Adelantar o retrasar la letra si va desfasada" @click="startAdjust">Ajustar</button>
        <button class="rp-mini" title="Cerrar" aria-label="Cerrar la letra" @click="emit('close')"><i class="rp-i rp-i-close" aria-hidden="true"></i></button>
      </span>
    </header>
    <div v-if="editing" ref="editBox" class="rp-lyrics-body rp-lyrics-editing">
      <ol class="rp-lyrics-edit">
        <li v-for="(l, i) in editLines" :key="l.id" :class="{ on: i === editCurrent }">
          <button class="rp-lyrics-time" :title="'Ir a ' + fmtTime(l.t + offset)" @click="seek(l.t + offset)">{{ fmtTime(l.t) }}</button>
          <input class="rp-input" :value="l.text" :aria-label="`Línea ${i + 1}`" spellcheck="true"
                 @input="changeLine(i, ($event.target as HTMLInputElement).value)" @keydown.enter.prevent="splitLine(i, $event)" />
          <button class="rp-btn rp-small" title="Juntar con la línea siguiente" :disabled="i === editLines.length - 1" @click="joinLine(i)">Unir ↓</button>
          <button class="rp-mini" title="Quitar esta línea" aria-label="Quitar esta línea" @click="removeLine(i)"><i class="rp-i rp-i-close" aria-hidden="true"></i></button>
        </li>
      </ol>
    </div>
    <div v-else ref="box" :class="['rp-lyrics-body', { 'rp-lyrics-adjusting': adjusting, 'rp-lyrics-centered': message }]">
      <p v-if="loading" class="rp-muted"><span class="rp-spin"></span> Buscando la letra…</p>
      <template v-else-if="error || !lyrics?.found || genActive">
        <!-- a failed search still lets the karaoke write them (kept on this PC, sent up when the server answers) -->
        <p v-if="!genActive" class="rp-muted">{{ error || 'No hay letra de esta canción.' }}
          <button v-if="error" class="rp-btn rp-small" @click="load">Reintentar</button></p>
        <div v-if="generador && genState?.puede" class="rp-lyrics-gen">
          <template v-if="genActive && job">
            <p class="rp-small"><span class="rp-spin"></span> {{ jobText }}</p>
            <span class="rp-dl-bar"><i :style="{ width: Math.max(3, Math.round(100 * jobProgress)) + '%' }"></i></span>
            <div class="rp-lyrics-steps"><button class="rp-btn rp-small" @click="cancelGen">Cancelar</button></div>
          </template>
          <template v-else>
            <p class="rp-muted rp-small">El karaoke puede escribirla: separa la voz y la transcribe.{{ genState.modelo ? '' : ' La primera vez descarga el modelo (1,6 GB).' }}
              Luego podrás corregir lo que entienda mal.</p>
            <div class="rp-lyrics-steps">
              <select v-model="language" class="rp-input" title="En qué idioma se canta (si lo adivina mal)">
                <option v-for="l in LANGUAGES" :key="l.code" :value="l.code">{{ l.name }}</option>
              </select>
              <button class="rp-btn rp-small rp-primary" @click="generate">Generar letra</button>
            </div>
            <p v-if="job?.estado === 'error'" class="rp-muted rp-small">No se pudo: {{ job.error }}</p>
          </template>
        </div>
        <p v-else-if="generador && genState && !genState.puede" class="rp-muted rp-small">Con el paquete karaoke al día (Ajustes › Karaoke) se puede escribir.</p>
      </template>
      <p v-else-if="lyrics.instrumental && !lyrics.synced && !lyrics.plain" class="rp-muted">Es instrumental ♪</p>
      <ol v-else-if="lyrics.synced" class="rp-lyrics-lines">
        <li v-for="(l, i) in lyrics.synced" :key="i" :class="{ on: i === current, past: i < current }"
            :title="adjusting ? 'Esta línea es la que suena ahora' : 'Ir a ' + fmtTime(l.t + offset)" @click="adjusting ? fitLine(i) : seek(l.t + offset)">{{ l.text || '♪' }}</li>
      </ol>
      <template v-else>
        <p class="rp-muted rp-small">Ninguna fuente tiene esta letra sincronizada.</p>
        <p class="rp-lyrics-plain">{{ lyrics.plain }}</p>
      </template>
    </div>

    <section v-if="adjusting" class="rp-lyrics-adjust" aria-label="Ajustar la sincronización">
      <p class="rp-muted rp-small">Toca la línea que está sonando ahora para encajarla, o muévela a mano. {{ localOnly ? `Se guarda en ${here || 'este dispositivo'}.` : 'Se guarda para todos.' }}</p>
      <div class="rp-lyrics-steps">
        <button class="rp-btn rp-small" title="La letra va una línea por delante: que vaya una línea más tarde" :disabled="current < 1" @click="fitLine(current - 1)">↑ Línea</button>
        <button class="rp-btn rp-small" title="Que la letra vaya medio segundo antes" @click="nudge(-0.5)">−0,5</button>
        <button class="rp-btn rp-small" title="Que la letra vaya una décima antes" @click="nudge(-0.1)">−0,1</button>
        <strong class="rp-lyrics-offset" :title="draft > 0 ? 'La letra va más tarde que como vino' : draft < 0 ? 'La letra va antes que como vino' : 'Como vino'">{{ fmtOffset(draft) }}</strong>
        <button class="rp-btn rp-small" title="Que la letra vaya una décima después" @click="nudge(0.1)">+0,1</button>
        <button class="rp-btn rp-small" title="Que la letra vaya medio segundo después" @click="nudge(0.5)">+0,5</button>
        <button class="rp-btn rp-small" title="La letra va una línea por detrás: que vaya una línea antes" :disabled="!lyrics?.synced || current >= lyrics.synced.length - 1" @click="fitLine(current + 1)">Línea ↓</button>
      </div>
      <div class="rp-lyrics-steps">
        <button class="rp-btn rp-small" :disabled="!draft" @click="draft = 0">Como vino</button>
        <span class="rp-grow"></span>
        <button class="rp-btn rp-small" :disabled="saving" @click="cancelAdjust">Cancelar</button>
        <button class="rp-btn rp-small rp-primary" :disabled="saving" @click="saveAdjust"><span v-if="saving" class="rp-spin"></span> Guardar</button>
      </div>
    </section>
    <section v-else-if="editing" class="rp-lyrics-adjust" aria-label="Corregir la letra">
      <template v-if="confirming">
        <p class="rp-small">{{ confirming === 'regenerate' ? (lyrics?.generated?.edited ? 'Se escribirá de nuevo lo demás: lo que corregiste o quitaste se queda como está.' : 'Se escribirá de nuevo.') : 'Se quitará la letra generada' + (server ? ' para todos.' : '.') }}</p>
        <div class="rp-lyrics-steps">
          <button class="rp-btn rp-small" @click="confirming = null">No</button>
          <button class="rp-btn rp-small rp-primary" @click="confirming === 'regenerate' ? regenerate() : dropGenerated()">Sí</button>
        </div>
      </template>
      <template v-else>
        <p class="rp-muted rp-small">Corrige las palabras: los tiempos se quedan. Intro parte la línea donde está el cursor. {{ editWhere }}</p>
        <div class="rp-lyrics-steps">
          <button v-if="generador && genState?.puede" class="rp-btn rp-small" :disabled="saving" @click="confirming = 'regenerate'">Generar de nuevo</button>
          <button class="rp-btn rp-small" :disabled="saving" @click="confirming = 'drop'">Quitar</button>
          <span class="rp-grow"></span>
          <button class="rp-btn rp-small" :disabled="saving" @click="editing = false">Cancelar</button>
          <button class="rp-btn rp-small rp-primary" :disabled="saving" @click="saveEdit"><span v-if="saving" class="rp-spin"></span> Guardar</button>
        </div>
      </template>
    </section>
    <p v-else-if="lyrics?.source" class="rp-muted rp-tiny rp-lyrics-src">
      <template v-if="lyrics.source === GENERADA">Letra escrita por el karaoke{{ lyrics.generated?.edited ? ' y corregida a mano' : ' (puede tener fallos: «Editar»)' }}</template>
      <template v-else>Letra de {{ lyrics.source }}</template><template v-if="lyrics.synced && lyrics.offset"> · ajustada {{ fmtOffset(lyrics.offset) }}</template>
    </p>
  </aside>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { Lyrics } from '../lib/api'
import { fmtTime } from '../lib/library'
import { nowPlaying as song, player, seekTo } from '../lib/player'
import { useStore } from '../lib/store'
import { lyricsOf, saveLocalOffset } from '../lib/lyrics'
import { logEvent } from '../lib/diary'
import { GENERADA, aLyrics, corregida, deServidor, nameKey, partir, subir, unir, type LetraGuardada, type LineaGenerada } from '../lib/generadas'
import { avance } from '../karaoke/procesado'

const emit = defineEmits<{ close: [] }>()
const { api, server: withServer, pocket, device, notify, here, letras } = useStore()
const almacen = letras?.almacen || null
const generador = letras?.generador || null
/** a server that has lyrics (not the app's own catalogue, pocket.ts) */
const server = withServer && !pocket
/** this lyrics' shift is kept on this device (they did not come from the server) */
const localOnly = computed(() => !!lyrics.value && (!server || lyrics.value.source === 'archivo .lrc'))
const lyrics = ref<Lyrics | null>(null)
/** correcting generated lyrics by hand, and what is being asked before (declared here: load() resets them) */
const editing = ref(false)
const confirming = ref<null | 'regenerate' | 'drop'>(null)
const loading = ref(false)
const error = ref('')
const box = ref<HTMLElement>()
let seq = 0

async function load() {
  const s = song.value
  lyrics.value = null
  error.value = ''
  adjusting.value = false
  editing.value = false
  confirming.value = null
  if (!s) return
  const mine = ++seq
  loading.value = true
  try {
    const got = await lyricsOf({ ...s, duration: s.duration || player.duration }, { api: server ? api : null, device, letras: almacen })
    if (mine === seq) lyrics.value = got
    // a song whose lyrics one reads (its year's summary: the one sung most)
    if (mine === seq && got) logEvent('lyrics', { song: s })
  } catch (err: any) {
    if (mine === seq) error.value = `No se pudo traer la letra: ${err?.message || err}`
  } finally {
    if (mine === seq) loading.value = false
  }
}

// ---- shifting the lyrics by hand (the same for everyone): while adjusting, the draft plays live ----
const adjusting = ref(false)
const draft = ref(0)
const saving = ref(false)
const offset = computed(() => (adjusting.value ? draft.value : lyrics.value?.offset || 0))
const round = (s: number) => Math.round(s * 100) / 100
const fmtOffset = (s: number) => (s ? `${s > 0 ? '+' : '−'}${Math.abs(s).toFixed(Math.round(Math.abs(s) * 100) % 10 ? 2 : 1).replace('.', ',')} s` : 'sin ajuste')
function startAdjust() { draft.value = lyrics.value?.offset || 0; adjusting.value = true }
function cancelAdjust() { adjusting.value = false }
function nudge(by: number) { draft.value = Math.max(-60, Math.min(60, round(draft.value + by))) }
/** This line is the one being sung now. */
function fitLine(i: number) {
  const line = lyrics.value?.synced?.[i]
  if (line) draft.value = Math.max(-60, Math.min(60, round(player.time - line.t)))
}
async function saveAdjust() {
  const l = lyrics.value
  if (!l?.source) return
  saving.value = true
  if (localOnly.value) {
    saveLocalOffset(l.key, draft.value)
    l.offset = draft.value
    adjusting.value = false
    saving.value = false
    notify(l.offset ? `Letra ajustada ${fmtOffset(l.offset)}.` : 'Letra como vino.')
    return
  }
  try {
    const r = await api.setLyricsOffset(l.key, l.source, draft.value)
    l.offset = r.offset
    adjusting.value = false
    notify(r.offset ? `Letra ajustada ${fmtOffset(r.offset)} para todos.` : 'Letra como vino, para todos.')
  } catch (err: any) {
    notify(`No se pudo guardar el ajuste: ${err?.message || err}`, true)
  } finally {
    saving.value = false
  }
}

watch(() => song.value?.key, load, { immediate: true })

// ---- writing the lyrics no source has, with the karaoke pack (the desktop's) ----
const LANGUAGES = [
  { code: '', name: 'Idioma: adivinarlo' }, { code: 'es', name: 'Español' }, { code: 'en', name: 'Inglés' }, { code: 'de', name: 'Alemán' },
  { code: 'fr', name: 'Francés' }, { code: 'it', name: 'Italiano' }, { code: 'pt', name: 'Portugués' }, { code: 'ca', name: 'Catalán' },
  { code: 'eu', name: 'Euskera' }, { code: 'gl', name: 'Gallego' }, { code: 'ja', name: 'Japonés' }, { code: 'ko', name: 'Coreano' }
]
const language = ref('')
const genState = computed(() => generador?.state.estado || null)
const job = computed(() => (song.value && generador ? generador.state.trabajos[song.value.key] : undefined))
const genActive = computed(() => !!job.value && job.value.estado !== 'lista' && job.value.estado !== 'error')
/** a message instead of lyrics (looking for them, none, «Generar letra», instrumental): in the middle of the panel; the
 *  lines' big padding is only there for a synced line to scroll to the middle */
const message = computed(() => loading.value || !!error.value || !lyrics.value?.found || genActive.value
  || (!!lyrics.value?.instrumental && !lyrics.value?.synced && !lyrics.value?.plain))
/** How far the step on screen is (each step fills the bar on its own, as its text says): separating the voice (fetching
 *  and reading the song count in it, as the karaoke measures it), downloading the model, writing the lyrics. */
const jobProgress = computed(() => {
  const t = job.value
  if (!t) return 0
  if (t.estado === 'modelo' || t.estado === 'transcribiendo') return t.progreso
  return avance(t)
})
const jobText = computed(() => {
  const t = job.value
  const pct = ` ${Math.round(100 * jobProgress.value)} %`
  switch (t?.estado) {
    case 'pendiente': return 'Esperando a que acabe la canción que se prepara…'
    case 'obteniendo': case 'leyendo': case 'separando': case 'melodia': case 'guardando': return `Separando la voz…${pct}`
    case 'modelo': return `Descargando el modelo de las letras (solo la primera vez)…${pct}`
    case 'transcribiendo': return `Escribiendo la letra…${pct}`
    default: return 'Preparando…'
  }
})
async function generate() {
  const s = song.value
  if (!s || !generador) return
  try {
    await generador.generar(s, language.value || null)
  } catch (err: any) {
    notify(`No se pudo empezar: ${err?.message || err}`, true)
  }
}
async function cancelGen() {
  if (song.value && generador) await generador.cancelar(song.value).catch(() => {})
}
// finished (here or from another panel): shown at once
watch(() => (song.value && generador ? generador.state.hechas[nameKey(song.value.artist, song.value.title)] : 0), (n, before) => {
  if (n && n !== before) load()
})

// ---- correcting generated lyrics by hand: the text of each line; the times stay ----
const canEdit = computed(() => lyrics.value?.source === GENERADA && !!lyrics.value.synced && (!!almacen || server))
const editBox = ref<HTMLElement>()
type DraftLine = LineaGenerada & { id: number }
const editLines = ref<DraftLine[]>([])
let ids = 0
const editWhere = computed(() => (almacen ? (server ? 'Se guarda en este equipo y en el servidor, para todos.' : `Se guarda en ${here || 'este equipo'}.`) : 'Se guarda en el servidor, para todos.'))
function startEdit() {
  const l = lyrics.value
  if (!l?.synced) return
  editLines.value = l.synced.map((x) => ({ t: x.t, e: x.e ?? x.t, text: x.text, ...(x.palabras ? { palabras: x.palabras } : {}),
                                          ...(x.fija ? { fija: true } : {}), id: ++ids }))
  confirming.value = null
  removedLines.value = []
  editing.value = true
  // straight to the line being sung, in the middle (it does not follow the song afterwards: the list keeps still while typing)
  nextTick(() => {
    const box = editBox.value
    const el = box?.querySelectorAll('.rp-lyrics-edit li')[Math.max(0, editCurrent.value)] as HTMLElement | undefined
    if (box && el) box.scrollTop = el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2
  })
}
/** lines taken away while editing (writing the lyrics again does not bring them back) */
const removedLines = ref<{ t: number; e: number }[]>([])
function changeLine(i: number, text: string) {
  const l = editLines.value[i]
  l.text = text
  l.fija = true        // corrected: writing the lyrics again keeps it
  delete l.palabras    // its words changed: their times no longer fit
}
function removeLine(i: number) {
  const [l] = editLines.value.splice(i, 1)
  if (l) removedLines.value.push({ t: l.t, e: l.e })
}
function splitLine(i: number, ev: KeyboardEvent) {
  const input = ev.target as HTMLInputElement
  const halves = partir(editLines.value[i], input.selectionStart ?? input.value.length)
  if (!halves) return
  editLines.value.splice(i, 1, { ...halves[0], fija: true, id: ++ids }, { ...halves[1], fija: true, id: ++ids })
  nextTick(() => (editBox.value?.querySelectorAll('.rp-lyrics-edit input')[i + 1] as HTMLInputElement | undefined)?.focus())
}
function joinLine(i: number) {
  const [a, b] = [editLines.value[i], editLines.value[i + 1]]
  if (b) editLines.value.splice(i, 2, { ...unir(a, b), fija: true, id: ++ids })
}
const editCurrent = computed(() => {
  const t = player.time + 0.25 - offset.value
  let i = -1
  for (let j = 0; j < editLines.value.length && editLines.value[j].t <= t; j++) i = j
  return i
})
/** What is kept of these lyrics before the correction (this PC's copy, else the server's). */
async function base(): Promise<LetraGuardada | null> {
  const s = song.value
  const l = lyrics.value
  if (!s || !l) return null
  const mia = almacen ? await almacen.leer(nameKey(s.artist, s.title)).catch(() => null) : null
  return mia || deServidor(s, l)
}
async function saveEdit() {
  const s = song.value
  const antes = await base()
  if (!s || !antes) return
  saving.value = true
  try {
    let g = corregida(antes, editLines.value.map(({ id: _, ...x }) => x), removedLines.value)
    if (!g.lines.length) { confirming.value = 'drop'; return }
    if (almacen) await almacen.guardar(g.clave, g)
    let uploaded = false
    if (server) {
      try {
        g = await subir(api, almacen, g)
        uploaded = true
      } catch (err) {
        if (!almacen) throw err
      }
    }
    lyrics.value = { ...aLyrics(g, lyrics.value?.offset || 0), key: lyrics.value?.key || g.clave }
    editing.value = false
    notify(server && !uploaded ? 'Letra corregida en este equipo; se subirá al servidor cuando se pueda.' : 'Letra corregida.')
  } catch (err: any) {
    notify(`No se pudo guardar la letra: ${err?.message || err}`, true)
  } finally {
    saving.value = false
  }
}
async function regenerate() {
  confirming.value = null
  editing.value = false
  language.value = lyrics.value?.generated?.language || ''
  await generate()
}
async function dropGenerated() {
  const s = song.value
  confirming.value = null
  if (!s) return
  try {
    if (server) await api.dropGeneratedLyrics(s.artist, s.title)
    if (almacen) await almacen.borrar(nameKey(s.artist, s.title))
    editing.value = false
    notify('Letra quitada.')
    load()
  } catch (err: any) {
    notify(`No se pudo quitar la letra: ${err?.message || err}`, true)
  }
}

// The line being sung: the last one that has started (a hair early, as it shows up on screen).
const current = computed(() => {
  const lines = lyrics.value?.synced
  if (!lines) return -1
  const t = player.time + 0.25 - offset.value
  let i = -1
  for (let j = 0; j < lines.length && lines[j].t <= t; j++) i = j
  return i
})
watch(current, async (i) => {
  await nextTick()
  const el = box.value?.querySelectorAll('.rp-lyrics-lines li')[Math.max(0, i)] as HTMLElement | undefined
  // The sung line in the middle of the window.
  if (el && box.value) box.value.scrollTo({ top: el.offsetTop - box.value.clientHeight / 2 + el.offsetHeight / 2, behavior: 'smooth' })
})
function seek(t: number) { if (player.duration) seekTo(Math.max(0, t) / player.duration) }
</script>
