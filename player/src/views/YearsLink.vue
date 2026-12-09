<template>
  <!-- «Tus bandas sonoras» on a phone, at the end of Inicio: looked at now and then, not every day (on a wide screen it
       is in the side menu) -->
  <section v-if="phone && hasYears" class="rp-section rp-yearslink">
    <ul class="rp-librows">
      <li>
        <a href="#" @click.prevent="go({ v: 'years' })">
          <span class="rp-librow-pic rp-librow-year"><span class="rp-yearcard-disc" aria-hidden="true"><span></span></span></span>
          <span class="rp-librow-text"><span class="rp-ellipsis">Tus bandas sonoras</span><small class="rp-muted rp-ellipsis">Tu resumen de cada año</small></span>
          <i class="rp-i rp-i-chev rp-muted" aria-hidden="true"></i>
        </a>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { isPhone as phone } from '../lib/phone'
import { useStore } from '../lib/store'
import { loadYears, yearReady, years } from '../lib/year'

const { go } = useStore()
const hasYears = computed(() => years.list.some((y) => yearReady(y)))
onMounted(() => { if (!years.loaded) loadYears() })
</script>
