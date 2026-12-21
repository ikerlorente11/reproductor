<template>
  <section class="rp-page">
    <p v-if="error" class="rp-banner rp-banner-error">{{ error }}</p>
    <p v-else-if="!album" class="rp-muted"><span class="rp-spin"></span> Cargando el disco…</p>
    <template v-else>
      <header class="rp-hero">
        <img v-if="album.cover" :src="album.cover" alt="" class="rp-hero-pic" />
        <span v-else class="rp-hero-pic rp-cover-none"><i class="rp-i rp-i-album" aria-hidden="true"></i></span>
        <div class="rp-hero-text">
          <span class="rp-muted rp-small">{{ kindLabel(album.kind) }}</span>
          <h1 class="rp-h1 rp-big">{{ album.title }}</h1>
          <span class="rp-small">
            <a v-if="album.artist_id" href="#" @click.prevent="go({ v: 'artist', id: album.artist_id })"><strong>{{ album.artist_name }}</strong></a>
            <span class="rp-muted"> · {{ fmtDate(album.date) }} · {{ album.songs.length }} {{ album.songs.length === 1 ? 'canción' : 'canciones' }}<template v-if="total"> · {{ fmtLength(total) }}</template></span>
          </span>
          <span class="rp-muted rp-small rp-place-summary">{{ summary(album.songs.map(ofHit)) }}</span>
          <div class="rp-hero-actions">
            <button v-if="playable.length" class="rp-btn rp-primary rp-round-btn" title="Reproducir" @click="play(playable, null, false)"><i class="rp-i rp-i-play" aria-hidden="true"></i></button>
            <button v-if="playable.length" class="rp-act" title="Aleatorio" aria-label="Reproducir en orden aleatorio" @click="play(playable, null, true)"><i class="rp-i rp-i-shuffle" aria-hidden="true"></i></button>
            <!-- saving: in one's library, without downloading it -->
            <button :class="['rp-btn', 'rp-state', { on: saved }]" :title="saved ? 'Guardado en tu biblioteca. Pulsa para quitarlo' : 'Guardar en tu biblioteca, sin descargarlo'"
                    @click="toggleSave">{{ saved ? 'Guardado' : 'Guardar' }}</button>
            <!-- to the cloud (a cloud on it), not the copy on this device (OfflineButton's round arrow) -->
            <!-- on a phone only its icon (a round button): with its words the row did not fit and ▶ went to a line of its own -->
            <button v-if="canDownload" class="rp-btn rp-primary rp-hero-dl" :disabled="busy" :title="missing === album.songs.length ? `Descargar el disco a ${where}` : `Descargar a ${where} las ${missing} canciones que faltan`"
                    :aria-label="missing === album.songs.length ? `Descargar el disco a ${where}` : `Descargar a ${where} las ${missing} canciones que faltan`" @click="download">
              <span v-if="busy" class="rp-spin"></span><i v-else class="rp-i rp-i-cloud-down" aria-hidden="true"></i><span class="rp-hero-dl-text"> Descargar{{ missing === album.songs.length ? '' : ` ${missing} que faltan` }}</span>
            </button>
            <!-- this device's: also what is not in the cloud yet (it comes down to it and is copied here by itself) -->
            <OfflineButton :paths="songs.map((s) => s.path)" :wanted="{ k: 'album', id: album.id }" :missing="canDownload ? missing : 0"
                           :coming="comingSongs" @want="saveHere" />
            <span v-if="badge" :class="['rp-badge', 'rp-badge-big', `rp-badge-${album.mine!.status}`]" :title="label.hint">{{ label.text }}</span>
            <AddToPlaylist kind="release" :id="album.id" :followed="album.followed" />
            <CatalogInfo kind="release" :id="album.id" :name="album.title" />
            <ActionMenu :items="[
              { label: 'Siguiente en la cola', note: 'Que suene después de la canción actual', icon: 'rp-i-queue', if: playable.length > 0,
                run: () => { playNext(playable); notify('Sonará a continuación.') } },
              { label: 'No descargar', note: 'Aunque descargues al artista', icon: 'rp-i-close', if: album.mine?.status === 'wanted' && album.followed, run: skip },
              'sep',
              { label: 'Borrar', note: `Lo que hay de este disco en ${where}`, icon: 'rp-i-delete', danger: true, if: songs.length > 0, run: removeAlbum }
            ]" />
          </div>
          <span v-if="label.hint && badge" class="rp-muted rp-small">{{ label.hint }}</span>
          <span v-if="album.mine?.result?.failed" class="rp-muted rp-small">{{ album.mine.result.failed }} {{ album.mine.result.failed === 1 ? 'canción no se pudo descargar' : 'canciones no se pudieron descargar' }}.</span>
        </div>
      </header>
      <TrackList :hits="album.songs" @changed="load" />
    </template>
  </section>
</template>

<script setup lang="ts">
import { isSaved, toggleSaved } from '../lib/saved'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { AlbumPage } from '../lib/api'
import { heldSongs, kindLabel, playableSongs, statusLabel, fmtDate } from '../lib/library'
import { play, playNext } from '../lib/player'
import { useStore } from '../lib/store'
import ActionMenu from './ActionMenu.vue'
import AddToPlaylist from './AddToPlaylist.vue'
import CatalogInfo from './CatalogInfo.vue'
import OfflineButton from './OfflineButton.vue'
import TrackList from './TrackList.vue'
import { usePlaces } from './PlaceMark.vue'

/** Any release of the catalogue: mine (downloaded, on its way, left out) or not; each song with what I have. */
const props = defineProps<{ id: number }>()
const { api, state, go, notify, refreshFollows, refreshDownloads, remove, where, here, files, offline } = useStore()
const { ofHit, summary } = usePlaces()
const album = ref<AlbumPage | null>(null)
const error = ref('')
const busy = ref(false)

const songs = computed(() => heldSongs(album.value?.songs || []))
// ---- saving: in one's library, without downloading it (saved.ts) ----
const saved = computed(() => !!album.value && isSaved('album', album.value.id))
function toggleSave() {
  const a = album.value
  if (!a) return
  const on = toggleSaved('album', a.id, { name: a.title, note: a.artist_name, picture: a.cover })
  notify(on ? `«${a.title}» está en tu biblioteca.` : `«${a.title}» ya no está en tu biblioteca.`)
}
/** what ▶ plays: what one has, and (an app that can) the rest straight from YouTube Music */
const playable = computed(() => playableSongs(album.value?.songs || [], !!files?.stream))
const total = computed(() => (album.value?.songs || []).reduce((s, t) => s + t.duration, 0))
const missing = computed(() => (album.value?.songs || []).filter((t) => !t.have).length)
const canDownload = computed(() => !!album.value && missing.value > 0 && !['wanted', 'downloading'].includes(album.value.mine?.status || ''))
const badge = computed(() => !!album.value?.mine && album.value.mine.status !== 'done')
const label = computed(() => statusLabel(album.value?.mine || { status: 'wanted', reason: '' } as any))
const fmtLength = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.round(s / 60)} min`)

async function load() {
  try {
    album.value = await api.album(props.id)
    error.value = ''
  } catch (err: any) {
    error.value = err?.status === 404 ? 'Deezer no tiene este disco.' : `No se pudo cargar el disco: ${err?.message || err}`
  }
}
async function download() {
  busy.value = true
  try {
    const whole = album.value?.mine?.status !== 'done'
    await api.choose(props.id, 'download')
    notify(whole ? `Descargando «${album.value?.title}» a ${where}.` : `Descargando lo que falta de «${album.value?.title}» a ${where}.`)
    await Promise.all([load(), refreshFollows()])
  } catch (err: any) { notify(err?.message || String(err), true) } finally { busy.value = false }
}
/** «Guardar en este equipo» of what is not in the cloud: the cloud downloads it, and once there it is copied here. */
async function saveHere() {
  const a = album.value
  if (!a || !offline) return
  busy.value = true
  try {
    await api.choose(props.id, 'download')
    offline.want({ k: 'album', id: a.id })
    notify(`Bajando «${a.title}» a ${where}: se guardará en ${here} en cuanto llegue.`)
    offline.download(songs.value.map((s) => s.path)).catch(() => {})   // what is in the cloud already, now
    await Promise.all([load(), refreshFollows(), refreshDownloads()])
  } catch (err: any) { notify(err?.message || String(err), true) } finally { busy.value = false }
}
async function removeAlbum() {
  const a = album.value
  if (!a) return
  if (await remove({ title: `¿Borrar «${a.title}»?`, paths: a.songs.map((t) => t.file?.path) })) await load()
}
async function skip() {
  try { await api.choose(props.id, 'skip'); await Promise.all([load(), refreshFollows()]) } catch (err: any) { notify(err?.message || String(err), true) }
}

// While something of it is on its way, look again every few seconds.
let timer: any = null
const comingSongs = computed(() => (album.value?.songs || []).filter((t) => t.have === 'coming').length)
const coming = computed(() => ['wanted', 'downloading'].includes(album.value?.mine?.status || '') || (album.value?.songs || []).some((t) => t.have === 'coming'))
watch(coming, (on) => {
  clearInterval(timer)
  if (on) timer = setInterval(() => { if (document.visibilityState === 'visible') load() }, 8000)
}, { immediate: true })
const counts = computed(() => JSON.stringify(state.follows.find((f) => f.artist_id === album.value?.artist_id)?.counts || null))
watch(counts, () => { if (coming.value) load() })
onMounted(load)
onBeforeUnmount(() => clearInterval(timer))
</script>
