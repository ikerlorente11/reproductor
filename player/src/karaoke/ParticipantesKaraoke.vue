<template>
  <section class="rk-gente" aria-label="Participantes">
    <form class="rk-alta" @submit.prevent="crear">
      <input v-model="nombre" class="rp-input" placeholder="Nombre de quien va a cantar" maxlength="40" aria-label="Nombre del participante" />
      <button class="rp-btn rp-primary" :disabled="!nombre.trim()"><i class="rp-i rp-i-add" aria-hidden="true"></i> Crear participante</button>
    </form>
    <p v-if="!mesa.state.participantes.length" class="rk-vacia">
      <i class="rp-i rp-i-group" aria-hidden="true"></i>
      <span>Aún no hay nadie. Crea a quien vaya a cantar: se guarda en este equipo con todo lo que cante, para otro día.</span>
    </p>
    <ul v-else class="rk-tarjetas">
      <li v-for="p in ordenados" :key="p.id" class="rk-tarjeta" :style="{ '--rk-c': p.color }">
        <span class="rk-avatar">{{ inicial(p.nombre) }}</span>
        <form v-if="renombrando === p.id" class="rk-renombrar" @submit.prevent="renombrar(p.id)">
          <input ref="campo" v-model="nuevoNombre" class="rp-input" maxlength="40" aria-label="Nuevo nombre" @keydown.esc="renombrando = ''" />
        </form>
        <strong v-else class="rk-tarjeta-nombre rp-ellipsis">{{ p.nombre }}</strong>
        <span class="rk-marcas">
          <span><b>{{ marcas[p.id]?.cantadas || 0 }}</b><small>cantadas</small></span>
          <span><b>{{ marca(marcas[p.id]?.mejor) }}</b><small>récord</small></span>
          <span><b>{{ marca(marcas[p.id]?.media) }}</b><small>media</small></span>
        </span>
        <span class="rk-colores" role="group" aria-label="Color">
          <button v-for="c in COLORES" :key="c" type="button" :class="['rk-color', { on: c === p.color }]" :style="{ background: c }" :aria-label="`Color ${c}`"
                  :aria-pressed="c === p.color" @click="mesa.cambiarColor(p.id, c)"></button>
        </span>
        <span class="rk-tarjeta-acciones">
          <button class="rp-btn rp-small" @click="verHistorico(p.id)"><i class="rp-i rp-i-history" aria-hidden="true"></i> Lo que ha cantado</button>
          <button class="rp-iconbtn" title="Cambiar el nombre" aria-label="Cambiar el nombre" @click="empezarRenombrar(p.id, p.nombre)"><i class="rp-i rp-i-edit" aria-hidden="true"></i></button>
          <button class="rp-iconbtn" :title="mesa.enCola(p.id) ? 'Está en la cola: quítalo de ella antes' : 'Borrar'" aria-label="Borrar"
                  :disabled="mesa.enCola(p.id)" @click="borrar(p.id, p.nombre)"><i class="rp-i rp-i-delete" aria-hidden="true"></i></button>
        </span>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { ask } from '../lib/ask'
import { useStore } from '../lib/store'
import { COLORES, fmtPuntos, useMesa } from './mesa'

const { go, notify } = useStore()
const mesa = useMesa()
const nombre = ref('')
const marcas = computed(() => mesa.marcas())
/** the most active first, then by name */
const ordenados = computed(() => [...mesa.state.participantes].sort((a, b) =>
  (marcas.value[b.id]?.cantadas || 0) - (marcas.value[a.id]?.cantadas || 0) || a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })))
const inicial = (n: string) => n.trim().charAt(0).toUpperCase()
const marca = (n?: number) => (n ? fmtPuntos(n) : '—')

function crear() {
  const antes = mesa.state.participantes.length
  const p = mesa.crear(nombre.value)
  nombre.value = ''
  if (mesa.state.participantes.length === antes) notify(`${p.nombre} ya estaba.`)
}
const renombrando = ref('')
const nuevoNombre = ref('')
const campo = ref<HTMLInputElement[]>()
function empezarRenombrar(id: string, actual: string) {
  renombrando.value = id
  nuevoNombre.value = actual
  nextTick(() => campo.value?.[0]?.select())
}
function renombrar(id: string) {
  if (!mesa.renombrar(id, nuevoNombre.value)) { notify('Ese nombre ya lo tiene otra persona.', true); return }
  renombrando.value = ''
}
async function borrar(id: string, n: string) {
  if (!(await ask(`¿Borrar a ${n}? Lo que ha cantado se queda en el histórico.`, 'Borrar', true))) return
  mesa.borrar(id)
}
function verHistorico(id: string) { go({ v: 'karaoke', tab: `historico:${id}` }) }
</script>
