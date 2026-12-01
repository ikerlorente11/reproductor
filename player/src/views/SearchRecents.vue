<template>
  <section v-if="list.length" class="rp-recents" @mousedown.prevent>
    <div class="rp-recents-head">
      <h2 class="rp-h2">Recientes</h2>
      <button class="rp-btn rp-small" @click="forgetAll">Borrar todo</button>
    </div>
    <ul class="rp-results rp-recents-list">
      <li v-for="r in shown" :key="r.key">
        <a href="#" class="rp-result" @click.prevent="emit('pick', r)">
          <span v-if="r.kind === 'query'" class="rp-result-pic rp-recent-query"><i class="rp-i rp-i-time" aria-hidden="true"></i></span>
          <img v-else-if="r.picture" :src="r.picture" alt="" loading="lazy" :class="['rp-result-pic', { 'rp-square': square(r) }]" />
          <span v-else :class="['rp-result-pic', square(r) ? 'rp-square rp-cover-none' : 'rp-artist-none']">
            <i :class="['rp-i', r.kind === 'artist' || r.kind === 'lartist' ? 'rp-i-artist' : r.kind === 'dzlist' ? 'rp-i-playlist' : 'rp-i-album']" aria-hidden="true"></i>
          </span>
          <span class="rp-result-text">
            <strong class="rp-ellipsis">{{ r.name }}</strong>
            <small class="rp-muted rp-ellipsis">{{ r.kind === 'query' ? 'Búsqueda' : r.note }}</small>
          </span>
        </a>
        <button class="rp-recent-x" :aria-label="`Quitar «${r.name}» de recientes`" title="Quitar de recientes" @click="forget(r.key)">
          <i class="rp-i rp-i-close" aria-hidden="true"></i>
        </button>
      </li>
    </ul>
    <button v-if="list.length > shown.length" class="rp-btn rp-small rp-recents-more" @click="all = true">Ver más</button>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { forget, forgetAll, recents, type Recent } from '../lib/searchmemory'

/** «Recientes» of the empty search: what one searched and opened from it lately, the newest first; each with its ✕. */
const props = withDefaults(defineProps<{ kinds?: Recent['kind'][] }>(), { kinds: undefined })
const emit = defineEmits<{ pick: [Recent] }>()
const all = ref(false)
const list = computed(() => recents.list.filter((r) => !props.kinds || props.kinds.includes(r.kind)))
const shown = computed(() => (all.value ? list.value : list.value.slice(0, 8)))
const square = (r: Recent) => r.kind === 'release' || r.kind === 'dzlist' || r.kind === 'lalbum'
</script>
