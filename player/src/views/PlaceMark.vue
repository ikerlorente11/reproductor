<template>
  <!-- where the song is: a small icon before its artist (on this device, in the cloud, not had…); its words on hover and
       for screen readers; `label`: with its words beside it (the song's info) -->
  <span :class="['rp-place', `rp-place-${place}`, { 'rp-place-label': label || short }]" :title="words.long" :aria-label="words.long" role="img">
    <i :class="['rp-i', words.icon]" aria-hidden="true"></i><span v-if="label || short" class="rp-place-text">{{ label ? words.long : words.short }}</span>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { placeWords, type Place } from '../lib/place'

/** `label`: its sentence beside it (the song's info); `short`: its few words (the full player) */
const props = withDefaults(defineProps<{ place: Place; label?: boolean; short?: boolean }>(), { label: false, short: false })
const { context } = usePlaces()
const words = computed(() => placeWords(props.place, context.value))
</script>

<script lang="ts">
import { computed as computedOutside, type ComputedRef } from 'vue'
import type { TrackHit } from '../lib/api'
import type { Song } from '../lib/library'
import { placeOf, placeOfHit, placeSummary, type PlaceContext } from '../lib/place'
import { useStore } from '../lib/store'

/** The app's words for places, and where a song (or a song of the catalogue) is. */
export function usePlaces(): { context: ComputedRef<PlaceContext>; of: (s: Song) => Place; ofHit: (t: TrackHit) => Place; summary: (places: Place[]) => string } {
  const { here, cloud, offline, files } = useStore()
  const context = computedOutside<PlaceContext>(() => {
    // read so a copy kept here (or taken away) shows at once
    void offline?.state.have.size
    return { here, cloud, has: offline ? (p: string) => offline.has(p) : undefined, streams: !!files?.stream }
  })
  return { context, of: (s) => placeOf(s, context.value), ofHit: (t) => placeOfHit(t, context.value), summary: (places) => placeSummary(places, context.value) }
}
</script>
