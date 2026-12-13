<template>
  <div class="rp-page rk">
    <header class="rk-hero">
      <span class="rk-hero-mark" aria-hidden="true"><i class="rp-i rp-i-mic"></i></span>
      <span class="rk-hero-text">
        <h1 class="rk-hero-title">Karaoke</h1>
        <span class="rk-hero-sub">{{ resumen }}</span>
      </span>
      <button v-if="escenario && escenario.state.fase === 'cerrado'" class="rk-cantar" :disabled="!mesa.state.cola.length"
              :title="mesa.state.cola.length ? 'Abre el escenario: en la tele si hay otra pantalla, si no aquí a pantalla completa' : 'Primero, algo en la cola'"
              @click="escenario.abrir()">
        <i class="rp-i rp-i-play" aria-hidden="true"></i> ¡A cantar!
      </button>
    </header>

    <!-- the stage on the other screen: what it is doing, and its remote control -->
    <section v-if="escenario?.fuera && escenario.state.fase !== 'cerrado'" class="rk-mando">
      <span class="rk-mando-luz" aria-hidden="true"></span>
      <span class="rk-mando-text">
        <small>En el escenario · {{ FASES[escenario.state.fase] }}</small>
        <strong v-if="escenario.state.turno" class="rp-ellipsis">
          {{ escenario.state.cantan.map((id) => mesa.nombre(id)).join(' y ') }} · «{{ escenario.state.turno.cancion.title }}»
          <template v-if="escenario.state.fase === 'cantando' && escenario.state.duracion"> · {{ fmtTime(escenario.state.tiempo) }} de {{ fmtTime(escenario.state.duracion) }}</template>
          <template v-else-if="escenario.state.cuenta"> · empieza en {{ escenario.state.cuenta }} s</template>
          <template v-else-if="escenario.state.preparando != null"> · preparándose ({{ Math.round(escenario.state.preparando * 100) }} %)</template>
        </strong>
        <strong v-else>La cola está vacía</strong>
        <span v-if="escenario.state.puntua && Object.keys(escenario.state.marcador).length" class="rk-mando-puntos">
          <span v-for="(m, id) in escenario.state.marcador" :key="id" class="rk-pill" :style="{ '--rk-c': mesa.color(String(id)) }">
            {{ mesa.nombre(String(id)) }}<b>{{ fmtPuntos(escenario.state.resultados[id]?.puntos ?? m.puntos) }}</b><template v-if="m.multi > 1"> ×{{ m.multi }}</template>
          </span>
        </span>
        <small v-if="escenario.state.error" class="rk-mal">{{ escenario.state.error }}</small>
        <small v-if="escenario.state.sinMicro" class="rk-mal">{{ escenario.state.micro }}</small>
      </span>
      <span class="rk-mando-acciones">
        <button v-if="escenario.state.cuenta" class="rp-btn rp-primary" @click="escenario.ya()">¡Ya!</button>
        <button v-if="escenario.state.fase === 'fin'" class="rp-btn rp-primary" @click="escenario.ya()">Siguiente</button>
        <button v-if="escenario.state.fase === 'cantando'" :class="['rp-btn', { 'rp-primary': escenario.state.acabada }]"
                :title="escenario.state.acabada ? 'Terminar y ver la nota' : 'Terminar aquí: lo que queda cuenta como no cantado'" @click="escenario.terminar()">
          {{ escenario.state.acabada ? 'Ver la nota' : 'Terminar' }}</button>
        <button v-if="(escenario.state.fase === 'siguiente' || escenario.state.fase === 'cargando') && escenario.state.ronda === 0" class="rp-btn" @click="escenario.saltar()">Pasarla al final</button>
        <label class="rk-mando-vol" title="Volumen"><i class="rp-i rp-i-volume" aria-hidden="true"></i>
          <input type="range" min="0" max="1" step="0.01" :value="escenario.state.volumen" aria-label="Volumen" @change="escenario.volumen(+($event.target as HTMLInputElement).value)" />
        </label>
        <button class="rp-btn" :title="escenario.state.fase === 'cantando' ? 'La canción queda en el histórico como cancelada' : ''" @click="escenario.salir()">Cerrar el escenario</button>
      </span>
    </section>

    <section v-if="procesado && !instalado" class="rk-paquete">
      <template v-if="procesado.state.installing">
        <p><span class="rp-spin"></span> Instalando el paquete karaoke… {{ progreso }}</p>
        <span class="rp-dl-bar"><i :style="{ width: `${porcentaje}%` }"></i></span>
      </template>
      <template v-else>
        <p>
          <strong>Falta el paquete karaoke.</strong> Es lo que quita la voz a cada canción y mide su melodía, en este equipo y por
          adelantado, mientras se canta la anterior. Se descarga una vez<template v-if="procesado.state.latest"> ({{ mb(procesado.state.latest.size) }})</template>.
        </p>
        <p v-if="procesado.state.error" class="rp-small rk-mal">{{ procesado.state.error }}</p>
        <div class="rp-chips">
          <button class="rp-btn rp-primary" @click="instalar">Instalar el paquete karaoke</button>
          <button class="rp-btn" @click="go({ v: 'settings', section: 'karaoke' })">Ajustes del karaoke</button>
        </div>
      </template>
    </section>

    <p v-if="escenario" class="rk-calibrado rp-small">
      <i class="rp-i rp-i-volume" aria-hidden="true"></i>
      <template v-if="calibrado != null">Sonido calibrado: {{ calibrado }} ms.</template>
      <template v-else>Sonido sin calibrar: la voz puede ir un poco desfasada de lo que se oye.</template>
      <button class="rp-btn rp-small" @click="calibrando = true">Calibrar el sonido</button>
    </p>
    <CalibrarDialog v-if="calibrando" @cerrar="cerrarCalibrar" />
    <p v-if="escenario" class="rk-calibrado rp-small">
      <i class="rp-i rp-i-mic" aria-hidden="true"></i>
      <label class="rk-micro">Micro:
        <select v-model="modo" class="rp-input rp-small" aria-label="Cómo se escucha el micro" @change="guardarModoMicro(modo)">
          <option value="auto">Automático{{ detectado }}</option>
          <option value="cerca">De mano o cascos, cerca de la boca</option>
          <option value="lejos">El del ordenador, a 1 o 2 metros (como en una reunión)</option>
        </select>
      </label>
    </p>

    <nav class="rk-tabs" aria-label="Partes del karaoke">
      <button v-for="t in tabs" :key="t.key" :class="['rk-tab', { on: tab === t.key }]" :aria-current="tab === t.key ? 'page' : undefined" @click="abrir(t.key)">
        <i :class="['rp-i', t.icon]" aria-hidden="true"></i> {{ t.nombre }}
        <span v-if="cuenta(t.key)" class="rk-tab-n">{{ cuenta(t.key) }}</span>
      </button>
    </nav>

    <ColaKaraoke v-if="tab === 'cola'" />
    <PreparadasKaraoke v-else-if="tab === 'preparadas'" />
    <ParticipantesKaraoke v-else-if="tab === 'participantes'" />
    <RecordsKaraoke v-else-if="tab === 'records'" />
    <HistoricoKaraoke v-else :quien="quien" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useStore } from '../lib/store'
import { fmtPuntos, useMesa } from './mesa'
import { useEscenario, type Fase } from './escenario'
import { fmtTime } from '../lib/library'
import ColaKaraoke from './ColaKaraoke.vue'
import ParticipantesKaraoke from './ParticipantesKaraoke.vue'
import HistoricoKaraoke from './HistoricoKaraoke.vue'
import RecordsKaraoke from './RecordsKaraoke.vue'
import PreparadasKaraoke from './PreparadasKaraoke.vue'
import CalibrarDialog from './CalibrarDialog.vue'
import { retrasoGuardado } from './calibracion'
import { esDelPc, guardarModoMicro, modoMicro, type ModoMicro } from './micro'
import './karaoke.css'

const props = defineProps<{ tab?: string }>()
const { go } = useStore()
const mesa = useMesa()
const escenario = useEscenario()
/** the sound's delay measured on this computer (ms) */
const leerCalibrado = () => { const r = retrasoGuardado(); return r ? Math.round(r.s * 1000) : null }
const calibrado = ref(leerCalibrado())
const calibrando = ref(false)
function cerrarCalibrar() { calibrando.value = false; calibrado.value = leerCalibrado() }
/** how the microphone is listened to (the computer's own, from afar, takes the song out of what it hears) */
const modo = ref<ModoMicro>(modoMicro())
/** what «Automático» takes the microphone for now, by its name (none until the browser lets us see it) */
const detectado = ref('')
async function detectarMicro() {
  try {
    const ds = (await navigator.mediaDevices?.enumerateDevices?.()) || []
    const ins = ds.filter((d) => d.kind === 'audioinput')
    const d = ins.find((x) => x.deviceId === 'default') || ins[0]
    if (d?.label) detectado.value = esDelPc(d.label) ? ' (ahora: el del ordenador, a distancia)' : ' (ahora: de mano, cerca)'
  } catch (_) {}
}
const FASES: Record<Fase, string> = { cerrado: '', vacia: 'esperando canciones', siguiente: 'siguiente', cargando: 'cargando', cantando: 'cantando', fin: 'aplausos' }
const procesado = mesa.procesado

const TABS = [
  { key: 'cola', nombre: 'Cola', icon: 'rp-i-queue' },
  { key: 'preparadas', nombre: 'Preparadas', icon: 'rp-i-check' },
  { key: 'participantes', nombre: 'Participantes', icon: 'rp-i-group' },
  { key: 'historico', nombre: 'Histórico', icon: 'rp-i-history' },
  { key: 'records', nombre: 'Récords', icon: 'rp-i-trophy' }
] as const
type Tab = typeof TABS[number]['key']
/** the songs prepared only where this computer prepares them */
const tabs = computed(() => TABS.filter((t) => t.key !== 'preparadas' || !!procesado?.backend.preparadas))
/** the part open; the history may come for one participant (historico:<id>) */
const tab = computed<Tab>(() => {
  const t = (props.tab || '').split(':')[0]
  return (tabs.value.some((x) => x.key === t) ? t : 'cola') as Tab
})
const quien = computed(() => (props.tab?.startsWith('historico:') ? props.tab.slice(10) : ''))
function abrir(t: Tab) { go({ v: 'karaoke', ...(t === 'cola' ? {} : { tab: t }) }, true) }
function cuenta(t: Tab): number {
  return t === 'cola' ? mesa.state.cola.length : t === 'participantes' ? mesa.state.participantes.length
    : t === 'preparadas' ? procesado?.state.preparadas?.length || 0 : 0
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
const resumen = computed(() => {
  const listas = procesado ? mesa.state.cola.filter((t) => procesado.trabajo(t.cancion.key)?.estado === 'lista').length : 0
  const cola = mesa.state.cola.length
  if (!cola) return mesa.state.participantes.length ? `${plural(mesa.state.participantes.length, 'participante', 'participantes')} · la cola, vacía` : 'Crea a quien canta y llena la cola'
  return `${plural(cola, 'canción', 'canciones')} en la cola${instalado.value ? ` · ${plural(listas, 'lista', 'listas')} para cantar` : ''}`
})

// ---- the karaoke pack ----
const instalado = computed(() => !!procesado?.state.status?.installed)
const mb = (b: number) => `${Math.round(b / 1e6)} MB`
const porcentaje = computed(() => { const p = procesado?.state.progress; return p?.total ? Math.round((p.done / p.total) * 100) : 0 })
const progreso = computed(() => { const p = procesado?.state.progress; return p?.total ? `${mb(p.done)} de ${mb(p.total)}` : '' })
async function instalar() { await procesado?.install() }
onMounted(async () => {
  detectarMicro()
  if (!procesado) return
  try { await procesado.refresh() } catch (_) {}
  if (!procesado.state.status?.installed && !procesado.state.latest) procesado.findLatest()
})
</script>
