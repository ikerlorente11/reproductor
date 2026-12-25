<template>
  <div class="rp-tracklist">
  <div v-if="held.length > 1 && !selecting" class="rp-tracks-tools">
    <button class="rp-btn rp-small" title="Elegir varias canciones para borrarlas a la vez" @click="selecting = true">Seleccionar</button>
  </div>
  <ol :class="['rp-tracks', { 'rp-selecting': selecting }]">
    <li v-for="(t, i) in hits" :key="t.id" :class="{ on: playingId === t.id && !selecting, off: !songOf(t), sel: picked.has(t.id) }"
        @dblclick="!selecting && playHit(t)" @click="selecting && t.have === 'done' && pick(t, i, $event)">
      <span v-if="selecting" class="rp-tplay rp-tcheck">
        <input v-if="t.have === 'done'" type="checkbox" :checked="picked.has(t.id)" :aria-label="`Seleccionar «${t.title}»`" @click.stop="pick(t, i, $event)" />
        <span v-else class="rp-tnum">{{ i + 1 }}</span>
      </span>
      <button v-else-if="songOf(t)" class="rp-tplay" :title="playingId === t.id && player.playing ? 'Pausar' : 'Reproducir'" @click="playHit(t)">
        <span class="rp-tnum">{{ i + 1 }}</span><span class="rp-ticon"><i :class="['rp-i', playingId === t.id && player.playing ? 'rp-i-pause' : 'rp-i-play']" aria-hidden="true"></i></span>
      </button>
      <span v-else class="rp-tplay rp-tnum">{{ i + 1 }}</span>
      <span class="rp-tinfo">
        <span class="rp-ellipsis" @click="phone && !selecting && playHit(t)"><PlaceMark v-if="!showArtist && !showAlbum" :place="ofHit(t)" class="rp-place-inline" />{{ t.title }}</span>
        <small v-if="showArtist || showAlbum" class="rp-muted rp-ellipsis">
          <PlaceMark :place="ofHit(t)" />
          <a v-if="showArtist && t.artist_id" href="#" @click.prevent="go({ v: 'artist', id: t.artist_id })">{{ t.artist_name }}</a>
          <template v-if="showArtist && showAlbum && t.album_title"> · </template>
          <a v-if="showAlbum && t.album_id" href="#" @click.prevent="go({ v: 'release', id: t.album_id })">{{ t.album_title }}</a>
        </small>
      </span>
      <span v-if="!selecting" class="rp-tright">
        <span v-if="absent(t)" class="rp-badge" title="No está en YouTube Music: no se puede escuchar">No disponible</span>
        <span v-if="t.have === 'coming'" class="rp-badge rp-badge-wanted rp-badge-progress" :title="comingText(t)">
          <i v-if="comingPct(t) !== null" :style="{ width: comingPct(t) + '%' }"></i><span>{{ comingText(t) }}</span></span>
        <!-- with the row's other actions (on a phone behind «⋯»): always shown, a touch downloaded it by mistake -->
        <button v-else-if="!t.have && t.id > 0 && !absent(t)" class="rp-mini rp-hover" :title="downloadTitle" :aria-label="downloadTitle" :disabled="busy.has(t.id)" @click="download(t)">
          <span v-if="busy.has(t.id)" class="rp-spin"></span><template v-else><i :class="['rp-i', cloud ? 'rp-i-cloud-down' : 'rp-i-download']" aria-hidden="true"></i></template>
        </button>
        <!-- this device's (an app with a server): one touch, even if it is not in the cloud yet (it comes down to it and is
             copied here by itself) -->
        <button v-if="canKeep(t)" class="rp-mini rp-hover" :title="keepTitle(t)" :aria-label="keepTitle(t)" :disabled="busy.has(t.id)" @click="keepHere(t)">
          <i class="rp-i rp-i-save" aria-hidden="true"></i>
        </button>
        <button v-if="songOf(t)" :class="['rp-mini', 'rp-like', { 'rp-hover': !isLiked(songOf(t)), on: isLiked(songOf(t)) }]"
                :title="isLiked(songOf(t)) ? 'Quitar de Me gusta' : 'Me gusta'" :aria-pressed="isLiked(songOf(t))" @click="toggleLike(songOf(t)!)">
          <i :class="['rp-i', isLiked(songOf(t)) ? 'rp-i-heart-fill' : 'rp-i-heart']" aria-hidden="true"></i></button>
        <SongToList v-if="t.id < 0 && songOf(t)" :song="songOf(t)!" class="rp-hover" />
        <AddToPlaylist v-else-if="t.id > 0" kind="song" :id="t.id" :songs="playableSongs([t], true)" small class="rp-hover" @added="!t.have && emit('changed')" />
        <button v-if="t.have === 'done' && t.file" class="rp-mini rp-hover rp-mini-danger" :title="`Borrar esta canción de ${where}`" aria-label="Borrar esta canción" @click="removeSong(t)">
          <i class="rp-i rp-i-delete" aria-hidden="true"></i>
        </button>
        <span v-if="showDate" class="rp-muted rp-small rp-tdate">{{ fmtDate((t as any).date) }}</span>
        <span class="rp-muted rp-small rp-tdur">{{ fmtTime(t.duration) }}</span>
        <button v-if="phone" class="rp-mini rp-tmore" aria-label="Más opciones" @click.stop="toggleRow"><i class="rp-i rp-i-more" aria-hidden="true"></i></button>
      </span>
      <span v-else class="rp-tright"><span class="rp-muted rp-small rp-tdur">{{ fmtTime(t.duration) }}</span></span>
    </li>
  </ol>
  <PlaceLegend v-if="!selecting" :places="hits.map(ofHit)" />
  <SelectionBar v-if="selecting" :count="picked.size" :total="held.length" :label="picked.size === 1 ? 'canción seleccionada' : 'canciones seleccionadas'"
                @all="held.forEach((t) => picked.add(t.id))" @none="picked.clear()" @cancel="stopSelecting" @delete="removePicked" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import type { Release, TrackHit } from '../lib/api'
import { downloadState, fmtDate, fmtTime, heldSongs, playableSongs, toListen, type Song } from '../lib/library'
import { nowPlaying, play, player } from '../lib/player'
import { useStore } from '../lib/store'
import AddToPlaylist from './AddToPlaylist.vue'
import SongToList from './SongToList.vue'
import { notOnYt, ytMusic } from '../lib/ytmusic'
import { isLiked, toggleLike } from '../lib/mine'
import { isPhone as phone, toggleRow } from '../lib/phone'
import SelectionBar from './SelectionBar.vue'
import PlaceMark, { usePlaces } from './PlaceMark.vue'
import PlaceLegend from './PlaceLegend.vue'

/** Songs of the catalogue (an album, a Deezer playlist, search results), each with what I have of it. */
const props = withDefaults(defineProps<{ hits: TrackHit[]; showArtist?: boolean; showAlbum?: boolean; showDate?: boolean }>(), { showArtist: false, showAlbum: false, showDate: false })
const emit = defineEmits<{ changed: [] }>()
const { api, state, go, notify, refreshFollows, refreshDownloads, remove, where, offline, files, cloud, here } = useStore()
const { ofHit } = usePlaces()
/** where «bajar» takes a song: the server's cloud (it plays on every device), or this device (no server) */
const downloadTitle = cloud ? `Descargar a ${cloud}: sonará en todos tus dispositivos` : `Descargar a ${here || where}: sonará sin conexión`
const busy = reactive(new Set<number>())

// ---- choosing several songs to delete them at once (shift-click takes the stretch in between) ----
const held = computed(() => props.hits.filter((t) => t.have === 'done' && t.file))
const selecting = ref(false)
const picked = reactive(new Set<number>())
let lastPicked = -1
function pick(t: TrackHit, i: number, e: MouseEvent) {
  const on = !picked.has(t.id)
  if (e.shiftKey && lastPicked >= 0) {
    const [a, b] = lastPicked < i ? [lastPicked, i] : [i, lastPicked]
    props.hits.slice(a, b + 1).forEach((h) => { if (h.have === 'done' && h.file) on ? picked.add(h.id) : picked.delete(h.id) })
  } else if (on) picked.add(t.id)
  else picked.delete(t.id)
  lastPicked = i
}
function stopSelecting() {
  selecting.value = false
  picked.clear()
  lastPicked = -1
}
async function removePicked() {
  const chosen = held.value.filter((t) => picked.has(t.id))
  const title = chosen.length === 1 ? `¿Borrar «${chosen[0].title}»?` : `¿Borrar estas ${chosen.length} canciones?`
  if (await remove({ title, paths: chosen.map((t) => t.file?.path) })) {
    stopSelecting()
    emit('changed')
  }
}

// ---- songs on their way: how far their download is (the song alone, or the album it is on) ----
function downloadOf(t: TrackHit): Release | undefined {
  const active = state.downloads.active
  return active.find((r) => r.release_id === -t.id || r.track_id === t.id) || active.find((r) => !!t.album_id && r.release_id === t.album_id)
}
const comingPct = (t: TrackHit) => { const r = downloadOf(t); return r ? downloadState(r).pct : null }
const comingText = (t: TrackHit) => { const r = downloadOf(t); return (r && downloadState(r).text) || 'descargándose' }
// One of them finished (it left the downloads on their way): the list asks again what I have.
const arriving = computed(() => props.hits.filter((t) => t.have === 'coming').map((t) => downloadOf(t)?.release_id ?? 'x').join())
watch(arriving, (now, before) => { if (before && now !== before) emit('changed') })

/** the app plays the songs one does not have too, from YouTube Music (Files.stream) */
const streams = computed(() => !!files?.stream)
// each in its place: the one one has, or (an app that can) the one to listen to
// (what YouTube Music does not have, once it is known, is not one of them)
const songs = computed(() => playableSongs(props.hits, streams.value).filter((s) => !notOnYt(s)))
const absent = (t: TrackHit) => t.have !== 'done' && streams.value && notOnYt(toListen(t))
// the songs to listen to that the page shows are got ready beforehand (found, their first piece fetched): they sound at once
let shown = true
onBeforeUnmount(() => { shown = false })
watch(() => props.hits, async (hits) => {
  const wanted = playableSongs(hits, streams.value).filter((s) => s.stream)
  if (!wanted.length) return
  const yt = ytMusic()
  if (!yt) { files?.prepare?.(wanted); return }
  // the first ones looked for on YouTube Music (the rest, when their turn to play comes near) and got ready, a few at a time
  const here = () => shown && props.hits === hits
  for (let i = 0; i < Math.min(wanted.length, 30) && here(); i += 5) {
    const some = wanted.slice(i, i + 5)
    await yt.check(some, here)
    const found = some.flatMap((s) => { const videos = yt.known(s.stream!); return videos?.length ? [{ ...s, stream: { ...s.stream!, videos } }] : [] })
    if (here() && found.length) files?.prepare?.(found)
  }
}, { immediate: true })
/** the row of each song: by Deezer's id, or (one only YouTube Music has) the one in its key */
const rowId = (s: Song) => s.trackId ?? Number(s.key.replace(/^yt:/, ''))
const byRow = computed(() => new Map(songs.value.map((s) => [rowId(s), s])))
const playingId = computed(() => { const s = songs.value.find((x) => x.key === nowPlaying.value?.key); return s ? rowId(s) : null })

/** the song a row plays (the one one has, or the one to listen to): what «Me gusta» keeps */
const songOf = (t: TrackHit) => byRow.value.get(t.id)
function playHit(t: TrackHit) {
  const song = songOf(t)
  if (song) play(songs.value, song)
}
async function removeSong(t: TrackHit) {
  if (await remove({ title: `¿Borrar «${t.title}»?`, paths: [t.file?.path] })) emit('changed')
}
// ---- «Guardar en este equipo», song by song (an app connected to a server) ----
const keeps = computed(() => !!offline && !!cloud)
watch(held, (list) => { if (keeps.value) offline!.check(list.map((t) => t.file!.path)).catch(() => {}) }, { immediate: true })
/** not on this device yet: in the cloud (copied now) or not had at all (downloaded to the cloud, then copied) */
const canKeep = (t: TrackHit) => keeps.value && t.id > 0 && !absent(t) && ((t.have === 'done' && !!t.file && !offline!.has(t.file.path) && !offline!.state.queued.has(t.file.path)) || !t.have)
const keepTitle = (t: TrackHit) => (t.have ? `Guardar en ${here}: sonará sin conexión`
  : `Guardar en ${here}: se baja a ${cloud} y se copia aquí sola en cuanto llegue`)
async function keepHere(t: TrackHit) {
  if (t.have === 'done' && t.file) {
    try { await offline!.download([t.file.path]); notify(`Guardando «${t.title}» en ${here}.`) } catch (err: any) { notify(err?.message || String(err), true) }
    return
  }
  busy.add(t.id)
  try {
    await api.downloadSong(t.id)
    offline!.want({ k: 'song', id: t.id })
    notify(`Bajando «${t.title}» a ${cloud}: se guardará en ${here} en cuanto llegue.`)
    emit('changed')
    refreshFollows()
    refreshDownloads()
  } catch (err: any) {
    notify(err?.message || String(err), true)
  } finally {
    busy.delete(t.id)
  }
}
async function download(t: TrackHit) {
  busy.add(t.id)
  try {
    await api.downloadSong(t.id)
    notify(`Descargando «${t.title}» a ${cloud || here || where}.`)
    emit('changed')
    refreshFollows()
    refreshDownloads()
  } catch (err: any) {
    notify(err?.message || String(err), true)
  } finally {
    busy.delete(t.id)
  }
}
</script>
