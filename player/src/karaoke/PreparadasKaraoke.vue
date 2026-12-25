<template>
  <section class="rk-preparadas" aria-label="Canciones preparadas">
    <p v-if="!lista.length" class="rk-vacia">
      <i class="rp-i rp-i-check" aria-hidden="true"></i>
      <span>Aquí saldrá cada canción ya preparada en este equipo (sin la voz y con su melodía medida). Se quedan guardadas aunque
        se canten, así que vuelven a la cola listas al momento.</span>
    </p>
    <template v-else>
      <p class="rp-muted rp-small rk-preparadas-resumen">
        {{ lista.length === 1 ? '1 canción preparada' : `${lista.length} canciones preparadas` }}<template v-if="cache"> · ocupan {{ gb(cache.bytes) }} de {{ gb(cache.limite) }}</template>.
        Cuando se llena, se borran las que hace más que no se cantan.
      </p>
      <div v-if="lista.length > 8" class="rk-buscar rk-preparadas-filtro">
        <i class="rp-i rp-i-search" aria-hidden="true"></i>
        <input v-model="q" class="rk-buscar-input" type="text" placeholder="Filtrar las preparadas" aria-label="Filtrar las canciones preparadas" />
      </div>
      <ul class="rk-lista">
        <li v-for="p in vistas" :key="p.clave" class="rk-fila">
          <img v-if="p.cancion?.cover" :src="p.cancion.cover" alt="" class="rk-cover" loading="lazy" />
          <span v-else class="rk-cover rk-cover-none"><i class="rp-i rp-i-music" aria-hidden="true"></i></span>
          <span class="rk-fila-main">
            <strong class="rp-ellipsis">{{ p.nombre }}</strong>
            <small class="rp-muted rp-ellipsis">{{ [p.cancion?.artist, cuando(p.usado)].filter(Boolean).join(' · ') }}</small>
            <span class="rk-tags">
              <span v-if="enCola.has(p.clave)" class="rk-tag">En la cola</span>
              <span v-if="etiquetaLetra(p.clave)" :class="['rk-tag', etiquetaLetra(p.clave)!.clase]" :title="etiquetaLetra(p.clave)!.title">{{ etiquetaLetra(p.clave)!.text }}</span>
              <EstrellasDificultad v-if="dificultadDe(p)" :dificultad="dificultadDe(p)!" />
              <span v-if="!p.cancion" class="rk-tag rk-tag-ojo" title="Se preparó antes de que se guardaran sus datos: búscala arriba, en la Cola, para añadirla">Sin datos</span>
            </span>
          </span>
          <span v-if="p.cancion?.duration" class="rp-muted rp-small">{{ fmtTime(p.cancion.duration) }}</span>
          <span class="rk-acciones">
            <button class="rp-btn rp-small" :disabled="!p.cancion" @click="eligiendo = p.cancion"><i class="rp-i rp-i-add" aria-hidden="true"></i> A la cola</button>
            <button class="rp-iconbtn" :disabled="enCola.has(p.clave)" :title="enCola.has(p.clave) ? 'Está en la cola' : 'Borrarla de este equipo (se vuelve a preparar si se pide)'"
                    aria-label="Borrar la canción preparada" @click="borrar(p)"><i class="rp-i rp-i-delete" aria-hidden="true"></i></button>
          </span>
        </li>
      </ul>
      <p v-if="!vistas.length" class="rp-muted">Nada con «{{ q.trim() }}».</p>
    </template>

    <FormaDialog v-if="eligiendo" :cancion="eligiendo" :inicial="ultimaForma()" titulo="A la cola" boton="Añadir a la cola"
                 @listo="anadir" @cerrar="eligiendo = null" />
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { fmtTime, releaseSongs } from '../lib/library'
import { deviceKey } from '../lib/device'
import { useStore } from '../lib/store'
import { cancionMesa, recordarForma, ultimaForma, useMesa, type CancionMesa, type Forma } from './mesa'
import type { Dificultad } from './dificultad'
import EstrellasDificultad from './EstrellasDificultad.vue'
import FormaDialog from './FormaDialog.vue'

const { api, server, pocket, notify, device } = useStore()
const mesa = useMesa()
/** how hard it is: measured with its lyrics once it was in the queue; if not, from its melody alone */
function dificultadDe(p: { clave: string; cancion?: CancionMesa | null }): Dificultad | null {
  return mesa.dificultadGuardada(p.clave) || (p.cancion ? mesa.dificultad({ cancion: p.cancion, letra: 'no', lineas: null }, true) : null)
}
const procesado = mesa.procesado
const q = ref('')
const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** a song's name from its key alone (a file: its name without the track number; a song of the catalogue: unknown) */
function nombreDeClave(clave: string): string {
  const f = clave.split(/[\\/]/).pop() || clave
  if (f === clave && clave.includes(':')) return 'Canción del catálogo'
  return f.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/^\d+\s*[-.]\s*/, '')
}

const conocidas = computed(() => {
  // what the queue and the history know of each song (the songs prepared before their names were kept with them)
  const m = new Map<string, CancionMesa>()
  for (const a of mesa.state.historico) m.set(a.cancion.key, a.cancion)
  for (const t of mesa.state.cola) m.set(t.cancion.key, t.cancion)
  return m
})
/** a song of this PC's folders, by its key */
function deEsteEquipo(clave: string): CancionMesa | null {
  const t = device?.state.tracks.find((x) => deviceKey(x.id) === clave)
  return t ? cancionMesa(device!.songs([t])[0]) : null
}
/** the songs downloaded to the cloud, by their key (their path): looked up only if one prepared is not known */
const nube = ref<Map<string, CancionMesa> | null>(null)
let buscandoNube = false
async function cargarNube() {
  if (nube.value || buscandoNube || !server || pocket) return
  buscandoNube = true
  try { nube.value = new Map((await api.releases({ status: 'done' })).flatMap((r) => releaseSongs(r)).map((s) => [s.key, cancionMesa(s)])) } catch (_) { nube.value = new Map() }
}
const lista = computed(() => (procesado?.state.preparadas || []).map((p) => {
  const c = (p.cancion && typeof p.cancion === 'object' && (p.cancion as CancionMesa).key ? p.cancion as CancionMesa : null) || conocidas.value.get(p.clave) || deEsteEquipo(p.clave) || nube.value?.get(p.clave) || null
  return { clave: p.clave, usado: p.usado, cancion: c, nombre: c?.title || nombreDeClave(p.clave) }
}))
watch(lista, (l) => { if (l.some((p) => !p.cancion && p.clave.startsWith('/'))) cargarNube() }, { immediate: true })
const vistas = computed(() => {
  const palabras = plano(q.value.trim()).split(/\s+/).filter(Boolean)
  return lista.value.filter((p) => { const t = plano(`${p.nombre} ${p.cancion?.artist || ''} ${p.cancion?.album || ''}`); return palabras.every((w) => t.includes(w)) })
})
const etiquetaLetra = (clave: string) => mesa.etiquetaLetra(clave)
watch(vistas, (l) => mesa.mirarSiTienen(l.flatMap((p) => (p.cancion ? [p.cancion] : []))), { immediate: true })
const enCola = computed(() => new Set(mesa.state.cola.map((t) => t.cancion.key)))
const cache = computed(() => procesado?.state.status?.cache || null)
const gb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1).replace('.', ',')} GB` : `${Math.round(b / 1e6)} MB`)

const dia = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short' })
function cuando(ms: number): string {
  if (!ms) return ''
  const d = Math.floor((Date.now() - ms) / 86400000)
  return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : d < 7 ? `hace ${d} días` : dia.format(ms)
}

const eligiendo = ref<CancionMesa | null>(null)
function anadir(f: Forma) {
  const c = eligiendo.value
  if (!c) return
  mesa.anadir(c, f)
  recordarForma(f)
  eligiendo.value = null
  notify(`«${c.title}» a la cola (${mesa.state.cola.length}.ª), ya preparada.`)
}
async function borrar(p: { clave: string; nombre: string }) {
  try {
    await procesado?.borrarPreparada(p.clave)
    notify(`«${p.nombre}» borrada de este equipo.`)
  } catch (err: any) { notify(String(err?.message || err), true) }
}

onMounted(() => { procesado?.cargarPreparadas() })
</script>
