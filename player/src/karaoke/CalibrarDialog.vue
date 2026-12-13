<template>
  <div class="rp-modal" @click.self="!ocupado && cerrar()">
    <div class="rp-dialog rk-calibrar" role="dialog" aria-label="Calibrar el micro">
      <h2 class="rp-h2">Calibrar el micro</h2>
      <p class="rp-muted rp-small"><i class="rp-i rp-i-mic" aria-hidden="true"></i> {{ nombre || 'El micro predeterminado de Windows' }}</p>

      <!-- 1. how it is sung -->
      <template v-if="paso === 'inicio'">
        <p>Con tu voz se comprueba que el micro te oye bien y se ajusta solo. Tarda menos de un minuto. ¿Cómo vas a cantar?</p>
        <div class="rk-modos">
          <button :class="['rk-modo', { on: modo === 'cerca' }]" @click="modo = 'cerca'">
            <strong>Micro cerca de la boca</strong><small>De mano, de pie o el de unos cascos</small>
          </button>
          <button :class="['rk-modo', { on: modo === 'lejos' }]" @click="modo = 'lejos'">
            <strong>El micro del ordenador, a 1 o 2 metros</strong><small>Como en una reunión: se quita la música que suena por los altavoces</small>
          </button>
        </div>
        <p v-if="guardado" class="rp-muted rp-small">Ya calibrado el {{ fmtFecha(guardado.fecha) }} ({{ guardado.modo === 'lejos' ? 'a distancia' : 'cerca' }}).</p>
      </template>

      <!-- 2. the room quiet -->
      <template v-else-if="paso === 'silencio'">
        <p><strong>Silencio, sin hablar</strong>: se escucha cómo suena la habitación.</p>
        <span class="rk-cal-barra"><i :style="{ width: `${Math.round(avance * 100)}%` }"></i></span>
      </template>

      <!-- 3. a held «aaa» -->
      <template v-else-if="paso === 'voz'">
        <p><strong>Canta «aaaaa» sostenido</strong>, a tu volumen de cantar{{ modo === 'lejos' ? ', desde donde vas a cantar' : '' }}, hasta que se llene la barra.</p>
        <span class="rk-cal-barra"><i :style="{ width: `${Math.round(avance * 100)}%` }"></i></span>
      </template>

      <!-- the «aaa» was not enough -->
      <template v-else-if="paso === 'mal'">
        <p class="rk-mal">{{ motivo }}</p>
      </template>

      <!-- 4. «ta» with each beep: the delay -->
      <template v-else-if="paso === 'ritmo'">
        <p v-if="!ritmoEnMarcha">
          <strong>Sincronía.</strong> Sonarán pitidos: los 4 primeros para coger el ritmo y luego 8 más. Di <strong>«ta»</strong> justo a la vez que cada
          pitido, como si cantaras siguiendo la música. Así tu voz cuadra con lo que oyes (también con cascos).
        </p>
        <template v-else>
          <p class="rk-ta">{{ golpeAhora < ANTES ? 'Escucha el ritmo…' : '¡Di «ta» con cada pitido!' }}</p>
          <span class="rk-cal-barra"><i :style="{ width: `${Math.round(avance * 100)}%` }"></i></span>
        </template>
        <p v-if="ritmoMal" class="rk-mal">{{ ritmoMal }}</p>
      </template>

      <!-- 5. free test, live -->
      <template v-else-if="paso === 'prueba'">
        <p class="rk-ok-texto">{{ resumen }}</p>
        <p>Canta lo que quieras para comprobarlo: la barra sube con tu voz y la nota sale cuando te oye cantar.</p>
      </template>

      <!-- the live meter: how loud it hears (and, once adjusted, from where it is voice), and the note it hears -->
      <div v-if="micro && paso !== 'inicio'" class="rk-vivo">
        <span class="rk-medidor" aria-hidden="true">
          <i :style="{ width: `${Math.round(barra(nivelVivo) * 100)}%` }" :class="{ voz: oyeVoz }"></i>
          <b v-if="ajuste" :style="{ left: `${Math.round(barra(ajuste.umbral) * 100)}%` }"></b>
        </span>
        <span :class="['rk-nota', { on: oyeVoz }]">{{ oyeVoz ? nombreNota(notaVivo) : '—' }}</span>
      </div>

      <p v-if="error" class="rk-mal">{{ error }}</p>

      <div class="rp-chips">
        <button v-if="paso === 'inicio'" class="rp-btn rp-primary" @click="empezar">Empezar</button>
        <button v-if="paso === 'mal'" class="rp-btn rp-primary" @click="medirVoz">Repetir</button>
        <button v-if="paso === 'mal'" class="rp-btn" @click="volver">Cambiar cómo canto</button>
        <template v-if="paso === 'ritmo' && !ritmoEnMarcha">
          <button class="rp-btn rp-primary" @click="ritmo">{{ ritmoMal ? 'Otra vez' : 'Empezar' }}</button>
          <button class="rp-btn" @click="sinRitmo">Saltar</button>
        </template>
        <template v-if="paso === 'prueba'">
          <button class="rp-btn rp-primary" @click="guardar">Guardar</button>
          <button class="rp-btn" @click="empezar">Repetir</button>
        </template>
        <button class="rp-btn" :disabled="ocupado" @click="cerrar">{{ paso === 'prueba' ? 'Cancelar' : 'Cerrar' }}</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { ajusteDeVoz, guardarRetraso, nombreNota, retrasoDeTa, type Oido } from './calibracion'
import { ajusteDe, esDelPc, guardarAjuste, Micro, nombreMicro } from './micro'
import { midi } from './melodia'

const emit = defineEmits<{ cerrar: [] }>()
type Paso = 'inicio' | 'silencio' | 'voz' | 'mal' | 'ritmo' | 'prueba'
const paso = ref<Paso>('inicio')
const nombre = ref('')
const modo = ref<'cerca' | 'lejos'>('cerca')
const guardado = computed(() => (nombre.value ? ajusteDe(nombre.value) : null))
const error = ref('')
const motivo = ref('')
const avance = ref(0)
const fmt = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long' })
const fmtFecha = (f: number) => fmt.format(new Date(f))

// ---- the microphone, raw (no gain, everything heard): what is measured ----
let ctx: AudioContext | null = null
const micro = shallowRef<Micro | null>(null)
/** where the measures go now (each step collects its own) */
let recoger: ((o: Oido) => void) | null = null
const nivelVivo = ref(0)
const notaVivo = ref(NaN)
const ajuste = ref<{ ganancia: number; umbral: number; deteccion: number } | null>(null)
/** whether it hears a voice now (over the threshold, with a pitch; a moment after, so the note does not blink) */
const oyeVoz = ref(false)
let vozT = -1
let suelo = 0.001
let silencio: number[] = []

function medida(o: Oido) {
  const g = ajuste.value?.ganancia ?? 1
  // the bar falls slowly, as a meter
  nivelVivo.value = Math.max(o.rms * g, nivelVivo.value * 0.93)
  const voz = o.f0 > 0 && o.rms > 2e-4 && o.rms * g >= (ajuste.value?.umbral ?? 3 * suelo)
  if (voz) { notaVivo.value = midi(o.f0); vozT = o.t }
  oyeVoz.value = vozT >= 0 && o.t - vozT < 0.25
  recoger?.(o)
}
/** a level (RMS) on the bar: from -60 dB to 0 */
const barra = (rms: number) => Math.max(0, Math.min(1, (20 * Math.log10(Math.max(rms, 1e-6)) + 60) / 60))

async function abrir() {
  soltar()
  ctx = new AudioContext({ latencyHint: 'interactive' })
  await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))])
  micro.value = await Micro.abrir(ctx, (m) => medida(m), undefined, undefined, { modo: modo.value, ganancia: 1, umbral: 0 })
  nombre.value = micro.value.nombre
}
function soltar() {
  recoger = null
  micro.value?.cerrar()
  micro.value = null
  ctx?.close().catch(() => {})
  ctx = null
}

/** collects the measures for `s` seconds (the bar fills as it goes) */
function durante(s: number): Promise<Oido[]> {
  const out: Oido[] = []
  const t0 = performance.now()
  avance.value = 0
  return new Promise((ok) => {
    recoger = (o) => {
      out.push(o)
      avance.value = Math.min(1, (performance.now() - t0) / (s * 1000))
      if (avance.value >= 1) { recoger = null; ok(out) }
    }
  })
}

// ---- the steps ----
async function empezar() {
  error.value = ''
  ajuste.value = null
  try {
    await abrir()
  } catch (err: any) {
    error.value = err?.name === 'NotAllowedError' ? 'El micro no tiene permiso.' : err?.name === 'NotFoundError' ? 'No hay ningún micro conectado.' : `No se pudo abrir el micro: ${err?.message || err}`
    return
  }
  paso.value = 'silencio'
  avance.value = 0
  await new Promise((r) => setTimeout(r, 400))   // its own noise settles
  silencio = (await durante(2.5)).map((o) => o.rms)
  suelo = Math.max(1e-5, [...silencio].sort((a, b) => a - b)[Math.floor(silencio.length * 0.8)] || 0)
  await medirVoz()
}

async function medirVoz() {
  paso.value = 'voz'
  ajuste.value = null
  const voz = await durante(4)
  const r = ajusteDeVoz(silencio, voz)
  if ('motivo' in r) {
    motivo.value = r.motivo === 'mudo'
      ? `El micro no oye nada. Mira que no esté silenciado (en los cascos o en Windows) y que «${nombre.value || 'el micro'}» sea el micro predeterminado de Windows.`
      : r.motivo === 'bajo'
        ? (modo.value === 'lejos'
          ? 'Se te oye muy poco por encima del ruido de la habitación. Acércate un poco, canta más fuerte o sube el volumen del micro en Windows.'
          : 'Se te oye muy poco. Acerca el micro a la boca o sube su volumen en Windows (Configuración › Sonido › Entrada).')
        : 'Se te oye, pero no se distingue bien la nota. Canta una vocal sostenida («aaaa»), sin susurrar' + (modo.value === 'lejos' ? ', y algo más cerca.' : '.')
    paso.value = 'mal'
    return
  }
  ajuste.value = { ganancia: r.ganancia, umbral: r.umbral, deteccion: r.deteccion }
  retraso.value = null
  ritmoMal.value = ''
  paso.value = 'ritmo'
}
function volver() {
  soltar()
  paso.value = 'inicio'
}

// ---- «ta» with each beep: the delay from what is heard to the voice ----
const retraso = ref<number | null>(null)
const ritmoMal = ref('')
const ritmoEnMarcha = ref(false)
const golpeAhora = ref(0)
const ANTES = 4
const GOLPES = 8
const PASO = 0.75
const ocupado = computed(() => paso.value === 'silencio' || paso.value === 'voz' || ritmoEnMarcha.value)

async function ritmo() {
  const c = ctx
  const a = ajuste.value
  if (!c || !a) return
  ritmoMal.value = ''
  ritmoEnMarcha.value = true
  avance.value = 0
  golpeAhora.value = 0
  const ini = c.currentTime + 0.6
  const golpes: number[] = []
  for (let k = 0; k < ANTES + GOLPES; k++) {
    const t = ini + k * PASO
    const o = c.createOscillator()
    const g = c.createGain()
    o.frequency.value = k < ANTES ? 660 : 880
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.5, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09)
    o.connect(g).connect(c.destination)
    o.start(t)
    o.stop(t + 0.1)
    if (k >= ANTES) golpes.push(t)
  }
  const fin = ini + (ANTES + GOLPES) * PASO + 0.4
  const oidos: Oido[] = []
  await new Promise<void>((ok) => {
    recoger = (o) => {
      oidos.push(o)
      const ahora = c.currentTime
      golpeAhora.value = Math.floor((ahora - ini) / PASO)
      avance.value = Math.max(0, Math.min(1, (ahora - ini) / (fin - ini)))
      if (ahora >= fin) { recoger = null; ok() }
    }
  })
  ritmoEnMarcha.value = false
  const r = retrasoDeTa(golpes, oidos, a.ganancia, a.umbral)
  if (r == null) { ritmoMal.value = 'No se te oyó a tiempo en suficientes pitidos. Di «ta» corto y claro, a la vez que cada pitido.'; return }
  retraso.value = r
  paso.value = 'prueba'
}
function sinRitmo() {
  retraso.value = null
  paso.value = 'prueba'
}

const resumen = computed(() => {
  const a = ajuste.value
  if (!a) return ''
  const sinc = retraso.value != null ? ` · sincronía: ${Math.round(retraso.value * 1000)} ms` : ''
  return `Te oye bien: distingue tu nota el ${Math.round(a.deteccion * 100)} % del tiempo${sinc}.`
})

function guardar() {
  const a = ajuste.value
  if (!a || !nombre.value) return
  guardarAjuste(nombre.value, { modo: modo.value, ganancia: a.ganancia, umbral: a.umbral, fecha: Date.now() })
  if (retraso.value != null) guardarRetraso(retraso.value)
  cerrar()
}
function cerrar() {
  soltar()
  emit('cerrar')
}

onMounted(async () => {
  // the default microphone's name (once the browser lets us see it), and how it was calibrated or what it looks like
  try {
    const ds = ((await navigator.mediaDevices?.enumerateDevices?.()) || []).filter((d) => d.kind === 'audioinput')
    const d = ds.find((x) => x.deviceId === 'default') || ds[0]
    if (d?.label) nombre.value = nombreMicro(d.label)
  } catch (_) {}
  const a = nombre.value ? ajusteDe(nombre.value) : null
  modo.value = a ? a.modo : nombre.value && esDelPc(nombre.value) ? 'lejos' : 'cerca'
})
onBeforeUnmount(soltar)
</script>
