<template>
  <section :class="['rp-page', 'rp-searchpage', { 'rp-search-rest': rest }]">
    <div class="rp-search-top">
      <h1 class="rp-h1 rp-search-title">Buscar</h1>
      <SearchBox ref="box" v-model="query" placeholder="Artistas, canciones, discos o listas" @enter="enter" @focus="onFocus" @blur="onBlur" />
    </div>
    <nav v-if="query.trim()" class="rp-tabs rp-search-tabs" role="tablist">
      <button v-for="t in TABS" :key="t.value" role="tab" :aria-selected="tab === t.value" :class="['rp-chip', { on: tab === t.value }]"
              @click="setTab(tab === t.value && t.value !== 'all' ? 'all' : t.value)">{{ t.label }}</button>
    </nav>
    <p v-if="error" class="rp-banner rp-banner-error">{{ error }}</p>
    <p v-else-if="busy && !count" class="rp-muted"><span class="rp-spin"></span> Buscando…</p>
    <p v-else-if="query.trim() && searched && !count" class="rp-muted">Nada con «{{ query.trim() }}» en el catálogo.</p>
    <template v-else-if="!query.trim()">
      <SearchRecents v-if="focused" @pick="pick" />
      <div v-else class="rp-search-start">
        <span class="rp-search-start-icon"><i class="rp-i rp-i-search" aria-hidden="true"></i></span>
        <strong>Todo el catálogo, a un toque</strong>
        <span class="rp-muted">{{ ytMusic() ? 'Canciones de YouTube Music, con los artistas, discos y listas de Deezer' : 'Artistas, discos, canciones y listas de Deezer' }}. Suena al momento; «Seguir» y «Guardar» lo ponen en tu
          biblioteca sin descargar nada, y «Descargar» lo baja a {{ where }}.</span>
        <span class="rp-muted rp-small">{{ recents.list.length ? 'Toca la caja para ver lo último que buscaste.' : 'Lo que busques y abras quedará en «Recientes», al tocar la caja.' }}</span>
      </div>
    </template>

    <h2 v-if="tab === 'all' && artists.length" class="rp-h2 rp-search-sec">Artistas <a v-if="artists.length > LIMIT.artists" href="#" class="rp-small rp-muted" @click.prevent="setTab('artists')">Ver todos</a></h2>
    <ul v-if="(tab === 'all' || tab === 'artists') && artists.length" class="rp-results">
      <li v-for="a in cut(artists, 'artists')" :key="a.id">
        <a href="#" class="rp-result" @click.prevent="openArtist(a)">
          <img v-if="a.picture" :src="a.picture" alt="" loading="lazy" class="rp-result-pic" />
          <span v-else class="rp-result-pic rp-artist-none"><i class="rp-i rp-i-artist" aria-hidden="true"></i></span>
          <span class="rp-result-text">
            <strong class="rp-ellipsis">{{ a.name }}</strong>
            <small class="rp-muted">{{ [fmtFans(a.fans), a.albums ? `${a.albums} ${a.albums === 1 ? 'lanzamiento' : 'lanzamientos'}` : ''].filter(Boolean).join(' · ') }}</small>
          </span>
        </a>
        <span v-if="downloaded(a.id)" class="rp-badge rp-badge-done" title="Se baja su música y lo nuevo que saque">Descargando</span>
        <button :class="['rp-btn', 'rp-small', 'rp-state', { on: isSaved('artist', a.id) }]"
                :title="isSaved('artist', a.id) ? 'Lo sigues: está en tu biblioteca. Pulsa para dejar de seguirlo' : 'Seguir: lo pone en tu biblioteca, sin descargar nada'"
                @click="quickFollow(a)">{{ isSaved('artist', a.id) ? 'Siguiendo' : 'Seguir' }}</button>
      </li>
    </ul>

    <h2 v-if="tab === 'all' && tracks.length" class="rp-h2 rp-search-sec">Canciones <a v-if="tracks.length > LIMIT.tracks" href="#" class="rp-small rp-muted" @click.prevent="setTab('tracks')">Ver todas</a></h2>
    <p v-if="unsure && (tab === 'all' || tab === 'tracks') && tracks.length" class="rp-muted rp-small">{{ unsure }}</p>
    <TrackList v-if="(tab === 'all' || tab === 'tracks') && tracks.length" :hits="cut(tracks, 'tracks')" show-artist show-album @changed="refreshTracks" />

    <h2 v-if="tab === 'all' && albums.length" class="rp-h2 rp-search-sec">Discos <a v-if="albums.length > LIMIT.albums" href="#" class="rp-small rp-muted" @click.prevent="setTab('albums')">Ver todos</a></h2>
    <ul v-if="(tab === 'all' || tab === 'albums') && albums.length" class="rp-results">
      <li v-for="a in cut(albums, 'albums')" :key="a.id">
        <a href="#" class="rp-result" @click.prevent="openAlbum(a)">
          <img v-if="a.cover" :src="a.cover" alt="" loading="lazy" class="rp-result-pic rp-square" />
          <span v-else class="rp-result-pic rp-square rp-cover-none"><i class="rp-i rp-i-album" aria-hidden="true"></i></span>
          <span class="rp-result-text">
            <strong class="rp-ellipsis">{{ a.title }}</strong>
            <small class="rp-muted rp-ellipsis">{{ [a.artist_name, fmtDate(a.date), kindLabel(a.kind)].filter(Boolean).join(' · ') }}</small>
          </span>
        </a>
        <span v-if="a.status && a.status !== 'skipped'" :class="['rp-badge', `rp-badge-${a.status}`]">{{ statusLabel({ status: a.status, reason: '' }).text }}</span>
        <button v-else class="rp-btn rp-small" :disabled="downloading === a.id" :title="`Descargar este disco a ${where} (sin descargar todo lo del artista)`" @click="downloadAlbum(a)">
          <span v-if="downloading === a.id" class="rp-spin"></span> <i class="rp-i rp-i-cloud-down" aria-hidden="true"></i> Descargar
        </button>
        <AddToPlaylist kind="release" :id="a.id" small />
      </li>
    </ul>

    <h2 v-if="tab === 'all' && lists.length" class="rp-h2 rp-search-sec">Listas <a v-if="lists.length > LIMIT.playlists" href="#" class="rp-small rp-muted" @click.prevent="setTab('playlists')">Ver todas</a></h2>
    <ul v-if="(tab === 'all' || tab === 'playlists') && lists.length" class="rp-results">
      <li v-for="l in cut(lists, 'playlists')" :key="l.id">
        <a href="#" class="rp-result" @click.prevent="openList(l)">
          <img v-if="l.cover" :src="l.cover" alt="" loading="lazy" class="rp-result-pic rp-square" />
          <span v-else class="rp-result-pic rp-square rp-cover-none"><i class="rp-i rp-i-playlist" aria-hidden="true"></i></span>
          <span class="rp-result-text">
            <strong class="rp-ellipsis">{{ l.title }}</strong>
            <small class="rp-muted rp-ellipsis">{{ [l.owner && `de ${l.owner}`, l.tracks ? `${l.tracks} ${l.tracks === 1 ? 'canción' : 'canciones'}` : ''].filter(Boolean).join(' · ') }}</small>
          </span>
        </a>
      </li>
    </ul>

  </section>
</template>

<script setup lang="ts">
import { isSaved, toggleSaved } from '../lib/saved'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { keepSearch, lastSearch, recents, remember, type Recent } from '../lib/searchmemory'
import SearchBox from './SearchBox.vue'
import SearchRecents from './SearchRecents.vue'
import type { AlbumHit, Artist, DeezerPlaylistHit, TrackHit } from '../lib/api'
import { fmtFans, kindLabel, statusLabel, fmtDate } from '../lib/library'
import { useStore } from '../lib/store'
import AddToPlaylist from './AddToPlaylist.vue'
import TrackList from './TrackList.vue'
import { isPhone } from '../lib/phone'
import { ytMusic } from '../lib/ytmusic'

type Tab = 'all' | 'artists' | 'albums' | 'playlists' | 'tracks'
const TABS: { value: Tab; label: string }[] = [
  { value: 'all', label: 'Todo' }, { value: 'artists', label: 'Artistas' }, { value: 'albums', label: 'Discos' }, { value: 'playlists', label: 'Listas' }, { value: 'tracks', label: 'Canciones' }
]

const props = defineProps<{ q: string; tab?: string }>()
const { api, state, go, notify, where } = useStore()
const box = ref<InstanceType<typeof SearchBox>>()
const query = ref(props.q)
const tab = ref<Tab>((TABS.some((t) => t.value === props.tab) ? props.tab : 'all') as Tab)
// In «Todo», a few of each kind (with «Ver todos» to see the rest).
const LIMIT = { artists: 6, tracks: 8, albums: 6, playlists: 6 }
const cut = <T,>(items: T[], kind: keyof typeof LIMIT): T[] => (tab.value === 'all' ? items.slice(0, LIMIT[kind]) : items)
const artists = ref<Artist[]>([])
const albums = ref<AlbumHit[]>([])
const tracks = ref<TrackHit[]>([])
const lists = ref<DeezerPlaylistHit[]>([])
const downloading = ref<number | null>(null)
const busy = ref(false)
const searched = ref('')
const error = ref('')
let timer: any = null
let seq = 0

const downloaded = (id: number) => state.follows.some((f) => f.artist_id === id)
const count = computed(() => (tab.value === 'all'
  ? artists.value.length + albums.value.length + lists.value.length + tracks.value.length
  : ({ artists: artists.value, albums: albums.value, playlists: lists.value, tracks: tracks.value })[tab.value].length))

/** The songs: YouTube Music's (what they play from), with what Deezer knows of them; Deezer's alone without it (the web),
 *  or if it could not be asked. `partial`: those there are already, while the rest of Deezer's data comes. */
const unsure = ref('')
async function searchSongs(q: string, partial?: (hits: TrackHit[]) => void): Promise<TrackHit[]> {
  const yt = ytMusic()
  const deezer = api.searchTracks(q)
  if (!yt) return deezer
  try {
    const hits = await yt.searchTracks(q, deezer, (one) => api.searchTracks(one), partial)
    unsure.value = ''
    return hits
  } catch (err: any) {
    unsure.value = `${err?.message || 'YouTube Music no responde'}. Estas canciones son de Deezer: puede que alguna no se pueda escuchar.`
    return deezer
  }
}

async function run() {
  const q = query.value.trim()
  // Keep the words in the URL (back from an artist lands on the same results), without a history entry.
  go({ v: 'search', ...(q ? { q } : {}), ...(tab.value !== 'all' ? { tab: tab.value } : {}) }, true)
  keepSearch({ q, tab: tab.value })
  if (!q) { artists.value = []; albums.value = []; lists.value = []; tracks.value = []; searched.value = ''; return }
  if (searched.value === `${tab.value}:${q}`) return
  // back to the last search: its results at once (then asked again, quietly, for what changed)
  const kept = lastSearch().results as Results | null
  if (kept && kept.key === `${tab.value}:${q}` && !searched.value) {
    artists.value = kept.artists; albums.value = kept.albums; tracks.value = kept.tracks; lists.value = kept.lists
  }
  const mine = ++seq
  const early = (hits: TrackHit[]) => { if (mine === seq) tracks.value = hits }
  busy.value = true
  error.value = ''
  try {
    if (tab.value === 'all') {
      const got = await Promise.allSettled([api.search(q), searchSongs(q, early), api.searchAlbums(q), api.searchPlaylists(q)])
      if (mine !== seq) return
      const failed = got.find((g): g is PromiseRejectedResult => g.status === 'rejected')
      if (got.every((g) => g.status === 'rejected')) throw failed!.reason
      const ok = <T,>(g: PromiseSettledResult<T>, empty: T) => (g.status === 'fulfilled' ? g.value : empty)
      artists.value = ok(got[0], [] as Artist[]); tracks.value = ok(got[1], [] as TrackHit[])
      albums.value = ok(got[2], [] as AlbumHit[]); lists.value = ok(got[3], [] as DeezerPlaylistHit[])
    } else if (tab.value === 'artists') artists.value = await api.search(q)
    else if (tab.value === 'albums') albums.value = await api.searchAlbums(q)
    else if (tab.value === 'playlists') lists.value = await api.searchPlaylists(q)
    else { const hits = await searchSongs(q, early); if (mine === seq) tracks.value = hits }
    if (mine === seq) {
      searched.value = `${tab.value}:${q}`
      keepSearch({ results: { key: searched.value, artists: artists.value, albums: albums.value, tracks: tracks.value, lists: lists.value } satisfies Results })
    }
  } catch (err: any) {
    if (mine === seq) error.value = `No se pudo buscar: ${err?.message || err}`
  } finally {
    if (mine === seq) busy.value = false
  }
}
function runNow() { clearTimeout(timer); run() }
interface Results { key: string; artists: Artist[]; albums: AlbumHit[]; tracks: TrackHit[]; lists: DeezerPlaylistHit[] }

// ---- «Recientes» (searchmemory.ts): the words searched, and what is opened from the results ----
/** the words, once they found something (Enter, opening a result, or leaving the page with its results) */
let remembered = ''
function rememberQuery() {
  const q = query.value.trim()
  // once per words (leaving after opening a result does not put the words back above it)
  if (q && q !== remembered && searched.value.endsWith(`:${q}`) && count.value) { remember({ kind: 'query', name: q }); remembered = q }
}
function enter() {
  runNow()
  box.value?.blur()   // a phone: the keyboard goes, the results show
}
function openArtist(a: Artist) {
  rememberQuery()
  remember({ key: `artist:${a.id}`, kind: 'artist', name: a.name, note: 'Artista', picture: a.picture, view: { v: 'artist', id: a.id } })
  go({ v: 'artist', id: a.id })
}
function openList(l: DeezerPlaylistHit) {
  rememberQuery()
  remember({ key: `dzlist:${l.id}`, kind: 'dzlist', name: l.title, note: ['Lista', l.owner && `de ${l.owner}`].filter(Boolean).join(' · '), picture: l.cover, view: { v: 'dzlist', id: l.id } })
  go({ v: 'dzlist', id: l.id })
}
function pick(r: Recent) {
  if (r.kind === 'query' || !r.view) {
    box.value?.blur()
    query.value = r.name
    remember({ kind: 'query', name: r.name })
    runNow()
    return
  }
  remember(r)
  go(r.view)
}
onBeforeUnmount(() => { clearTimeout(timer); clearTimeout(restTimer); rememberQuery() })
// ---- a phone: until one touches the box, it waits halfway down (where the thumb is); touched, it goes up ----
const focused = ref(false)
let restTimer: ReturnType<typeof setTimeout> | undefined
const rest = computed(() => !query.value.trim() && !focused.value)
function onFocus() { clearTimeout(restTimer); focused.value = true }
// a moment before it comes down again: a recent touched as the keyboard goes is not moved from under the finger
function onBlur() { clearTimeout(restTimer); restTimer = setTimeout(() => { focused.value = false }, 300) }

function setTab(t: Tab) { tab.value = t; runNow() }
watch(query, () => { clearTimeout(timer); timer = setTimeout(run, 350) })

/** Following: in one's library, without downloading anything (saved.ts). */
function quickFollow(a: Artist) {
  const on = toggleSaved('artist', a.id, { name: a.name, picture: a.picture, note: 'Artista' })
  notify(on ? `Sigues a ${a.name}: está en tu biblioteca.` : `Ya no sigues a ${a.name}.`)
}
function openAlbum(a: AlbumHit) {
  rememberQuery()
  remember({ key: `release:${a.id}`, kind: 'release', name: a.title, note: [kindLabel(a.kind), a.artist_name].filter(Boolean).join(' · '), picture: a.cover,
             view: { v: 'release', id: a.id } })
  go({ v: 'release', id: a.id })
}
async function downloadAlbum(a: AlbumHit) {
  downloading.value = a.id
  try {
    const r = await api.choose(a.id, 'download')
    a.status = r.status
    notify(`Descargando «${a.title}» a ${where}.`)
  } catch (err: any) { notify(err?.message || String(err), true) } finally { downloading.value = null }
}
async function refreshTracks() {
  const q = query.value.trim()
  if (q) tracks.value = await searchSongs(q).catch(() => tracks.value)
}

onMounted(() => {
  // ready to type on a wide screen (not a phone: its keyboard would cover the page), but «Recientes» only once touched
  if (!isPhone.value) { box.value?.focus(); focused.value = false }
  if (query.value.trim()) run()
})
</script>
