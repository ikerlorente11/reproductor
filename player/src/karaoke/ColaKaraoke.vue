<template>
  <section class="rk-cola" aria-label="Cola del karaoke">
    <div class="rk-buscar">
      <i class="rp-i rp-i-search" aria-hidden="true"></i>
      <input ref="caja" v-model="q" class="rk-buscar-input" type="text" placeholder="Busca una canción para añadirla a la cola"
             aria-label="Buscar una canción para el karaoke" @keydown.esc="q = ''" />
      <button v-if="q" class="rp-iconbtn" title="Cerrar la búsqueda" aria-label="Cerrar la búsqueda" @click="q = ''"><i class="rp-i rp-i-close" aria-hidden="true"></i></button>
    </div>

    <div v-if="q.trim()" class="rk-resultados">
      <template v-if="locales.length">
        <h3 class="rk-h3">En tu música</h3>
        <ul class="rk-lista">
          <li v-for="s in locales" :key="s.key" class="rk-fila">
            <img v-if="s.cover" :src="s.cover" alt="" class="rk-cover" loading="lazy" />
            <span v-else class="rk-cover rk-cover-none"><i class="rp-i rp-i-music" aria-hidden="true"></i></span>
            <span class="rk-fila-main"><strong class="rp-ellipsis">{{ s.title }}</strong><small class="rp-muted rp-ellipsis">{{ [s.artist, s.album].filter(Boolean).join(' · ') }}</small></span>
            <span v-if="etiquetaLetra(s.key)" :class="['rk-tag', etiquetaLetra(s.key)!.clase]" :title="etiquetaLetra(s.key)!.title">{{ etiquetaLetra(s.key)!.text }}</span>
            <span v-if="procesado?.preparada(s.key)" class="rk-ok rp-small" title="Ya preparada en este equipo: se canta al momento">Preparada</span>
            <span class="rp-muted rp-small">{{ fmtTime(s.duration) }}</span>
            <button class="rp-btn rp-small" @click="elegir(s)"><i class="rp-i rp-i-add" aria-hidden="true"></i> A la cola</button>
          </li>
        </ul>
      </template>
      <template v-if="catalogo.length">
        <h3 class="rk-h3">Del catálogo <small class="rp-muted">suenan desde internet, sin descargarlas</small></h3>
        <ul class="rk-lista">
          <li v-for="s in catalogo" :key="s.key" class="rk-fila">
            <img v-if="s.cover" :src="s.cover" alt="" class="rk-cover" loading="lazy" />
            <span v-else class="rk-cover rk-cover-none"><i class="rp-i rp-i-music" aria-hidden="true"></i></span>
            <span class="rk-fila-main"><strong class="rp-ellipsis">{{ s.title }}</strong><small class="rp-muted rp-ellipsis">{{ [s.artist, s.album].filter(Boolean).join(' · ') }}</small></span>
            <span v-if="etiquetaLetra(s.key)" :class="['rk-tag', etiquetaLetra(s.key)!.clase]" :title="etiquetaLetra(s.key)!.title">{{ etiquetaLetra(s.key)!.text }}</span>
            <span v-if="procesado?.preparada(s.key)" class="rk-ok rp-small" title="Ya preparada en este equipo: se canta al momento">Preparada</span>
            <span class="rp-muted rp-small">{{ fmtTime(s.duration) }}</span>
            <button class="rp-btn rp-small" @click="elegir(s)"><i class="rp-i rp-i-add" aria-hidden="true"></i> A la cola</button>
          </li>
        </ul>
      </template>
      <p v-if="buscando" class="rp-muted rp-small"><span class="rp-spin"></span> Buscando…</p>
      <p v-else-if="error" class="rp-muted rp-small">{{ error }}</p>
      <p v-else-if="!locales.length && !catalogo.length" class="rp-muted">Nada con «{{ q.trim() }}».</p>
    </div>

    <template v-else>
      <p v-if="!mesa.state.cola.length" class="rk-vacia">
        <i class="rp-i rp-i-mic" aria-hidden="true"></i>
        <span>La cola está vacía. Busca una canción arriba, elige quién la canta y se irá preparando mientras tanto.</span>
      </p>
      <ol v-else class="rk-lista rk-turnos">
        <li v-for="(t, i) in mesa.state.cola" :key="t.id" :class="['rk-fila', 'rk-turno', { 'rk-arrastrando': arrastrado === t.id, 'rk-destino': destino === i && arrastrado !== t.id }]"
            draggable="true" @dragstart="empezar($event, t.id)" @dragend="arrastrado = ''; destino = -1" @dragover.prevent="destino = i" @drop.prevent="soltar(i)">
          <span class="rk-pos" title="Arrastra para cambiar el orden"><i class="rp-i rp-i-drag" aria-hidden="true"></i>{{ i + 1 }}</span>
          <img v-if="t.cancion.cover" :src="t.cancion.cover" alt="" class="rk-cover" loading="lazy" />
          <span v-else class="rk-cover rk-cover-none"><i class="rp-i rp-i-music" aria-hidden="true"></i></span>
          <span class="rk-fila-main">
            <strong class="rp-ellipsis">{{ t.cancion.title }}</strong>
            <small class="rp-muted rp-ellipsis">{{ t.cancion.artist }}</small>
            <span class="rk-tags">
              <span class="rk-tag rk-tag-modo">{{ NOMBRE_MODO[t.modo] }}</span>
              <span v-for="id in t.cantantes" :key="id" class="rk-pill" :style="{ '--rk-c': mesa.color(id) }">{{ mesa.nombre(id) }}</span>
              <span v-if="!mesa.completo(t)" class="rk-tag rk-tag-mal">Falta quién canta</span>
              <span v-if="t.voz" class="rk-tag rk-tag-voz" title="Suena la voz original debajo: la puntuación puede salir distinta"><i class="rp-i rp-i-mic" aria-hidden="true"></i> Con voz original</span>
              <span v-if="t.diversion" class="rk-tag">Diversión · sin puntos</span>
              <span v-else :class="['rk-tag', 'rk-tag-nivel', `rk-nivel-${nivelDe(t)}`]" title="Cuánto te ayuda a acercar tu voz a la melodía">Nivel {{ NOMBRE_NIVEL[nivelDe(t)].toLowerCase() }}</span>
              <EstrellasDificultad v-if="mesa.dificultad(t)" :dificultad="mesa.dificultad(t)!" />
              <span v-if="t.encaje === 'hecho'" class="rk-tag rk-tag-bien" title="Cada palabra sale cuando se canta en esta grabación">Letra cuadrada</span>
              <span v-else-if="t.encaje === 'oida'" class="rk-tag rk-tag-ojo" title="Escrita escuchando la voz: puede llevar alguna palabra mal">Letra de oído</span>
              <span v-else-if="mesa.porEncajar(t)" class="rk-tag" title="Se escucha la voz para poner cada palabra en su momento">Letra por cuadrar</span>
              <span v-else-if="t.letra === 'no'" class="rk-tag rk-tag-mal" title="Se puede cantar, pero en pantalla no saldrá la letra">Sin letra</span>
              <span v-else-if="t.letra === 'texto'" class="rk-tag rk-tag-ojo" title="Saldrá la letra entera, no línea a línea">Letra sin sincronizar</span>
            </span>
          </span>
          <span class="rk-estado">
            <template v-if="estado(t).bar != null">
              <span class="rk-estado-text">{{ estado(t).text }}</span>
              <span class="rp-dl-bar"><i :style="{ width: `${Math.round(estado(t).bar! * 100)}%` }"></i></span>
            </template>
            <span v-else :class="['rk-estado-text', estado(t).clase]" :title="estado(t).title">{{ estado(t).text }}</span>
            <small v-if="estado(t).motivo" class="rk-motivo" :title="estado(t).motivo">{{ estado(t).motivo }}</small>
            <button v-if="estado(t).reintentar" class="rp-btn rp-small" @click="reintentar(t)">Reintentar</button>
          </span>
          <span class="rk-acciones">
            <button class="rp-iconbtn" title="Subir" aria-label="Subir" :disabled="i === 0" @click="mesa.mover(t.id, i - 1)"><i class="rp-i rp-i-up" aria-hidden="true"></i></button>
            <button class="rp-iconbtn" title="Bajar" aria-label="Bajar" :disabled="i === mesa.state.cola.length - 1" @click="mesa.mover(t.id, i + 1)"><i class="rp-i rp-i-down" aria-hidden="true"></i></button>
            <button class="rp-iconbtn" title="Cambiar cómo se canta" aria-label="Cambiar cómo se canta" @click="editando = t"><i class="rp-i rp-i-edit" aria-hidden="true"></i></button>
            <button class="rp-iconbtn" title="Quitar de la cola" aria-label="Quitar de la cola" @click="quitar(t)"><i class="rp-i rp-i-close" aria-hidden="true"></i></button>
          </span>
        </li>
      </ol>
    </template>

    <FormaDialog v-if="eligiendo" :cancion="eligiendo" :inicial="ultimaForma()" titulo="A la cola" boton="Añadir a la cola"
                 @listo="anadir" @cerrar="eligiendo = null" />
    <FormaDialog v-if="editando" :cancion="editando.cancion" :inicial="editando" titulo="Cómo se canta" boton="Guardar"
                 @listo="(f) => { mesa.cambiar(editando!.id, f); editando = null }" @cerrar="editando = null" />
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { fmtTime, oncePerSong, playableSongs, releaseSongs, type Song } from '../lib/library'
import { useStore } from '../lib/store'
import { avance } from './procesado'
import { cancionMesa, nivelDe, NOMBRE_NIVEL, pendientes, recordarForma, ultimaForma, useMesa, type CancionMesa, type Forma, type Turno } from './mesa'
import EstrellasDificultad from './EstrellasDificultad.vue'
import FormaDialog from './FormaDialog.vue'

const { api, server, pocket, device, files, notify } = useStore()
const mesa = useMesa()
const procesado = mesa.procesado
/** a server of El Reproductor (that of this PC's engine too): its catalogue, its downloaded music, its lyrics */
const conServidor = server && !pocket
const NOMBRE_MODO = { solo: 'Solo', duelo: 'Duelo', dueto: 'Dueto' }

// ---- the search: this PC's music and the cloud's, then the catalogue ----
const caja = ref<HTMLInputElement>()
const q = ref('')
const plano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const descargadas = ref<Song[] | null>(null)
let cargando = false
async function cargarDescargadas() {
  if (!conServidor || descargadas.value || cargando) return
  cargando = true
  try {
    const vistas = new Set<string>()
    descargadas.value = (await api.releases({ status: 'done' })).flatMap((r) => releaseSongs(r)).filter((s) => !vistas.has(s.key) && !!vistas.add(s.key))
  } catch (_) { descargadas.value = [] } finally { cargando = false }
}
const locales = computed<Song[]>(() => {
  const palabras = plano(q.value.trim()).split(/\s+/).filter(Boolean)
  if (!palabras.length) return []
  const vale = (s: Song) => { const t = plano(`${s.title} ${s.artist} ${s.album}`); return palabras.every((w) => t.includes(w)) }
  const propias = device ? device.songs(device.state.tracks.filter((t) => vale({ title: t.title, artist: t.artist, album: t.album } as Song))) : []
  // the same song in this PC's folders and among the downloaded ones (the engine downloads into them): once, from here
  const ya = new Set(propias.map((s) => plano(`${s.artist}|${s.title}`)))
  const nube = (descargadas.value || []).filter((s) => vale(s) && !ya.has(plano(`${s.artist}|${s.title}`)))
  // the same song more than once: the one already prepared stays (it is sung at once)
  const preparada = (s: Song) => Number(!!procesado?.preparada(s.key))
  return oncePerSong([...propias, ...nube].sort((a, b) => preparada(b) - preparada(a))).sort((a, b) => Number(!plano(a.title).includes(palabras[0])) - Number(!plano(b.title).includes(palabras[0]))).slice(0, 30)
})
const catalogo = ref<Song[]>([])
const buscando = ref(false)
const error = ref('')
let timer: any = null
let seq = 0
watch(q, (v) => {
  clearTimeout(timer)
  error.value = ''
  if (!v.trim()) { catalogo.value = []; buscando.value = false; return }
  cargarDescargadas()
  if (!conServidor) return
  buscando.value = true
  const mine = ++seq
  timer = setTimeout(async () => {
    try {
      const hits = await api.searchTracks(v.trim())
      if (mine !== seq) return
      const tengo = new Set(locales.value.map((s) => s.key))
      catalogo.value = playableSongs(hits, !!files.stream).filter((s) => !tengo.has(s.key)).slice(0, 25)
    } catch (err: any) {
      if (mine === seq) error.value = `No se pudo buscar en el catálogo: ${err?.message || err}`
    } finally {
      if (mine === seq) buscando.value = false
    }
  }, 350)
})

// ---- whether each one has lyrics, before choosing it ----
const etiquetaLetra = (clave: string) => mesa.etiquetaLetra(clave)
let mirarTimer: any = null
watch([locales, catalogo], () => {
  clearTimeout(mirarTimer)
  mirarTimer = setTimeout(() => mesa.mirarSiTienen([...locales.value, ...catalogo.value].map((s) => cancionMesa(s))), 500)
})

// ---- adding and changing ----
const eligiendo = ref<CancionMesa | null>(null)
const editando = ref<Turno | null>(null)
function elegir(s: Song) { eligiendo.value = cancionMesa(s) }
function anadir(f: Forma) {
  const c = eligiendo.value
  if (!c) return
  mesa.anadir(c, f)
  recordarForma(f)
  eligiendo.value = null
  notify(`«${c.title}» a la cola (${mesa.state.cola.length}.ª).`)
}
function quitar(t: Turno) {
  mesa.quitar(t.id)
  notify(`«${t.cancion.title}» fuera de la cola.`)
}

// ---- the order, by dragging ----
const arrastrado = ref('')
const destino = ref(-1)
function empezar(e: DragEvent, id: string) {
  arrastrado.value = id
  if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id) }
}
function soltar(i: number) {
  if (arrastrado.value) mesa.mover(arrastrado.value, i)
  arrastrado.value = ''
  destino.value = -1
}

// ---- how each one is being prepared ----
const esperas = computed(() => procesado?.esperas(pendientes(mesa.state.cola).map((c) => ({ clave: c.key, duracion: c.duration || 240 }))) || {})
const enMinutos = (s: number) => (s < 60 ? 'en menos de un minuto' : `en unos ${Math.round(s / 60)} min`)
interface Visto { text: string; bar?: number; clase?: string; title?: string; reintentar?: boolean; motivo?: string }
function estado(t: Turno): Visto {
  if (!procesado?.state.status?.installed) return { text: 'Sin preparar', clase: 'rp-muted', title: 'Hace falta el paquete karaoke (arriba)' }
  const w = procesado.trabajo(t.cancion.key)
  if (!w) return { text: 'En espera', clase: 'rp-muted' }
  switch (w.estado) {
    case 'lista': {
      if (!mesa.porEncajar(t)) return { text: 'Lista', clase: 'rk-ok' }
      const l = procesado.state.letras[t.cancion.key]
      if (l?.estado === 'modelo') return { text: `Descargando lo que escucha la letra (solo la primera vez) · ${Math.round(l.progreso * 100)} %`, bar: l.progreso }
      return { text: `Cuadrando la letra · ${Math.round((l?.estado === 'transcribiendo' ? l.progreso : 0) * 100)} %`, bar: l?.estado === 'transcribiendo' ? l.progreso : 0 }
    }
    // why, in sight (a song that does not come, a pack that fails…): it says what to do about it
    case 'error': return { text: 'No se pudo preparar', clase: 'rk-mal', motivo: w.error || '', reintentar: true }
    case 'pendiente': { const s = esperas.value[t.cancion.key]; return { text: s ? `Lista ${enMinutos(s)}` : 'En espera', clase: 'rp-muted' } }
    case 'obteniendo': return { text: 'Trayendo la canción…', bar: avance(w) }
    default: return { text: `Preparando · ${Math.round(avance(w) * 100)} %`, bar: avance(w) }
  }
}
async function reintentar(t: Turno) {
  try { await procesado?.reintentar(t.cancion.key) } catch (err: any) { notify(String(err?.message || err), true) }
}

onMounted(() => { if (!mesa.state.cola.length) caja.value?.focus() })
onBeforeUnmount(() => { clearTimeout(timer); clearTimeout(mirarTimer) })
</script>
