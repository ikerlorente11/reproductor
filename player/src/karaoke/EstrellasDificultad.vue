<template>
  <!-- how hard a song is to sing, as a tag like the others: «Dificultad» and 1 to 5 stars (more stars, harder) -->
  <span :class="['rk-dif-pill', { 'rk-dif-suelta': suelta }]" :title="titulo" :aria-label="`Dificultad: ${NOMBRE_DIFICULTAD[nivel].toLowerCase()}, ${nivel} de 5 estrellas`">
    <span class="rk-dif-txt">Dificultad</span>
    <span class="rk-dif-estrellas" aria-hidden="true"><i v-for="k in 5" :key="k" :class="{ on: k <= nivel }">★</i></span>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { NOMBRE_DIFICULTAD, type Dificultad } from './dificultad'

/** `suelta`: without its own background (inside a tag that already has one, as the stage's) */
const props = defineProps<{ dificultad: Dificultad; suelta?: boolean }>()
const nivel = computed(() => props.dificultad.nivel)
const titulo = computed(() => {
  const d = props.dificultad
  return `${NOMBRE_DIFICULTAD[d.nivel]} de cantar: ${String(d.velocidad).replace('.', ',')} sílabas por segundo · ${d.rango} semitonos entre sus notas`
})
</script>

<style>
/* a tag like the others, in the stars' own amber (light or dark, the text keeps the theme's colour) */
.rk-dif-pill { display: inline-flex; align-items: center; gap: 6px; padding: 0 10px 0 11px; border-radius: 999px; font-size: 12px; font-weight: 750;
  line-height: 22px; white-space: nowrap; background: rgba(255, 170, 0, .18); color: inherit; box-shadow: inset 0 0 0 1px rgba(230, 150, 0, .45); }
.rk-dif-suelta { padding: 0; background: none; box-shadow: none; font-size: inherit; font-weight: inherit; line-height: inherit; }
.rk-dif-estrellas { display: inline-flex; gap: 1px; font-size: 17px; line-height: 1; letter-spacing: 0; transform: translateY(-1px); }
.rk-dif-estrellas i { font-style: normal; color: currentColor; opacity: .22; }
.rk-dif-estrellas i.on { opacity: 1; color: #f5a000; }
.rk-dif-suelta .rk-dif-estrellas { font-size: 1.3em; }
</style>
