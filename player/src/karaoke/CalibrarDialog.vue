<template>
  <div class="rp-modal" @click.self="!midiendo && emit('cerrar')">
    <div class="rp-dialog rk-calibrar" role="dialog" aria-label="Calibrar el sonido">
      <h2 class="rp-h2">Calibrar el sonido</h2>
      <p>
        La tele (sobre todo por HDMI) y los altavoces tardan un poco en sacar el sonido, y el micro en oírlo. Para que tu voz
        cuadre con lo que suena, se mide una vez: sonarán 8 clics y el micro los escuchará.
      </p>
      <ol class="rk-pasos">
        <li>Pon el volumen como para cantar, por los altavoces o la tele de la fiesta.</li>
        <li>Deja el micro donde se va a cantar, sin taparlo.</li>
        <li>Silencio durante unos 6 segundos.</li>
      </ol>
      <p v-if="actual != null && !resultado" class="rp-muted rp-small">Ahora: {{ actual }} ms{{ fecha ? `, medido el ${fecha}` : '' }}.</p>
      <p v-if="midiendo" class="rk-midiendo"><span class="rp-spin"></span> Escuchando los clics…</p>
      <p v-if="resultado" :class="resultado.ok ? 'rk-ok-texto' : 'rk-mal'">{{ resultado.texto }}</p>
      <div class="rp-chips">
        <button class="rp-btn rp-primary" :disabled="midiendo" @click="medir">{{ resultado ? 'Medir otra vez' : 'Empezar' }}</button>
        <button v-if="actual != null && !midiendo" class="rp-btn" @click="olvidar">Olvidar la medida</button>
        <button class="rp-btn" :disabled="midiendo" @click="emit('cerrar')">{{ resultado?.ok ? 'Hecho' : 'Cerrar' }}</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { calibrar, guardarRetraso, retrasoGuardado } from './calibracion'

const emit = defineEmits<{ cerrar: [] }>()
const guardado = ref(retrasoGuardado())
const actual = computed(() => (guardado.value ? Math.round(guardado.value.s * 1000) : null))
const fmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' })
const fecha = computed(() => (guardado.value?.fecha ? fmt.format(new Date(guardado.value.fecha)) : ''))
const midiendo = ref(false)
const resultado = ref<{ ok: boolean; texto: string } | null>(null)

async function medir() {
  midiendo.value = true
  resultado.value = null
  try {
    const r = await calibrar()
    if (r.s == null) {
      resultado.value = { ok: false, texto: `El micro solo oyó ${r.oidos} de ${r.golpes} clics. Sube el volumen, acerca el micro a los altavoces y prueba otra vez.` }
    } else {
      guardarRetraso(r.s)
      guardado.value = retrasoGuardado()
      const ms = Math.round(r.s * 1000)
      resultado.value = { ok: true, texto: `Listo: el sonido tarda ${ms} ms en ir y volver (oyó ${r.oidos} de ${r.golpes} clics).${ms > 200 ? ' Es mucho: si la tele tiene «modo juego», actívalo.' : ''}` }
    }
  } catch (err: any) {
    resultado.value = { ok: false, texto: err?.name === 'NotAllowedError' ? 'El micro no tiene permiso.' : err?.name === 'NotFoundError' ? 'No hay ningún micro conectado.' : `No se pudo medir: ${err?.message || err}` }
  } finally {
    midiendo.value = false
  }
}
function olvidar() {
  guardarRetraso(null)
  guardado.value = null
  resultado.value = null
}
</script>
