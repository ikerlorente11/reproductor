<template>
  <div v-if="year" ref="el" :class="['rp-yearbanner', { 'rp-yearbanner-drag': dragging, 'rp-yearbanner-gone': gone }]" role="link" tabindex="0"
       :aria-label="`Ver tu banda sonora ${year} (desliza a un lado para quitarlo)`" :style="{ transform: `translateX(${dx}px)`, opacity: gone ? 0 : 1 - Math.min(0.7, Math.abs(dx) / 500) }"
       @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @click="open" @keydown.enter="open"
       @keydown.delete="dismiss(1)" @transitionend="ended">
    <span class="rp-yearbanner-blob a" aria-hidden="true"></span>
    <span class="rp-yearbanner-blob b" aria-hidden="true"></span>
    <span class="rp-yearbanner-disc" aria-hidden="true"><span></span></span>
    <span class="rp-yearbanner-text">
      <small>{{ seen ? 'Vuelve a verlo cuando quieras' : '¡Ya está aquí!' }}</small>
      <strong>Tu banda sonora {{ year }}</strong>
      <span>{{ seen ? 'Tus artistas, tus canciones y tus manías del año.' : 'Descubre qué fue lo que más sonó este año.' }}</span>
    </span>
    <span class="rp-yearbanner-go" aria-hidden="true"><i class="rp-i rp-i-play"></i></span>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { bannerYear, hideBanner, loadYears, years } from '../lib/year'
import { useStore } from '../lib/store'

/** Inicio's banner in December: this year's «Tu banda sonora» is ready (only with music in the diary this year).
 *  Touching it opens it; slid to a side it goes (till next December: the year stays in Tu biblioteca). */
const { go } = useStore()
const year = computed(() => (years.loaded ? bannerYear() : null))
const seen = computed(() => !!year.value && years.seen.includes(year.value))
onMounted(() => { if (!years.loaded) loadYears() })

const el = ref<HTMLElement | null>(null)
const dx = ref(0)
const dragging = ref(false)
const gone = ref(false)
/** it was slid (the touch that ends it does not open it) */
let moved = false
let start: { x: number; y: number; id: number } | null = null
function down(e: PointerEvent) {
  if (gone.value || (e.pointerType === 'mouse' && e.button !== 0)) return
  start = { x: e.clientX, y: e.clientY, id: e.pointerId }
  moved = false
}
function move(e: PointerEvent) {
  if (!start || e.pointerId !== start.id) return
  const x = e.clientX - start.x
  const y = e.clientY - start.y
  // up and down is the page scrolling: it is left alone
  if (!dragging.value) {
    if (Math.abs(y) > 10 && Math.abs(y) > Math.abs(x)) { start = null; return }
    if (Math.abs(x) < 8) return
    dragging.value = true
    moved = true
    el.value?.setPointerCapture(e.pointerId)
  }
  dx.value = x
}
function up() {
  if (!start) return
  start = null
  if (!dragging.value) return
  dragging.value = false
  const width = el.value?.offsetWidth || 300
  if (Math.abs(dx.value) > width * 0.3) dismiss(Math.sign(dx.value))
  else dx.value = 0
}
function dismiss(side: number) {
  gone.value = true
  dx.value = side * ((el.value?.offsetWidth || 300) + 40)
}
function ended(e: TransitionEvent) {
  if (gone.value && e.target === el.value && e.propertyName === 'transform' && year.value) hideBanner(year.value)
}
function open() {
  if (moved) { moved = false; return }
  if (year.value && !gone.value) go({ v: 'year', year: year.value })
}
</script>
