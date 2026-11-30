<template>
  <section class="rp-page">
    <p v-if="error" class="rp-banner rp-banner-error">{{ error }}</p>
    <p v-else-if="!list" class="rp-muted"><span class="rp-spin"></span> Cargando la lista…</p>
    <template v-else>
      <header class="rp-hero">
        <img v-if="list.cover" :src="list.cover" alt="" class="rp-hero-pic" />
        <span v-else class="rp-hero-pic rp-cover-none"><i class="rp-i rp-i-playlist" aria-hidden="true"></i></span>
        <div class="rp-hero-text">
          <span class="rp-muted rp-small">Lista de Deezer<template v-if="list.owner"> · de {{ list.owner }}</template></span>
          <h1 class="rp-h1 rp-big">{{ list.title }}</h1>
          <span class="rp-muted rp-small">{{ list.songs.length }} {{ list.songs.length === 1 ? 'canción' : 'canciones' }}</span>
          <span class="rp-muted rp-small rp-place-summary">{{ summary(list.songs.map(ofHit)) }}</span>
          <div class="rp-hero-actions">
            <button v-if="songs.length" class="rp-btn rp-primary rp-round-btn" :title="files?.stream ? 'Reproducir' : 'Reproducir lo que tienes'" @click="play(songs, null, false)"><i class="rp-i rp-i-play" aria-hidden="true"></i></button>
            <button v-if="songs.length" class="rp-act" title="Aleatorio" aria-label="Reproducir en orden aleatorio" @click="play(songs, null, true)"><i class="rp-i rp-i-shuffle" aria-hidden="true"></i></button>
            <button :class="['rp-btn', 'rp-state', { on: saved }]" :title="saved ? 'Guardada en tu biblioteca. Pulsa para quitarla' : 'Guardar en tu biblioteca, sin descargarla'"
                    @click="toggleSave">{{ saved ? 'Guardada' : 'Guardar' }}</button>
            <button v-if="missing" class="rp-btn rp-primary" :disabled="busy" :title="`Descargar a ${where} las canciones que te faltan (solo esas, no a sus artistas)`" @click="downloadAll">
              <span v-if="busy" class="rp-spin"></span><i v-else class="rp-i rp-i-cloud-down" aria-hidden="true"></i> Descargar las que faltan ({{ missing }})
            </button>
            <!-- without a server: its songs into a list of this device -->
            <AddToDeviceList v-if="api.pocket" :songs="songs" what="sus canciones" />
            <button v-else class="rp-act" :disabled="saving" title="Copiar a una lista tuya para poder cambiarla (suena entera; no se descarga hasta que lo actives)" aria-label="Copiar a una lista tuya" @click="save">
              <span v-if="saving" class="rp-spin"></span><i v-else class="rp-i rp-i-add-list" aria-hidden="true"></i>
            </button>
          </div>
          <p v-if="list.description" class="rp-muted rp-small rp-desc">{{ list.description }}</p>
        </div>
      </header>
      <TrackList :hits="list.songs" show-artist show-album @changed="load" />
    </template>
  </section>
</template>

<script setup lang="ts">
import { isSaved, toggleSaved } from '../lib/saved'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { DeezerPlaylistPage } from '../lib/api'
import { playableSongs } from '../lib/library'
import { play } from '../lib/player'
import { useStore } from '../lib/store'
import TrackList from './TrackList.vue'
import AddToDeviceList from './AddToDeviceList.vue'
import { usePlaces } from './PlaceMark.vue'

/** A public Deezer playlist: play what I have of it, download the rest, keep it as a list of mine. */
const props = defineProps<{ id: number }>()
const { api, go, notify, refreshPlaylists, files, where } = useStore()
const { ofHit, summary } = usePlaces()
const list = ref<DeezerPlaylistPage | null>(null)
const error = ref('')
const busy = ref(false)
const saving = ref(false)

/** what ▶ plays: what one has, and (an app that can) the rest straight from YouTube Music */
const songs = computed(() => playableSongs(list.value?.songs || [], !!files?.stream))
const held = computed(() => (list.value?.songs || []).filter((t) => t.have === 'done').length)
// ---- saving: in one's library, without downloading it (saved.ts) ----
const saved = computed(() => !!list.value && isSaved('dzlist', props.id))
function toggleSave() {
  const l = list.value
  if (!l) return
  const on = toggleSaved('dzlist', props.id, { name: l.title, note: `${l.songs.length} canciones`, picture: l.cover })
  notify(on ? `«${l.title}» está en tu biblioteca.` : `«${l.title}» ya no está en tu biblioteca.`)
}
const coming = computed(() => (list.value?.songs || []).filter((t) => t.have === 'coming').length)
const missing = computed(() => (list.value?.songs || []).filter((t) => !t.have).length)

async function load() {
  try {
    list.value = await api.deezerPlaylist(props.id)
    error.value = ''
  } catch (err: any) {
    error.value = err?.status === 404 ? 'Esta lista no existe o es privada.' : `No se pudo cargar la lista: ${err?.message || err}`
  }
}
async function downloadAll() {
  busy.value = true
  try {
    const { asked } = await api.downloadDeezerPlaylist(props.id)
    notify(`Descargando ${asked} ${asked === 1 ? 'canción' : 'canciones'} a ${where}.`)
    await load()
  } catch (err: any) { notify(err?.message || String(err), true) } finally { busy.value = false }
}
async function save() {
  saving.value = true
  try {
    const mine = await api.saveDeezerPlaylist(props.id)
    await refreshPlaylists()
    notify(`Copiada a «${mine.name}». Para descargarla, activa «Descargar en ${where}» en su menú «⋯».`)
    go({ v: 'playlist', id: mine.id })
  } catch (err: any) { notify(err?.message || String(err), true) } finally { saving.value = false }
}

let timer: any = null
watch(coming, (n) => {
  clearInterval(timer)
  if (n) timer = setInterval(() => { if (document.visibilityState === 'visible') load() }, 8000)
})
onMounted(load)
onBeforeUnmount(() => clearInterval(timer))
</script>
