<template>
  <section class="rp-page">
    <p v-if="error" class="rp-banner rp-banner-error">{{ error }}</p>
    <p v-else-if="!pl" class="rp-muted"><span class="rp-spin"></span> Cargando la lista…</p>
    <template v-else>
      <header class="rp-hero">
        <button class="rp-hero-cover" :disabled="coverBusy" :title="pl.cover ? 'Cambiar la carátula' : 'Poner una carátula'" @click="chooseCover">
          <ListCover class="rp-hero-pic" :picture="pl.cover" :covers="covers" :seed="`playlist:${pl.id}`" />
          <span class="rp-hero-cover-edit"><span v-if="coverBusy" class="rp-spin"></span><i v-else class="rp-i rp-i-edit" aria-hidden="true"></i>{{ pl.cover ? 'Cambiar la carátula' : 'Poner una carátula' }}</span>
        </button>
        <div class="rp-hero-text">
          <span class="rp-muted rp-small">Lista</span>
          <form v-if="renaming" class="rp-rename" @submit.prevent="rename">
            <input ref="nameInput" v-model="newName" class="rp-input rp-rename-input" maxlength="120" aria-label="Nombre de la lista" @keydown.esc="renaming = false" />
            <button class="rp-btn rp-small rp-primary" :disabled="!newName.trim()">Guardar</button>
            <button type="button" class="rp-btn rp-small" @click="renaming = false">Cancelar</button>
          </form>
          <h1 v-else class="rp-h1 rp-big" title="Cambiar el nombre" @dblclick="startRename">{{ pl.name }}</h1>
          <span class="rp-muted rp-small">
            {{ pl.songs.length }} {{ pl.songs.length === 1 ? 'canción' : 'canciones' }}<template v-if="total"> · {{ fmtLength(total) }}</template>
            · <span :title="pl.nd_error || ''">{{ pl.nd_error ? 'No se pudo pasar a Navidrome' : pl.in_navidrome ? 'También en Navidrome' : 'Pasando a Navidrome…' }}</span>
          </span>
          <span class="rp-muted rp-small rp-place-summary">{{ summary(rows.map((r) => of(r.song))) }}<template v-if="pl.download"> · <span :title="`«Descargar en ${where}» está activado: lo que tiene y lo que le añadas se descarga solo`">{{ missing ? 'descargando lo que falta' : `se descarga en ${where}` }}</span></template></span>
          <div class="rp-hero-actions">
            <button v-if="songs.length" class="rp-btn rp-primary rp-round-btn" title="Reproducir" @click="play(songs, null, false)">
              <i class="rp-i rp-i-play" aria-hidden="true"></i></button>
            <button v-if="songs.length" class="rp-act" title="Aleatorio" aria-label="Reproducir en orden aleatorio" @click="play(songs, null, true)"><i class="rp-i rp-i-shuffle" aria-hidden="true"></i></button>
            <OfflineButton :paths="cloudPaths" :list-id="pl.id" />
            <ActionMenu :items="menu" />
          </div>
        </div>
      </header>

      <div v-if="!pl.entries.length && !files" class="rp-empty">
        <span class="rp-empty-icon"><i class="rp-i rp-i-playlist" aria-hidden="true"></i></span>
        <p>Lista vacía. Añade canciones, discos o artistas con <strong>Añadir a lista</strong> desde
          <a href="#" @click.prevent="go({ v: 'search' })">Buscar</a> o desde sus páginas. Suena al momento, aunque no lo tengas descargado.</p>
      </div>

      <section v-if="rows.length || pl.songs.length" class="rp-section">
        <h2 class="rp-h2">Canciones</h2>
        <p v-if="pl.songs.length > rows.length" class="rp-muted rp-small">
          {{ pl.songs.length - rows.length }} sin descargar no se pueden escuchar aquí (sí en la web, el escritorio o el móvil).</p>
        <div v-if="rows.length > SEARCH_FROM" class="rp-songs-tools">
          <input v-model="songFilter" class="rp-search rp-search-small" type="search" placeholder="Buscar en la lista" aria-label="Buscar una canción en la lista"
                 @keydown.esc="songFilter = ''" />
          <small v-if="query.length" class="rp-muted">{{ found.length }} de {{ rows.length }}</small>
        </div>
        <p v-if="query.length && !found.length" class="rp-muted">Nada con «{{ songFilter.trim() }}» en esta lista.</p>
        <ol class="rp-tracks">
          <li v-for="r in shownRows" :key="r.song.key" :class="{ on: nowPlaying?.key === r.song.key, off: notOnYt(r.song) }" @dblclick="start(r.song)">
            <span v-if="notOnYt(r.song)" class="rp-tplay rp-tnum">{{ r.n }}</span>
            <button v-else class="rp-tplay" @click="start(r.song)"><span class="rp-tnum">{{ r.n }}</span><span class="rp-ticon"><i :class="['rp-i', nowPlaying?.key === r.song.key && player.playing ? 'rp-i-pause' : 'rp-i-play']" aria-hidden="true"></i></span></button>
            <span class="rp-tinfo"><span class="rp-ellipsis" @click="phone && start(r.song)">{{ r.song.title }}</span>
              <small class="rp-muted rp-ellipsis"><PlaceMark :place="of(r.song)" />{{ r.song.artist }}<template v-if="r.song.album"> · {{ r.song.album }}</template></small></span>
            <span class="rp-tright">
              <span v-if="notOnYt(r.song)" class="rp-badge" title="No está en YouTube Music: no se puede escuchar">No disponible</span>
              <button :class="['rp-mini', 'rp-like', { 'rp-hover': !isLiked(r.song), on: isLiked(r.song) }]" :title="isLiked(r.song) ? 'Quitar de Me gusta' : 'Me gusta'"
                      :aria-pressed="isLiked(r.song)" @click="toggleLike(r.song)"><i :class="['rp-i', isLiked(r.song) ? 'rp-i-heart-fill' : 'rp-i-heart']" aria-hidden="true"></i></button>
              <!-- to another list, or out of this one too (its tick) -->
              <SongToList :song="r.song" class="rp-hover" @changed="load" />
              <button class="rp-mini rp-hover" title="Quitar esta canción de la lista" @click="dropSong(r.item)"><i class="rp-i rp-i-close" aria-hidden="true"></i></button>
              <span class="rp-muted rp-small rp-tdur">{{ fmtTime(r.song.duration) }}</span>
              <button v-if="phone" class="rp-mini rp-tmore" aria-label="Más opciones" @click.stop="toggleRow"><i class="rp-i rp-i-more" aria-hidden="true"></i></button>
            </span>
          </li>
          <li v-if="found.length > shown" ref="end" class="rp-tracks-more rp-muted rp-small" aria-hidden="true"><span class="rp-spin"></span></li>
        </ol>
        <PlaceLegend :places="rows.map((r) => of(r.song))" />
      </section>

      <details v-if="pl.excluded.length" class="rp-section rp-excluded">
        <summary class="rp-muted">{{ pl.excluded.length }} {{ pl.excluded.length === 1 ? 'canción quitada' : 'canciones quitadas' }} a mano</summary>
        <ul>
          <li v-for="x in pl.excluded" :key="x.key"><span class="rp-ellipsis">{{ x.title || x.key }}</span>
            <button class="rp-btn rp-small" @click="include(x.key)">Volver a poner</button></li>
        </ul>
      </details>
    </template>

    <!-- what the list follows (albums and artists: what they bring changes), set up from the «⋯», not on the page: the page
         is its songs. A song added on its own, or a single of one song, is one more song among them. -->
    <div v-if="managing && pl" class="rp-modal" @click.self="managing = false">
      <div class="rp-dialog rp-catinfo" role="dialog" aria-label="Discos y artistas de la lista">
        <h2 class="rp-h2">Discos y artistas <small class="rp-muted">{{ followed.length }}</small></h2>
        <p class="rp-muted rp-small">Sus canciones están en la lista. Lo que saque un artista puede entrar solo.</p>
        <ol class="rp-entries rp-entries-sheet">
          <li v-for="(e, i) in followed" :key="e.id">
            <img v-if="e.cover" :src="e.cover" alt="" :class="['rp-entry-pic', { 'rp-round': e.kind === 'artist' }]" loading="lazy" />
            <span v-else class="rp-entry-pic rp-cover-none"><i class="rp-i rp-i-album" aria-hidden="true"></i></span>
            <span class="rp-entry-text">
              <a href="#" class="rp-ellipsis" @click.prevent="openEntry(e)"><strong>{{ e.title }}</strong></a>
              <small class="rp-muted rp-ellipsis">{{ KIND[e.kind] }}<template v-if="e.subtitle && e.kind !== 'artist'"> · {{ e.subtitle }}</template></small>
            </span>
            <span v-if="e.pending" class="rp-badge" title="No está en tu nube y ahora el catálogo no lo da">No disponible</span>
            <span v-else-if="pl.download && e.streamed" class="rp-badge rp-badge-wanted" title="Se está descargando o se descargará pronto">{{ entryState(e) }}</span>
            <label v-if="e.kind === 'artist'" class="rp-entry-new" title="Que entre también lo que saque después de añadirlo">
              <input type="checkbox" :checked="e.new_too" @change="setNewToo(e, ($event.target as HTMLInputElement).checked)" /> Añadir también lo que saque
            </label>
            <button v-if="e.kind === 'artist'" class="rp-btn rp-small" :aria-expanded="choosing === e.id" @click="chooseReleases(e)">
              Elegir discos<template v-if="e.skip_releases.length"> ({{ e.skip_releases.length }} fuera)</template>
            </button>
            <span class="rp-entry-actions">
              <button class="rp-mini" title="Mover arriba (sus canciones van antes)" :disabled="i === 0" @click="move(e, followed[i - 1])"><i class="rp-i rp-i-up" aria-hidden="true"></i></button>
              <button class="rp-mini" title="Mover abajo (sus canciones van después)" :disabled="i === followed.length - 1" @click="move(e, followed[i + 1])"><i class="rp-i rp-i-down" aria-hidden="true"></i></button>
              <button class="rp-mini" title="Quitar de la lista" @click="removeEntry(e)"><i class="rp-i rp-i-close" aria-hidden="true"></i></button>
            </span>
            <div v-if="choosing === e.id" class="rp-entry-releases">
              <p v-if="!artistReleases" class="rp-muted rp-small"><span class="rp-spin"></span> Cargando sus discos…</p>
              <p v-else-if="!artistReleases.length" class="rp-muted rp-small">El catálogo no da sus discos ahora mismo.</p>
              <template v-else>
                <p class="rp-muted rp-small">
                  Desmarca lo que no quieras en la lista.<template v-if="e.new_too"> Lo que saque a partir de ahora entrará solo.</template>
                </p>
                <ul>
                  <li v-for="r in artistReleases" :key="r.release_id">
                    <label class="rp-check">
                      <input type="checkbox" :checked="!e.skip_releases.includes(r.release_id)" @change="toggleRelease(e, r.release_id, ($event.target as HTMLInputElement).checked)" />
                      <img v-if="r.cover" :src="r.cover" alt="" loading="lazy" />
                      <span class="rp-ellipsis">{{ r.title }}</span>
                      <small class="rp-muted">{{ [fmtDate(r.date), kindLabel(r.kind), r.status === 'done' ? `en ${where}` : ''].filter(Boolean).join(' · ') }}</small>
                    </label>
                  </li>
                </ul>
              </template>
            </div>
          </li>
        </ol>
        <div class="rp-rules-actions"><button class="rp-btn rp-primary" @click="managing = false">Hecho</button></div>
      </div>
    </div>

    <div v-if="askDelete" class="rp-modal" @click.self="askDelete = false">
      <div class="rp-dialog" role="dialog" aria-label="Borrar lista">
        <h2 class="rp-h2">¿Borrar «{{ pl?.name }}»?</h2>
        <p>Se borra la lista (también en Navidrome). La música se queda en {{ where }}.</p>
        <div class="rp-rules-actions">
          <button class="rp-btn" @click="askDelete = false">Cancelar</button>
          <button class="rp-btn rp-primary" @click="remove">Borrar</button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import ActionMenu, { type MenuAction } from './ActionMenu.vue'
import ListCover from './ListCover.vue'
import { coversOf, pickPicture } from '../lib/listcover'
import OfflineButton, { keepList } from './OfflineButton.vue'
import PlaceMark, { usePlaces } from './PlaceMark.vue'
import PlaceLegend from './PlaceLegend.vue'
import { isPhone as phone, toggleRow } from '../lib/phone'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Playlist, PlaylistEntry, PlaylistSong, Release } from '../lib/api'
import { downloadState, fmtTime, isBusy, kindLabel, playlistSongs, fmtDate, type Song } from '../lib/library'
import { nowPlaying, play, player } from '../lib/player'
import { useStore } from '../lib/store'
import { useGrowing } from '../lib/growing'
import { notOnYt, ytMusic } from '../lib/ytmusic'
import { isLiked, toggleLike } from '../lib/mine'
import SongToList from './SongToList.vue'

const KIND = { song: 'Canción', release: 'Disco', artist: 'Artista', file: 'Archivo' }
const props = defineProps<{ id: number }>()
const { api, state, go, notify, refreshPlaylists, refreshDownloads, where, here, offline, memo, files: songFiles } = useStore()
const pl = ref<Playlist | null>(null)
const { of, summary } = usePlaces()
const error = ref('')
const renaming = ref(false)
const newName = ref('')
const nameInput = ref<HTMLInputElement>()
const askDelete = ref(false)
/** the dialog of its albums and artists (from the «⋯») */
const managing = ref(false)

// ---- its songs, in order: those of the cloud and (an app that can) those not downloaded, from YouTube Music ----
/** each song of the list with the server's row it comes from (to take it out) */
const rows = computed(() => {
  const stream = !!songFiles?.stream
  return (pl.value?.songs || []).flatMap((item) => playlistSongs([item], stream).map((song) => ({ item, song })))
})
const songs = computed<Song[]>(() => rows.value.map((r) => r.song))
/** a song looked for in a long list (a gym one of a thousand): by its title, artist or album, every word, without
 *  accents nor case; each keeps its number in the list, and playing one plays the whole list from it */
const SEARCH_FROM = 10
const songFilter = ref('')
const plain = (t: string) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const query = computed(() => plain(songFilter.value).split(/\s+/).filter(Boolean))
const found = computed(() => {
  const numbered = rows.value.map((r, i) => ({ ...r, n: i + 1 }))
  if (!query.value.length) return numbered
  return numbered.filter((r) => {
    const text = plain(`${r.song.title} ${r.song.artist} ${r.song.album || ''}`)
    return query.value.every((w) => text.includes(w))
  })
})
/** the rows drawn: the first ones, more as one scrolls (a list of a thousand songs opens at once) */
const { shown, end } = useGrowing()
const shownRows = computed(() => found.value.slice(0, shown.value))
/** plays the list from that song (one YouTube Music does not have, nothing) */
const start = (song: Song) => { if (!notOnYt(song)) play(songs.value, song) }
// the rows shown are looked for on YouTube Music: one it does not have says so before it is touched
// (the first ones: the rest, when their turn to play comes near)
let looking = 0
watch(shownRows, (rows) => { const n = ++looking; ytMusic()?.check(rows.slice(0, 30).map((r) => r.song), () => n === looking) }, { immediate: true })
onBeforeUnmount(() => { looking = -1 })
/** the songs of the cloud (what «Guardar en este equipo» keeps) */
const cloudPaths = computed(() => (pl.value?.songs || []).filter((s) => s.path && !s.stream).map((s) => s.path))
/** songs not in the cloud yet (with «Descargar» on: what is still to come down) */
const missing = computed(() => (pl.value?.songs || []).filter((s) => s.stream || !s.path).length)
const downloadBusy = ref(false)
/** «Descargar»: what the list has comes down to the cloud (and what is added later); off, it is only listened to. */
async function setDownload(on: boolean) {
  if (downloadBusy.value) return
  downloadBusy.value = true
  try {
    pl.value = await api.setPlaylistDownload(props.id, on)
    notify(on ? `«${pl.value.name}» se descarga en ${where}: lo que tiene y lo que le añadas.` : `«${pl.value.name}» ya no se descarga. Lo ya descargado se queda en ${where}; lo demás suena sin descargar.`)
    await Promise.all([refreshPlaylists(), refreshDownloads()])
  } catch (err: any) {
    notify(err?.status === 404 ? 'Tu servidor aún no sabe descargar una lista entera: actualízalo.' : err?.message || String(err), true)
  } finally { downloadBusy.value = false }
}
/** the header's «⋯»: keep it on the device, rename it, delete it */
const menu = computed<(MenuAction | 'sep')[]>(() => {
  const id = pl.value?.id || 0
  return [
    { label: `Descargar en ${where}`, note: pl.value?.download ? 'Lo que le falta y lo que le añadas se descarga solo.' : 'Descarga lo que le falta y lo que le añadas, para todos tus dispositivos.',
      icon: 'rp-i-cloud-down', checked: !!pl.value?.download, disabled: downloadBusy.value, run: () => setDownload(!pl.value?.download) },
    { label: `Guardar en ${here}`, note: `Guarda una copia de lo que ya está en ${where}, y de lo que se añada, para escucharlo sin conexión.`, icon: 'rp-i-save', if: !!offline && cloudPaths.value.length > 0,
      checked: !!offline?.isKept(id), run: () => keepList(offline!, id, cloudPaths.value, !offline!.isKept(id), notify, here) },
    { label: 'Discos y artistas', note: `${followed.value.length} en la lista: qué discos entran y si entra solo lo que saque un artista.`, icon: 'rp-i-artist',
      if: followed.value.length > 0, run: () => { managing.value = true } },
    { label: 'Cambiar nombre', icon: 'rp-i-edit', run: startRename },
    { label: pl.value?.cover ? 'Cambiar la carátula' : 'Poner una carátula', icon: 'rp-i-album', run: chooseCover },
    { label: 'Quitar la carátula', note: 'Vuelve a mostrar una mezcla de lo que tiene.', icon: 'rp-i-close', if: !!pl.value?.cover, run: () => setCover(null) },
    'sep',
    { label: 'Borrar lista', icon: 'rp-i-delete', danger: true, run: () => { askDelete.value = true } }
  ]
})
const total = computed(() => (pl.value?.songs || []).reduce((n, s) => n + (s.duration || 0), 0))
const files = computed(() => pl.value?.file_entries || 0)
/** what it has, for a mix (the server's own order: the same as outside); an older server, of the entries */
const covers = computed(() => pl.value?.covers || coversOf(pl.value?.entries || []))
/** its own picture: chosen from the device's images (made square and small), or taken away */
const coverBusy = ref(false)
async function chooseCover() {
  try {
    const picture = await pickPicture()
    if (picture) await setCover(picture)
  } catch (err: any) { notify(err?.message || String(err), true) }
}
async function setCover(picture: string | null) {
  coverBusy.value = true
  try {
    await act(() => api.setPlaylistCover(props.id, picture), picture ? 'Carátula puesta.' : 'Carátula quitada: se ve una mezcla de lo que tiene.')
  } finally { coverBusy.value = false }
}
const fmtLength = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.round(s / 60)} min`)

/** The list as it was last time shows at once (also without connection); the server's answer replaces it. */
const memoKey = `playlist:${props.id}`
async function load() {
  if (!pl.value && memo) memo.get<Playlist>(memoKey).then((kept) => { if (kept && !pl.value) pl.value = kept })
  try {
    pl.value = await api.playlist(props.id)
    error.value = ''
  } catch (err: any) {
    if (err?.status === 404) { error.value = 'Esta lista ya no existe.'; memo?.drop(memoKey) }
    // what was kept stays on screen (without connection, at the gym…)
    else if (!pl.value) error.value = `No se pudo cargar la lista: ${err?.message || err}`
  }
}
watch(pl, (v) => { if (v && !error.value) memo?.put(memoKey, v) })
async function act(fn: () => Promise<Playlist>, done?: string) {
  try {
    pl.value = await fn()
    if (done) notify(done)
    refreshPlaylists()
  } catch (err: any) { notify(err?.message || String(err), true) }
}
function startRename() {
  newName.value = pl.value?.name || ''
  renaming.value = true
  nextTick(() => nameInput.value?.select())
}
async function rename() {
  await act(() => api.renamePlaylist(props.id, newName.value.trim()))
  renaming.value = false
}
async function remove() {
  askDelete.value = false
  try {
    await api.deletePlaylist(props.id)
    await refreshPlaylists()
    notify('Lista borrada.')
    go({ v: 'home' })
  } catch (err: any) { notify(err?.message || String(err), true) }
}
/** how many of the list's songs each entry brings */
const brought = computed(() => {
  const n = new Map<number, number>()
  for (const s of pl.value?.songs || []) n.set(s.item_id, (n.get(s.item_id) || 0) + 1)
  return n
})
/** A release that brings one song (a single, added from a search): one more song, not an album to keep up with. */
const single = (e: PlaylistEntry) => e.kind === 'release' && brought.value.get(e.id) === 1
/** the albums and artists of the list (a song added on its own, or a single, is listed only among the songs) */
const followed = computed(() => (pl.value?.entries || []).filter((e) => (e.kind === 'release' && !single(e)) || e.kind === 'artist'))
watch(() => followed.value.length, (n) => { if (!n) managing.value = false })
/** An album or artist changes places with the one next to it (the songs and files in between stay where they are). */
function move(e: PlaylistEntry, other: PlaylistEntry | undefined) {
  if (!other) return
  const ids = pl.value!.entries.map((x) => x.id)
  const a = ids.indexOf(e.id), b = ids.indexOf(other.id)
  if (a < 0 || b < 0) return
  ;[ids[a], ids[b]] = [ids[b], ids[a]]
  act(() => api.reorder(props.id, ids))
}
const removeEntry = (e: PlaylistEntry) => act(() => api.removeFromPlaylist(props.id, e.id), `Quitado: ${e.title}.`)
const setNewToo = (e: PlaylistEntry, on: boolean) => act(() => api.changeItem(props.id, e.id, { new_too: on }))

/** An artist's releases (their albums, EPs and singles, and what of theirs is in the cloud), to leave some out. */
const choosing = ref<number | null>(null)
const artistReleases = ref<Release[] | null>(null)
async function chooseReleases(e: PlaylistEntry) {
  if (choosing.value === e.id) { choosing.value = null; return }
  choosing.value = e.id
  artistReleases.value = null
  try {
    const page = await api.artist(e.deezer_id, true)
    artistReleases.value = page.releases.filter((r) => r.status === 'done' || ['album', 'ep', 'single'].includes(r.kind))
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''))
  } catch (err: any) { notify(err?.message || String(err), true); choosing.value = null }
}
function toggleRelease(e: PlaylistEntry, releaseId: number, keep: boolean) {
  const skip = new Set(e.skip_releases)
  if (keep) skip.delete(releaseId)
  else skip.add(releaseId)
  act(() => api.changeItem(props.id, e.id, { skip_releases: [...skip] }))
}
const include = (key: string) => act(() => api.include(props.id, key))
/** A song added on its own (or a file of an old folder playlist) leaves with its entry; one that came
 * with a release or an artist is left out. */
function dropSong(s: PlaylistSong) {
  const entry = pl.value!.entries.find((e) => e.id === s.item_id)
  if (!entry) act(() => api.removeFromPlaylist(props.id, s.item_id), `Quitada: ${s.title}.`)
  else if (entry.kind === 'song' || single(entry)) removeEntry(entry)
  else act(() => api.exclude(props.id, s.key, `${s.title} · ${s.artist}`), `Quitada: ${s.title}.`)
}
function openEntry(e: PlaylistEntry) {
  if (e.kind === 'artist') go({ v: 'artist', id: e.deezer_id })
  else if (e.release_id) go({ v: 'release', id: e.release_id })
}

// ---- a list that downloads (its «Descargar»): what is still on its way ----
/** The download that brings an entry: the song on its own, or the album it is on. */
function downloadOf(e: PlaylistEntry): Release | undefined {
  const active = state.downloads.active
  if (e.kind === 'song') {
    return active.find((r) => r.release_id === -e.deezer_id || r.track_id === e.deezer_id) || active.find((r) => !!e.release_id && r.release_id === e.release_id)
  }
  if (e.kind === 'release') return active.find((r) => r.release_id === e.deezer_id)
  return undefined
}
function entryState(e: PlaylistEntry) {
  const dl = downloadOf(e)
  return (dl && downloadState(dl).text) || 'por descargar'
}
// While what it needs is being downloaded, the songs arrive: reload as the downloads move.
const counts = computed(() => JSON.stringify(state.follows.map((f) => f.counts)))
watch(counts, () => { if (pl.value?.download && (missing.value || isBusy(state.follows))) load() })
const arriving = computed(() => state.downloads.active.map((r) => r.release_id).join())
watch(arriving, () => { if (pl.value?.download && missing.value) load() })
onMounted(load)
</script>
