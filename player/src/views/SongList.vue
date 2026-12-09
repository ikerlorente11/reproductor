<template>
  <ol class="rp-tracks rp-songlist">
    <li v-for="(s, i) in songs" :key="s.key" :class="{ on: nowPlaying?.key === s.key }" @dblclick="play(songs, s)">
      <button class="rp-tplay" :title="nowPlaying?.key === s.key && player.playing ? 'Pausar' : 'Reproducir'" @click="play(songs, s)">
        <img v-if="covers && s.cover" :src="s.cover" alt="" class="rp-tcover" loading="lazy" />
        <span v-else class="rp-tnum">{{ numbers ? numbers[i] : i + 1 }}</span>
        <span class="rp-ticon"><i :class="['rp-i', nowPlaying?.key === s.key && player.playing ? 'rp-i-pause' : 'rp-i-play']" aria-hidden="true"></i></span>
      </button>
      <span class="rp-tinfo">
        <span class="rp-ellipsis" @click="phone && play(songs, s)">{{ s.title }}</span>
        <small v-if="showArtist || showAlbum || marks" class="rp-muted rp-ellipsis">
          <PlaceMark v-if="marks" :place="places[i]" />
          <template v-if="showArtist && s.artist"><a href="#" @click.prevent="toArtist(s)">{{ s.artist }}</a></template>
          <template v-if="showArtist && showAlbum && s.artist && s.album"> · </template>
          <template v-if="showAlbum && s.album"><a href="#" @click.prevent="toAlbum(s)">{{ s.album }}</a></template>
        </small>
      </span>
      <span class="rp-tright">
        <button :class="['rp-mini', 'rp-like', { 'rp-hover': !isLiked(s), on: isLiked(s) }]" :title="isLiked(s) ? 'Quitar de Me gusta' : 'Me gusta'"
                :aria-pressed="isLiked(s)" @click="toggleLike(s)"><i :class="['rp-i', isLiked(s) ? 'rp-i-heart-fill' : 'rp-i-heart']" aria-hidden="true"></i></button>
        <AddToDeviceList :songs="[s]" small class="rp-hover" />
        <button v-if="removable" class="rp-mini rp-hover" :title="removeLabel" :aria-label="removeLabel" @click="emit('remove', s, i)"><i class="rp-i rp-i-close" aria-hidden="true"></i></button>
        <span v-if="extra" class="rp-muted rp-small rp-tdate">{{ extra(s, i) }}</span>
        <span class="rp-muted rp-small rp-tdur">{{ fmtTime(s.duration) }}</span>
        <button v-if="phone" class="rp-mini rp-tmore" aria-label="Más opciones" @click.stop="toggleRow"><i class="rp-i rp-i-more" aria-hidden="true"></i></button>
      </span>
    </li>
  </ol>
  <PlaceLegend v-if="marks" :places="places" />
</template>

<script setup lang="ts">
import { fmtTime, type Song } from '../lib/library'
import { nowPlaying, play, player } from '../lib/player'
import { useStore } from '../lib/store'
import AddToDeviceList from './AddToDeviceList.vue'
import { isLiked, toggleLike } from '../lib/mine'
import { isPhone as phone, toggleRow } from '../lib/phone'
import { computed } from 'vue'
import PlaceMark, { usePlaces } from './PlaceMark.vue'
import PlaceLegend from './PlaceLegend.vue'

/** Songs from anywhere (this device, the cloud, a list of yours): play, like, add to a list of yours. */
const props = withDefaults(defineProps<{
  songs: Song[]
  showArtist?: boolean
  showAlbum?: boolean
  /** the cover instead of the number */
  covers?: boolean
  /** the number of each (an album: its track numbers) */
  numbers?: number[]
  removable?: boolean
  removeLabel?: string
  /** a word before the duration (a date, a count) */
  extra?: (s: Song, i: number) => string
  /** (no longer used: each song says where it is when the list mixes places) */
  cloudMark?: boolean
}>(), { showArtist: true, showAlbum: true, covers: false, removable: false, removeLabel: 'Quitar', cloudMark: false })
/** where each song is; marked when that says something (not a list all of this device's music) */
const { of } = usePlaces()
const places = computed(() => props.songs.map(of))
const marks = computed(() => places.value.some((p) => p !== 'here'))
const emit = defineEmits<{ remove: [Song, number] }>()
const { go } = useStore()

function toArtist(s: Song) {
  if (s.device || !s.artistId) go({ v: 'lartist', name: s.artistName || s.artist })
  else go({ v: 'artist', id: s.artistId })
}
function toAlbum(s: Song) {
  if (s.device && s.albumKey) go({ v: 'lalbum', key: s.albumKey })
  else if (s.albumId) go({ v: 'release', id: s.albumId })
  else if (s.releaseId && s.releaseId > 0) go({ v: 'release', id: s.releaseId })
}
</script>
