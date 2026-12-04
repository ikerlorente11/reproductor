<template>
  <section class="rp-page">
    <header class="rp-page-head"><h1 class="rp-h1">Tus bandas sonoras</h1></header>
    <p class="rp-muted">Cada diciembre, el resumen de lo que escuchaste en el año: tus artistas, tus canciones, tus horas y tus manías. Se calcula en este dispositivo con lo que suena en él.</p>

    <p v-if="!years.loaded" class="rp-muted"><span class="rp-spin"></span> Cargando…</p>
    <div v-else class="rp-years">
      <a v-for="(y, i) in ready" :key="y" href="#" :class="['rp-yearcard', `g${i % 4}`]" @click.prevent="go({ v: 'year', year: y })">
        <span class="rp-yearcard-disc" aria-hidden="true"><span></span></span>
        <strong>{{ y }}</strong>
        <span>{{ years.seen.includes(y) ? 'Volver a verlo' : 'Sin ver todavía' }}</span>
      </a>
      <div v-if="waiting" class="rp-yearcard rp-yearcard-soon">
        <strong>{{ waiting }}</strong>
        <span>Disponible el 1 de diciembre. El año aún se está escribiendo.</span>
      </div>
    </div>
    <p v-if="years.loaded && !ready.length && !waiting" class="rp-muted">Aún no hay ningún año. Escucha música y en diciembre tendrás el tuyo.</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { loadYears, yearReady, years } from '../lib/year'
import { useStore } from '../lib/store'

/** «Tus bandas sonoras»: every year told (this one too, in December). */
const { go } = useStore()
const now = new Date()
const ready = computed(() => years.list.filter((y) => yearReady(y, now)))
/** this year, with music, before December */
const waiting = computed(() => (years.list.includes(now.getFullYear()) && !yearReady(now.getFullYear(), now) ? now.getFullYear() : 0))
onMounted(loadYears)
</script>
