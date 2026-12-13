<template>
  <section class="rk-historico" aria-label="Histórico">
    <div v-if="mesa.state.historico.length" class="rp-chips rk-filtro" role="group" aria-label="De quién">
      <button :class="['rp-chip', { on: !quien }]" @click="filtrar('')">Todos</button>
      <button v-for="p in conActuaciones" :key="p.id" :class="['rp-chip', 'rk-chip-persona', { on: quien === p.id }]" :style="{ '--rk-c': p.color }"
              @click="filtrar(p.id)">{{ p.nombre }}</button>
    </div>
    <p v-if="!mesa.state.historico.length" class="rk-vacia">
      <i class="rp-i rp-i-history" aria-hidden="true"></i>
      <span>Aquí quedará cada canción que se cante (también las que se dejen a medias), con su puntuación, para volver a cantarlas.</span>
    </p>
    <p v-else-if="!vistas.length" class="rp-muted">{{ mesa.nombre(quien) }} aún no ha cantado nada.</p>
    <ul v-else class="rk-lista">
      <li v-for="a in vistas" :key="a.id" :class="['rk-fila', { 'rk-cancelada': a.estado === 'cancelada' }]">
        <img v-if="a.cancion.cover" :src="a.cancion.cover" alt="" class="rk-cover" loading="lazy" />
        <span v-else class="rk-cover rk-cover-none"><i class="rp-i rp-i-music" aria-hidden="true"></i></span>
        <span class="rk-fila-main">
          <strong class="rp-ellipsis">{{ a.cancion.title }}</strong>
          <small class="rp-muted rp-ellipsis">{{ a.cancion.artist }} · {{ fecha(a.fecha) }}</small>
          <span class="rk-tags">
            <span class="rk-tag rk-tag-modo">{{ NOMBRE_MODO[a.modo] }}</span>
            <span v-if="a.estado === 'cancelada'" class="rk-tag rk-tag-mal">Cancelada</span>
            <span v-if="a.voz" class="rk-tag">Con voz original</span>
            <span v-if="a.diversion" class="rk-tag">Diversión</span>
            <span v-else-if="a.nivel" class="rk-tag">Nivel {{ NOMBRE_NIVEL[a.nivel].toLowerCase() }}</span>
          </span>
        </span>
        <span class="rk-resultado">
          <span v-for="id in a.cantantes" :key="id" class="rk-pill" :style="{ '--rk-c': mesa.color(id) }">
            <i v-if="ganador(a) === id" class="rp-i rp-i-trophy" title="Ganó" aria-label="Ganó"></i>
            {{ mesa.nombre(id) }}<b v-if="a.puntos?.[id] != null">{{ fmtPuntos(a.puntos[id]) }}<template v-if="a.detalle?.[id]"> {{ '★'.repeat(a.detalle[id].estrellas) }}</template></b>
            <i v-if="record[a.cancion.key]?.actuacion === a.id && record[a.cancion.key].quien === id" class="rk-record" title="Récord de esta canción">Récord</i>
          </span>
        </span>
        <span class="rk-acciones">
          <button class="rp-btn rp-small" @click="repitiendo = a"><i class="rp-i rp-i-mic" aria-hidden="true"></i> Volver a cantar</button>
          <button class="rp-iconbtn" title="Quitar del histórico" aria-label="Quitar del histórico" @click="olvidar(a)"><i class="rp-i rp-i-delete" aria-hidden="true"></i></button>
        </span>
      </li>
    </ul>
    <FormaDialog v-if="repitiendo" :cancion="repitiendo.cancion" :inicial="repitiendo" titulo="Volver a cantar" boton="Añadir a la cola"
                 @listo="repetir" @cerrar="repitiendo = null" />
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ask } from '../lib/ask'
import { useStore } from '../lib/store'
import { fmtPuntos, ganador, NOMBRE_NIVEL, useMesa, type Actuacion, type Forma } from './mesa'
import FormaDialog from './FormaDialog.vue'

const props = defineProps<{ quien?: string }>()
const { go, notify } = useStore()
const mesa = useMesa()
const NOMBRE_MODO = { solo: 'Solo', duelo: 'Duelo', dueto: 'Dueto' }
const quien = computed(() => props.quien || '')
const record = computed(() => mesa.records())
const vistas = computed(() => (quien.value ? mesa.state.historico.filter((a) => a.cantantes.includes(quien.value)) : mesa.state.historico))
/** the participants who sang something (those still here) */
const conActuaciones = computed(() => {
  const ids = new Set(mesa.state.historico.flatMap((a) => a.cantantes))
  return mesa.state.participantes.filter((p) => ids.has(p.id))
})
function filtrar(id: string) { go({ v: 'karaoke', tab: id ? `historico:${id}` : 'historico' }, true) }

const fmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const fecha = (t: number) => fmt.format(new Date(t))

const repitiendo = ref<Actuacion | null>(null)
function repetir(f: Forma) {
  const a = repitiendo.value
  if (!a) return
  mesa.anadir(a.cancion, f)
  repitiendo.value = null
  notify(`«${a.cancion.title}» a la cola (${mesa.state.cola.length}.ª).`)
}
async function olvidar(a: Actuacion) {
  if (!(await ask(`¿Quitar «${a.cancion.title}» del histórico? Sus puntos dejan de contar.`, 'Quitar', true))) return
  mesa.olvidar(a.id)
}
</script>
