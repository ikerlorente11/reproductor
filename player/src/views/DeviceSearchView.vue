<template>
  <section :class="embedded ? 'rp-section' : ['rp-page', 'rp-searchpage', { 'rp-search-rest': rest }]">
    <div v-if="!embedded" class="rp-search-top">
      <h1 class="rp-h1 rp-search-title">Buscar</h1>
      <SearchBox ref="box" v-model="query" placeholder="Canciones, artistas o discos" label="Buscar en tu música" @update:model-value="update" @enter="enter"
                 @focus="onFocus" @blur="onBlur" />
    </div>
    <p v-if="!embedded && engine" class="rp-strip rp-get-hint">
      <i class="rp-i rp-i-download" aria-hidden="true"></i>
      <span>Para buscar también artistas y discos que no tienes y descargarlos, <a href="#" @click.prevent="go({ v: 'get' })">instala el motor de descargas</a>.</span>
    </p>
    <template v-if="!embedded && !q">
      <SearchRecents v-if="focused" :kinds="['query', 'lartist', 'lalbum']" @pick="pick" />
      <div v-else class="rp-search-start">
        <span class="rp-search-start-icon"><i class="rp-i rp-i-search" aria-hidden="true"></i></span>
        <strong>Tu música, a un toque</strong>
        <span class="rp-muted">Busca por canción, artista o disco entre la música de {{ here }}.</span>
      </div>
    </template>
    <template v-else-if="q">
      <p v-if="!embedded && !artists.length && !albums.length && !tracks.length" class="rp-muted">Nada con «{{ q }}» en {{ here }}.</p>
      <h2 v-if="embedded && (artists.length || albums.length || tracks.length)" class="rp-h2">En {{ here }}</h2>
      <section v-if="artists.length" class="rp-section">
        <h3 v-if="!embedded" class="rp-h2">Artistas</h3>
        <div class="rp-grid rp-grid-artists">
          <a v-for="a in artists.slice(0, 6)" :key="a.name" href="#" class="rp-artist-card" @click.prevent="openArtist(a)">
            <img v-if="a.cover" :src="device!.cover(a.cover)!" alt="" loading="lazy" />
            <span v-else class="rp-artist-none"><i class="rp-i rp-i-artist" aria-hidden="true"></i></span>
            <strong class="rp-ellipsis">{{ a.name }}</strong>
          </a>
        </div>
      </section>
      <section v-if="albums.length" class="rp-section">
        <h3 v-if="!embedded" class="rp-h2">Discos</h3>
        <div class="rp-grid"><DeviceAlbumCard v-for="a in albums.slice(0, 12)" :key="a.key" :album="a" /></div>
      </section>
      <section v-if="tracks.length" class="rp-section">
        <h3 v-if="!embedded" class="rp-h2">Canciones <small class="rp-muted">{{ tracks.length }}</small></h3>
        <SongList :songs="songs" covers />
      </section>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { keepSearch, recents, remember, type Recent } from '../lib/searchmemory'
import SearchBox from './SearchBox.vue'
import SearchRecents from './SearchRecents.vue'
import { matchesName, searchTracks } from '../lib/device'
import { useStore } from '../lib/store'
import DeviceAlbumCard from './DeviceAlbumCard.vue'
import { isPhone } from '../lib/phone'
import SongList from './SongList.vue'
import { oncePerSong } from '../lib/library'

/** Search in this device's music; `embedded`: a section of the server's search, with the words it was given. */
const props = withDefaults(defineProps<{ q?: string; embedded?: boolean }>(), { q: '', embedded: false })
const { device, engine, go, here } = useStore()
const lib = device!.state
const box = ref<InstanceType<typeof SearchBox>>()
const query = ref(props.q)
const q = computed(() => (props.embedded ? props.q : query.value).trim())
let timer: any = null
function update() {
  clearTimeout(timer)
  timer = setTimeout(() => {
    go({ v: 'search', ...(query.value.trim() ? { q: query.value.trim() } : {}) }, true)
    keepSearch({ q: query.value.trim(), tab: 'all' })
  }, 300)
}
/** the words, once they found something (Enter, opening an artist, or leaving the page) */
let remembered = ''
function rememberQuery() {
  if (props.embedded || !q.value || q.value === remembered || !(artists.value.length || albums.value.length || tracks.value.length)) return
  remember({ kind: 'query', name: q.value })
  remembered = q.value
}
function enter() { rememberQuery(); box.value?.blur() }
function openArtist(a: { name: string; cover?: string | null }) {
  rememberQuery()
  remember({ key: `lartist:${a.name}`, kind: 'lartist', name: a.name, note: 'Artista', picture: a.cover ? device!.cover(a.cover) : null, view: { v: 'lartist', name: a.name } })
  go({ v: 'lartist', name: a.name })
}
function pick(r: Recent) {
  if (r.kind === 'query' || !r.view) { box.value?.blur(); query.value = r.name; remember({ kind: 'query', name: r.name }); update(); return }
  remember(r)
  go(r.view)
}
onBeforeUnmount(() => { clearTimeout(restTimer); if (!props.embedded) rememberQuery() })
// ---- a phone: until one touches the box, it waits halfway down (where the thumb is); touched, it goes up ----
const focused = ref(false)
let restTimer: ReturnType<typeof setTimeout> | undefined
const rest = computed(() => !query.value.trim() && !focused.value)
function onFocus() { clearTimeout(restTimer); focused.value = true }
// a moment before it comes down again: a recent touched as the keyboard goes is not moved from under the finger
function onBlur() { clearTimeout(restTimer); restTimer = setTimeout(() => { focused.value = false }, 300) }

const artists = computed(() => (lib.tracks, device!.artists.filter((a) => matchesName(a.name, q.value))))
const albums = computed(() => (lib.tracks, device!.albums.filter((a) => matchesName(`${a.title} ${a.artist}`, q.value))))
const tracks = computed(() => searchTracks(lib.tracks, q.value))
// the same song in two folders (or two copies of an album): once
const songs = computed(() => oncePerSong(device!.songs(tracks.value.slice(0, props.embedded ? 30 : 300))).slice(0, props.embedded ? 10 : 100))
onMounted(() => { if (!props.embedded && !isPhone.value) { box.value?.focus(); focused.value = false } })
</script>
