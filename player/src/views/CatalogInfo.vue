<template>
  <button class="rp-act" :title="title" :aria-label="title" @click="show"><i class="rp-i rp-i-info" aria-hidden="true"></i></button>
  <div v-if="open" class="rp-modal" @click.self="open = false">
    <div class="rp-dialog rp-catinfo" role="dialog" :aria-label="title">
      <header class="rp-panel-head">
        <span class="rp-panel-title"><small class="rp-panel-kicker">Información</small><strong>{{ name }}</strong></span>
        <button class="rp-mini" title="Cerrar" aria-label="Cerrar la información" @click="open = false"><i class="rp-i rp-i-close" aria-hidden="true"></i></button>
      </header>
      <p v-if="loading" class="rp-muted rp-small"><span class="rp-spin"></span> Preguntando a Deezer…</p>
      <p v-else-if="failed" class="rp-muted rp-small">{{ failed }}</p>

      <template v-else-if="artist">
        <dl class="rp-info-list">
          <template v-if="artist.fans !== null"><dt>En Deezer</dt><dd>{{ fmtFans(artist.fans) }}</dd></template>
          <template v-if="releases"><dt>Lanzamientos</dt><dd>{{ releases }}</dd></template>
          <template v-if="artist.first"><dt>El primero</dt><dd>{{ fmtDate(artist.first) }}</dd></template>
          <template v-if="artist.last && artist.last !== artist.first"><dt>El último</dt><dd>{{ fmtDate(artist.last) }}</dd></template>
          <template v-if="artist.genres.length"><dt>Género</dt><dd>{{ artist.genres.join(', ') }}</dd></template>
        </dl>
        <template v-if="artist.related.length">
          <h3 class="rp-info-h">Artistas parecidos</h3>
          <ul class="rp-info-artists">
            <li v-for="a in artist.related" :key="a.id">
              <a href="#" class="rp-info-artist" @click.prevent="openView({ v: 'artist', id: a.id })">
                <img v-if="a.picture" :src="a.picture" alt="" loading="lazy" />
                <span v-else class="rp-info-artist-none"><i class="rp-i rp-i-artist" aria-hidden="true"></i></span>
                <span class="rp-info-artist-text"><strong class="rp-ellipsis">{{ a.name }}</strong><small class="rp-muted">{{ fmtFans(a.fans) }}</small></span>
              </a>
            </li>
          </ul>
        </template>
        <p class="rp-info-links"><a :href="artist.link" target="_blank" rel="noopener" class="rp-btn rp-small">Abrir en Deezer</a></p>
      </template>

      <template v-else-if="album">
        <h3 class="rp-info-h">{{ album.artists.length === 1 ? 'Artista' : 'Artistas' }}</h3>
        <ul class="rp-info-artists">
          <li v-for="a in album.artists" :key="a.id">
            <a href="#" class="rp-info-artist" @click.prevent="openView({ v: 'artist', id: a.id })">
              <img v-if="a.picture" :src="a.picture" alt="" loading="lazy" />
              <span v-else class="rp-info-artist-none"><i class="rp-i rp-i-artist" aria-hidden="true"></i></span>
              <span class="rp-info-artist-text"><strong class="rp-ellipsis">{{ a.name }}</strong><small class="rp-muted">{{ a.role === 'main' ? 'Artista principal' : 'Colabora' }}</small></span>
            </a>
          </li>
        </ul>
        <h3 class="rp-info-h">{{ kindLabel(album.kind) }}</h3>
        <dl class="rp-info-list">
          <template v-if="album.date"><dt>Salió</dt><dd>{{ fmtDate(album.date) }}</dd></template>
          <template v-if="album.tracks"><dt>Canciones</dt><dd>{{ album.tracks }}</dd></template>
          <template v-if="album.duration"><dt>Duración</dt><dd>{{ fmtLength(album.duration) }}</dd></template>
          <template v-if="album.label"><dt>Discográfica</dt><dd>{{ album.label }}</dd></template>
          <template v-if="album.genres.length"><dt>Género</dt><dd>{{ album.genres.join(', ') }}</dd></template>
          <template v-if="album.fans"><dt>En Deezer</dt><dd>{{ fmtFans(album.fans) }}</dd></template>
          <template v-if="album.explicit"><dt>Letra</dt><dd>Explícita</dd></template>
          <template v-if="album.upc"><dt>UPC</dt><dd class="rp-info-code">{{ album.upc }}</dd></template>
        </dl>
        <p class="rp-info-links"><a :href="album.link" target="_blank" rel="noopener" class="rp-btn rp-small">Abrir en Deezer</a></p>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { AlbumInfo, ArtistInfo } from '../lib/api'
import { fmtDate, fmtFans, kindLabel } from '../lib/library'
import { useStore, type View } from '../lib/store'

/**
 * The ⓘ of an artist's or a release's page: everything Deezer says of it, in a dialog (a sheet from the bottom on a
 * phone). An artist: how many follow them, their releases by kind, the first and the last, their genres and artists
 * like them; a release: everyone on it, its date, length, label, genres… Asked when opened (the server, or the app).
 */
const props = defineProps<{ kind: 'artist' | 'release'; id: number; name: string }>()
const { api, go } = useStore()
const open = ref(false)
const loading = ref(false)
const failed = ref('')
const artist = ref<ArtistInfo | null>(null)
const album = ref<AlbumInfo | null>(null)
const title = computed(() => (props.kind === 'artist' ? 'Información del artista' : 'Información del disco'))

const PLURAL: Record<string, [string, string]> = { album: ['álbum', 'álbumes'], ep: ['EP', 'EP'], single: ['sencillo', 'sencillos'], compile: ['recopilatorio', 'recopilatorios'] }
const releases = computed(() => Object.entries(artist.value?.releases || {})
  .sort(([a], [b]) => Object.keys(PLURAL).indexOf(a) - Object.keys(PLURAL).indexOf(b))
  .map(([k, n]) => `${n} ${(PLURAL[k] || [k, k])[n === 1 ? 0 : 1]}`).join(' · '))
const fmtLength = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.round(s / 60)} min`)

async function show() {
  open.value = true
  if (artist.value || album.value || loading.value) return
  loading.value = true
  failed.value = ''
  try {
    if (props.kind === 'artist') artist.value = await api.artistInfo(props.id)
    else album.value = await api.albumInfo(props.id)
  } catch (err: any) {
    // a 404 of the route itself (a server older than this page) is not Deezer not knowing it
    failed.value = err?.status === 404 && !/deezer/i.test(err?.message || '') ? 'Tu servidor de El Reproductor aún no da esta información: hay que actualizarlo.'
      : `No se pudo preguntar a Deezer: ${err?.message || err}`
  } finally { loading.value = false }
}
function openView(v: View) {
  open.value = false
  go(v)
}
</script>
