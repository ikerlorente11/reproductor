<template>
  <!-- with a server, its lists (the song by its Deezer id: also to take it out of one); else, or a song without it, this device's -->
  <AddToPlaylist v-if="toServer" kind="song" :id="song.trackId!" :songs="[song]" small :button-class="buttonClass" @added="emit('added')" @changed="emit('changed')" />
  <AddToDeviceList v-else :songs="[song]" small :button-class="buttonClass" />
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { Song } from '../lib/library'
import { useStore } from '../lib/store'
import AddToPlaylist from './AddToPlaylist.vue'
import AddToDeviceList from './AddToDeviceList.vue'

/** «Añadir a lista» for one song, wherever it is (a list's row, «Me gusta», the player). `buttonClass`: the player's
 *  own button instead of a row's small one. */
const props = withDefaults(defineProps<{ song: Song; buttonClass?: string }>(), { buttonClass: '' })
/** `added`: it went into a list; `changed`: into or out of one */
const emit = defineEmits<{ added: []; changed: [] }>()
const { server, pocket } = useStore()
const toServer = computed(() => server && !pocket && !!props.song.trackId)
</script>
