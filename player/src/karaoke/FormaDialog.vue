<template>
  <div class="rp-modal" @click.self="emit('cerrar')">
    <form class="rp-dialog rk-forma" role="dialog" :aria-label="titulo" @submit.prevent="listo">
      <header class="rk-forma-head">
        <img v-if="cancion.cover" :src="cancion.cover" alt="" class="rk-cover" />
        <span v-else class="rk-cover rk-cover-none"><i class="rp-i rp-i-music" aria-hidden="true"></i></span>
        <span class="rk-forma-title">
          <small class="rp-muted">{{ titulo }}</small>
          <strong class="rp-ellipsis">{{ cancion.title }}</strong>
          <span class="rp-muted rp-small rp-ellipsis">{{ cancion.artist }}</span>
        </span>
      </header>

      <fieldset class="rk-fs">
        <legend>Cómo se canta</legend>
        <div class="rk-modos">
          <button v-for="m in MODOS" :key="m.modo" type="button" :class="['rk-modo', { on: forma.modo === m.modo }]" :aria-pressed="forma.modo === m.modo"
                  @click="setModo(m.modo)">
            <i :class="['rp-i', m.icon]" aria-hidden="true"></i>
            <strong>{{ m.nombre }}</strong>
            <small>{{ m.texto }}</small>
          </button>
        </div>
      </fieldset>

      <fieldset class="rk-fs">
        <legend>{{ forma.modo === 'solo' ? 'Quién canta' : `Quién canta (${CANTANTES[forma.modo]})` }}
          <small v-if="forma.modo === 'duelo'" class="rp-muted"> · con un micro, el segundo justo después del primero</small></legend>
        <div class="rk-people">
          <button v-for="p in mesa.state.participantes" :key="p.id" type="button" :class="['rk-person', { on: orden(p.id) > 0 }]"
                  :style="{ '--rk-c': p.color }" :aria-pressed="orden(p.id) > 0" @click="toggle(p.id)">
            <span class="rk-dot">{{ orden(p.id) > 0 && CANTANTES[forma.modo] > 1 ? orden(p.id) : inicial(p.nombre) }}</span>{{ p.nombre }}
          </button>
          <span class="rk-new">
            <input v-model="nuevo" class="rp-input" placeholder="Nuevo participante" maxlength="40" aria-label="Nombre del nuevo participante"
                   @keydown.enter.prevent="crear" />
            <button type="button" class="rp-btn rp-small" :disabled="!nuevo.trim()" @click="crear"><i class="rp-i rp-i-add" aria-hidden="true"></i> Crear</button>
          </span>
        </div>
      </fieldset>

      <fieldset class="rk-fs">
        <legend>Qué suena</legend>
        <div class="rp-chips">
          <button type="button" :class="['rp-chip', { on: !forma.voz }]" @click="forma.voz = false">Solo el instrumental</button>
          <button type="button" :class="['rp-chip', { on: forma.voz }]" @click="forma.voz = true">Con la voz original</button>
        </div>
        <p v-if="forma.voz && !forma.diversion" class="rk-aviso rp-small">El micro oye también la voz original: la puntuación puede salir distinta.</p>
      </fieldset>

      <fieldset v-if="!forma.diversion" class="rk-fs">
        <legend>Nivel
          <EstrellasDificultad v-if="dificultad" :dificultad="dificultad" class="rk-forma-dif" /></legend>
        <div class="rp-chips">
          <button v-for="n in NIVELES" :key="n.nivel" type="button" :class="['rp-chip', { on: forma.nivel === n.nivel }]" :title="n.texto" @click="forma.nivel = n.nivel">{{ n.nombre }}</button>
        </div>
        <p class="rp-muted rp-small">{{ NIVELES.find((n) => n.nivel === forma.nivel)?.texto }}</p>
      </fieldset>

      <label class="rp-toggle">
        <span class="rp-toggle-text"><strong>Modo diversión</strong><small class="rp-muted">Se canta sin puntuación.</small></span>
        <input v-model="forma.diversion" class="rp-switch-input" type="checkbox" role="switch" />
      </label>

      <p v-if="falta" class="rp-muted rp-small">{{ falta }}</p>
      <div class="rp-rules-actions">
        <button type="button" class="rp-btn" @click="emit('cerrar')">Cancelar</button>
        <button type="submit" class="rp-btn rp-primary" :disabled="!!falta">{{ boton }}</button>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { CANTANTES, NIVELES, nivelDe, useMesa, type CancionMesa, type Forma, type Modo } from './mesa'
import EstrellasDificultad from './EstrellasDificultad.vue'

const props = defineProps<{ cancion: CancionMesa; inicial: Forma; titulo: string; boton: string }>()
const emit = defineEmits<{ listo: [forma: Forma]; cerrar: [] }>()
const mesa = useMesa()

const MODOS: { modo: Modo; nombre: string; texto: string; icon: string }[] = [
  { modo: 'solo', nombre: 'Solo', texto: 'Una persona', icon: 'rp-i-mic' },
  { modo: 'duelo', nombre: 'Duelo', texto: 'Dos, la canción entera cada uno: gana quien más puntúe', icon: 'rp-i-sword' },
  { modo: 'dueto', nombre: 'Dueto', texto: 'Dos se reparten la canción', icon: 'rp-i-group' }
]
const conocidos = new Set(mesa.state.participantes.map((p) => p.id))
const forma = reactive<Forma>({ ...props.inicial, nivel: nivelDe(props.inicial), cantantes: props.inicial.cantantes.filter((id) => conocidos.has(id)).slice(0, CANTANTES[props.inicial.modo]) })
const nuevo = ref('')
/** how hard the song is, if it was measured (once prepared) */
const dificultad = computed(() => mesa.dificultadGuardada(props.cancion.key))

const inicial = (n: string) => n.trim().charAt(0).toUpperCase()
const orden = (id: string) => forma.cantantes.indexOf(id) + 1
function setModo(m: Modo) {
  forma.modo = m
  forma.cantantes = forma.cantantes.slice(0, CANTANTES[m])
}
/** A participant in (in the first free place; all taken: instead of the last) or out. */
function toggle(id: string) {
  if (forma.cantantes.includes(id)) { forma.cantantes = forma.cantantes.filter((x) => x !== id); return }
  const n = CANTANTES[forma.modo]
  forma.cantantes = forma.cantantes.length < n ? [...forma.cantantes, id] : [...forma.cantantes.slice(0, n - 1), id]
}
function crear() {
  if (!nuevo.value.trim()) return
  const p = mesa.crear(nuevo.value)
  nuevo.value = ''
  // in, if there is room (not instead of someone chosen)
  if (!forma.cantantes.includes(p.id) && forma.cantantes.length < CANTANTES[forma.modo]) toggle(p.id)
}
const falta = computed(() => {
  const n = CANTANTES[forma.modo] - forma.cantantes.length
  if (n <= 0) return ''
  if (!mesa.state.participantes.length) return 'Crea quién canta: escribe su nombre arriba.'
  return n === 1 && CANTANTES[forma.modo] === 1 ? 'Elige quién canta.' : `Falta${n > 1 ? 'n' : ''} ${n} por elegir.`
})
function listo() {
  if (falta.value) return
  emit('listo', { modo: forma.modo, cantantes: [...forma.cantantes], voz: forma.voz, diversion: forma.diversion, nivel: forma.nivel })
}
</script>
