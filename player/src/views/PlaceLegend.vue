<template>
  <!-- under a list of songs: what each mark means, of the marks it shows (only when it mixes places, or when they are
       not on this device: then it says where they are) -->
  <p v-if="shown.length" class="rp-place-legend rp-muted rp-tiny">
    <span v-for="p in shown" :key="p" :class="['rp-place', `rp-place-${p}`]"><i :class="['rp-i', placeWords(p, context).icon]" aria-hidden="true"></i>
      {{ placeWords(p, context).short }}</span>
  </p>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { placesIn, placeWords, type Place } from '../lib/place'
import { usePlaces } from './PlaceMark.vue'

const props = defineProps<{ places: Place[] }>()
const { context } = usePlaces()
const shown = computed(() => {
  const list = placesIn(props.places)
  // all on this device: nothing to say
  return list.length === 1 && list[0] === 'here' ? [] : list
})
</script>
