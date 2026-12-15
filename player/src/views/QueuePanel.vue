<template>
  <section class="rp-panel rp-queuepanel" aria-label="Cola">
    <header class="rp-panel-head">
      <span class="rp-panel-title"><small class="rp-panel-kicker">Cola</small><strong>{{ player.index + 1 }} de {{ player.queue.length }}</strong></span>
      <button class="rp-mini" title="Cerrar" aria-label="Cerrar la cola" @click="emit('close')"><i class="rp-i rp-i-close" aria-hidden="true"></i></button>
    </header>
    <div ref="box" class="rp-panel-body">
      <p v-if="!player.queue.length" class="rp-muted">No hay nada en la cola.</p>
      <p v-if="from > 0" class="rp-center"><button class="rp-btn rp-small" @click="before += STEP">Ver anteriores ({{ from }})</button></p>
      <ol v-if="player.queue.length" class="rp-queuelist">
        <li v-for="(s, j) in shown" :key="s.key + (from + j)" :class="{ on: from + j === player.index, past: from + j < player.index }" @click="jump(from + j)">
          <img v-if="s.cover" :src="s.cover" alt="" class="rp-queuelist-cover" loading="lazy" />
          <span v-else class="rp-queuelist-cover rp-cover-none"><i class="rp-i rp-i-music" aria-hidden="true"></i></span>
          <span class="rp-tinfo"><span class="rp-ellipsis">{{ s.title }}</span><small class="rp-muted rp-ellipsis"><PlaceMark :place="of(s)" />{{ s.artist }}</small></span>
          <span class="rp-queuelist-add" @click.stop><SongToList :song="s" /></span>
          <i v-if="from + j === player.index" class="rp-i rp-i-music rp-queuelist-now" aria-label="La que suena"></i>
          <button v-else class="rp-mini" title="Quitar de la cola" aria-label="Quitar de la cola" @click.stop="removeAt(from + j)"><i class="rp-i rp-i-close" aria-hidden="true"></i></button>
        </li>
      </ol>
      <p v-if="to < player.queue.length" class="rp-center"><button class="rp-btn rp-small" @click="after += STEP">Ver más ({{ player.queue.length - to }})</button></p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { jump, player, removeAt } from '../lib/player'
import PlaceMark, { usePlaces } from './PlaceMark.vue'
import SongToList from './SongToList.vue'

/** What comes next (and what played): touch a song to play it, ✕ to take it out. A panel in the page's place (a wide
 *  screen) or in the cover's (a phone's player). */
const emit = defineEmits<{ close: [] }>()
const { of } = usePlaces()
const box = ref<HTMLElement>()
// only the songs around the one that plays: a queue of a whole list (a thousand songs) drawn at once took the app a
// while each time the panel opened; more with «Ver anteriores» / «Ver más»
const STEP = 100
const before = ref(10)
const after = ref(STEP)
const from = computed(() => Math.max(0, player.index - before.value))
const to = computed(() => Math.min(player.queue.length, Math.max(0, player.index) + 1 + after.value))
const shown = computed(() => player.queue.slice(from.value, to.value))
// opened at the song that plays
onMounted(() => nextTick(() => box.value?.querySelector('li.on')?.scrollIntoView({ block: 'center' })))
</script>
