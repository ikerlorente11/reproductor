<template>
  <span :class="['rp-listcover', { 'rp-lc-mix': !picture && shown.length === 4 }]">
    <img v-if="picture" :src="picture" alt="" loading="lazy" />
    <template v-else-if="shown.length"><img v-for="(c, i) in shown" :key="i" :src="c" alt="" loading="lazy" /></template>
    <i v-else :class="['rp-i', icon || 'rp-i-playlist']" aria-hidden="true"></i>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { mixOf } from '../lib/listcover'

/** A list's picture: its own, else a mix of the covers of what it has (listcover.ts), else its icon. Sized by the
 *  classes it is given (a row's, the sidebar's, a page's). */
const props = defineProps<{ picture?: string | null; covers?: readonly (string | null | undefined)[]; seed: string; icon?: string }>()
const shown = computed(() => (props.picture ? [] : mixOf(props.covers, props.seed)))
</script>
