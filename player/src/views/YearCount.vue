<template><span ref="el" class="ys-count">{{ text }}</span></template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

/** A number of «Tu banda sonora» counting up to its value each time it comes into view (`delay` ms after), as the
 *  numbers of a scoreboard: the cards are there before they show, hidden, so it waits till it is seen. At once for
 *  those who ask for less motion. */
const props = withDefaults(defineProps<{ to: number; ms?: number; delay?: number }>(), { ms: 1600, delay: 250 })
const el = ref<HTMLElement | null>(null)
const value = ref(0)
const text = computed(() => Math.round(value.value).toLocaleString('es-ES'))
let frame = 0
let timer: ReturnType<typeof setTimeout> | null = null
let seen: IntersectionObserver | null = null

function stop() { cancelAnimationFrame(frame); if (timer) clearTimeout(timer); timer = null }
function run() {
  stop()
  value.value = 0
  timer = setTimeout(() => {
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / props.ms)
      value.value = props.to * (1 - Math.pow(1 - t, 3))
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  }, props.delay)
}
onMounted(() => {
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced || props.to <= 1) { value.value = props.to; return }
  if (typeof IntersectionObserver === 'undefined' || !el.value) { run(); return }
  seen = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) run()
      else { stop(); value.value = 0 }
    }
  })
  seen.observe(el.value)
})
onBeforeUnmount(() => { stop(); seen?.disconnect() })
</script>
