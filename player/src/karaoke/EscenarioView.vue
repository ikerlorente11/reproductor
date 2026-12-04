<template>
  <div :class="['rke', `rke-fase-${v.fase}`, { 'rke-quieto': quieto }]" @mousemove="moverse" @click="v.bloqueado && escenario.desbloquear()">
    <div class="rke-fondo" aria-hidden="true"></div>

    <!-- what there is to touch: the volume, the queue (one screen) and leaving; it hides while nobody moves the mouse -->
    <header class="rke-barra">
      <span v-if="v.turno && (v.fase === 'cantando' || v.fase === 'cargando')" class="rke-ahora">
        <strong class="rp-ellipsis">{{ v.turno.cancion.title }}</strong>
        <small class="rp-ellipsis">{{ v.turno.cancion.artist }}</small>
      </span>
      <span v-else class="rke-ahora"><strong>Karaoke</strong></span>
      <span class="rke-mandos">
        <span v-if="v.sinMicro" class="rke-aviso" :title="v.micro"><i class="rp-i rp-i-mic" aria-hidden="true"></i> {{ v.micro }}</span>
        <label class="rke-vol" title="Volumen">
          <i class="rp-i rp-i-volume" aria-hidden="true"></i>
          <input type="range" min="0" max="1" step="0.01" :value="v.volumen" aria-label="Volumen" @input="escenario.volumen(+($event.target as HTMLInputElement).value)" />
        </label>
        <label v-if="v.turno?.voz" class="rke-vol" title="Volumen de la voz original">
          <i class="rp-i rp-i-mic" aria-hidden="true"></i>
          <input type="range" min="0" max="1" step="0.01" :value="v.volumenVoz" aria-label="Volumen de la voz original" @input="escenario.volumenVoz(+($event.target as HTMLInputElement).value)" />
        </label>
        <button v-if="cola" class="rke-btn" @click="viendoCola = true"><i class="rp-i rp-i-queue" aria-hidden="true"></i> Cola <span v-if="mesa.state.cola.length" class="rke-n">{{ mesa.state.cola.length }}</span></button>
        <button class="rke-btn" :title="v.fase === 'cantando' ? 'Salir: la canción queda en el histórico como cancelada' : 'Salir del escenario'" @click="escenario.salir()">
          <i class="rp-i rp-i-close" aria-hidden="true"></i> Salir
        </button>
      </span>
    </header>

    <!-- «Siguiente: X canta Y» -->
    <section v-if="(v.fase === 'siguiente' || v.fase === 'cargando') && v.turno" class="rke-siguiente">
      <p class="rke-kicker">{{ v.ronda > 0 ? `Ronda ${v.ronda + 1} de ${v.rondas}` : 'Siguiente' }}</p>
      <div class="rke-quienes">
        <span v-for="id in v.cantan" :key="id" class="rke-quien" :style="{ '--rk-c': mesa.color(id) }">
          <span class="rke-avatar">{{ inicial(id) }}</span>
          <strong>{{ mesa.nombre(id) }}</strong>
        </span>
      </div>
      <p class="rke-canta">{{ verbo }}</p>
      <div class="rke-tema">
        <img v-if="v.turno.cancion.cover" :src="v.turno.cancion.cover" alt="" class="rke-portada" />
        <span class="rke-tema-text">
          <strong>{{ v.turno.cancion.title }}</strong>
          <small>{{ v.turno.cancion.artist }}</small>
          <span class="rke-etiquetas">
            <span class="rke-etq">{{ NOMBRE_MODO[v.turno.modo] }}</span>
            <span v-if="v.turno.voz" class="rke-etq">Con la voz original</span>
            <span v-if="v.turno.diversion" class="rke-etq">Por diversión</span>
            <span v-if="v.turno.letra === 'no'" class="rke-etq rke-etq-ojo">Sin letra</span>
          </span>
        </span>
      </div>
      <div v-if="v.fase === 'cargando'" class="rke-cuenta"><span class="rp-spin"></span></div>
      <div v-else-if="v.cuenta != null" class="rke-cuenta" :key="v.cuenta">{{ v.cuenta }}</div>
      <div v-else class="rke-preparando">
        <p>{{ v.error || `Preparándose… ${Math.round((v.preparando || 0) * 100)} %` }}</p>
        <span v-if="!v.error" class="rke-progreso"><i :style="{ width: `${Math.round((v.preparando || 0) * 100)}%` }"></i></span>
      </div>
      <p v-if="v.error && v.cuenta != null" class="rke-error">{{ v.error }}</p>
      <div class="rke-acciones">
        <button v-if="v.cuenta" class="rke-btn rke-btn-grande" @click="escenario.ya()"><i class="rp-i rp-i-play" aria-hidden="true"></i> ¡Ya!</button>
        <button v-if="v.ronda === 0" class="rke-btn" @click="escenario.saltar()">Pasarla al final de la cola</button>
      </div>
    </section>

    <!-- singing: the notes, the voice over them, the lyrics -->
    <section v-else-if="v.fase === 'cantando'" class="rke-cantando">
      <div class="rke-cantan">
        <span v-for="id in v.cantan" :key="id" :class="['rke-pill', { 'rke-pill-on': cantaAhora.includes(id) }]" :style="{ '--rk-c': mesa.color(id) }">
          <span class="rke-avatar rke-avatar-s">{{ inicial(id) }}</span>{{ mesa.nombre(id) }}
        </span>
        <span v-if="v.rondas > 1" class="rke-etq">Ronda {{ v.ronda + 1 }} de {{ v.rondas }}</span>
      </div>
      <canvas ref="lienzo" class="rke-notas" aria-hidden="true"></canvas>
      <div class="rke-letra" aria-live="off">
        <p v-if="entrada" class="rke-entrada">{{ entrada }}</p>
        <p ref="actual" :class="['rke-linea', 'rke-linea-actual', { 'rke-aprox': partitura?.aproximada }]" :style="{ '--rk-c': colorLinea(linea) }">{{ textoLinea(linea) }}</p>
        <p class="rke-linea rke-linea-siguiente" :style="{ '--rk-c': colorLinea(linea + 1) }">{{ textoLinea(linea + 1) }}</p>
        <p v-if="!partitura?.lineas.length" class="rke-sinletra">Sin letra: sigue las notas</p>
      </div>
      <span class="rke-avance"><i ref="barra"></i></span>
    </section>

    <!-- sung -->
    <section v-else-if="v.fase === 'fin' && v.turno" class="rke-fin">
      <p class="rke-kicker">¡Bravo!</p>
      <div class="rke-quienes">
        <span v-for="id in v.cantan" :key="id" class="rke-quien" :style="{ '--rk-c': mesa.color(id) }">
          <span class="rke-avatar">{{ inicial(id) }}</span>
          <strong>{{ mesa.nombre(id) }}</strong>
        </span>
      </div>
      <p class="rke-canta">«{{ v.turno.cancion.title }}»</p>
      <p class="rke-sub">{{ siguienteTexto }}</p>
      <div class="rke-acciones"><button class="rke-btn rke-btn-grande" @click="escenario.ya()">Siguiente</button></div>
    </section>

    <!-- nothing to sing -->
    <section v-else-if="v.fase === 'vacia'" class="rke-fin">
      <p class="rke-kicker">Karaoke</p>
      <p class="rke-canta">{{ v.error || (mesa.state.cola.length ? 'A la primera de la cola le falta quién la canta' : 'La cola está vacía') }}</p>
      <p class="rke-sub">{{ cola ? 'Añade canciones desde la cola.' : 'Añade canciones en la Mesa, en la otra pantalla.' }}</p>
      <div class="rke-acciones">
        <button v-if="cola" class="rke-btn rke-btn-grande" @click="viendoCola = true"><i class="rp-i rp-i-queue" aria-hidden="true"></i> Abrir la cola</button>
        <button class="rke-btn" @click="escenario.salir()">Salir</button>
      </div>
    </section>

    <div v-if="v.bloqueado" class="rke-bloqueado"><button class="rke-btn rke-btn-grande" @click.stop="escenario.desbloquear()"><i class="rp-i rp-i-play" aria-hidden="true"></i> Pulsa para empezar</button></div>

    <!-- one screen: the queue on top, the song still going -->
    <div v-if="viendoCola" class="rke-cola" @click.self="viendoCola = false">
      <div class="rke-cola-panel rk">
        <header class="rke-cola-head">
          <h2>Cola del karaoke</h2>
          <button class="rp-iconbtn" title="Cerrar" aria-label="Cerrar la cola" @click="viendoCola = false"><i class="rp-i rp-i-close" aria-hidden="true"></i></button>
        </header>
        <ColaKaraoke />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { lineaEn, avanceLinea, quienCanta } from './actuacion'
import { notaEn, plegar, tonoEn } from './melodia'
import type { Escenario } from './escenario'
import './escenario.css'

const props = defineProps<{
  escenario: Escenario
  /** the queue can be opened here (one screen); with two, the table is on the other */
  cola?: boolean
}>()
// the queue needs the app's store (search, files): only where there is one
const ColaKaraoke = defineAsyncComponent(() => import('./ColaKaraoke.vue'))
const escenario = props.escenario
const mesa = escenario.mesa
const v = escenario.state
const NOMBRE_MODO = { solo: 'Solo', duelo: 'Duelo', dueto: 'Dueto' }
const viendoCola = ref(false)

const inicial = (id: string) => (mesa.nombre(id).trim()[0] || '?').toUpperCase()
const verbo = computed(() => {
  const t = v.turno
  if (!t) return ''
  if (t.modo === 'duelo') return v.ronda === 0 ? 'abre el duelo con' : 'responde con'
  return t.modo === 'dueto' ? 'cantan a dúo' : 'canta'
})
const siguienteTexto = computed(() => {
  const otra = mesa.state.cola.find((t) => mesa.completo(t))
  return otra ? `Ahora: ${otra.cantantes.map((id) => mesa.nombre(id)).join(' y ')} con «${otra.cancion.title}»` : 'No queda nada en la cola.'
})

// ---- the mouse: the bar shows while it moves ----
const quieto = ref(false)
let quietoTimer: any = null
function moverse() {
  quieto.value = false
  clearTimeout(quietoTimer)
  quietoTimer = setTimeout(() => { quieto.value = v.fase === 'cantando' }, 2500)
}

// ---- singing ----
const partitura = computed(() => (v.fase === 'cantando' ? escenario.partitura : null))
const lienzo = ref<HTMLCanvasElement>()
const actual = ref<HTMLElement>()
const barra = ref<HTMLElement>()
const linea = ref(-1)
const entrada = ref('')
const ronda = () => partitura.value?.rondas[v.ronda] || null
const cantaAhora = computed(() => {
  const r = ronda()
  if (!r) return []
  if (!partitura.value?.lineas.length) return v.cantan
  const q = quienCanta(r, Math.max(0, linea.value))
  return q.length ? q : v.cantan
})
function textoLinea(i: number) {
  const l = partitura.value?.lineas[i]
  return l ? l.text || '♪' : ''
}
function colorLinea(i: number) {
  const r = ronda()
  if (!r || r.partes.length < 2 || !partitura.value?.lineas.length) return mesa.color(v.cantan[0] || '')
  const q = quienCanta(r, i)
  return q.length === 1 ? mesa.color(q[0]) : '#ffffff'
}

/** the colour of a note: whoever sings the line it falls in (both: white) */
function colorNota(t: number): string {
  const p = partitura.value
  const r = ronda()
  if (!p || !r || r.partes.length < 2 || !p.lineas.length) return mesa.color(v.cantan[0] || '')
  const q = quienCanta(r, lineaEn(p.lineas, t))
  return q.length === 1 ? mesa.color(q[0]) : q.length ? '#ffffff' : 'rgba(255,255,255,.35)'
}

const ATRAS = 2.5
const DELANTE = 5
let raf = 0
function dibujar() {
  raf = requestAnimationFrame(dibujar)
  const p = partitura.value
  const c = lienzo.value
  if (!p || !c) return
  const t = escenario.tiempo()

  // the lyrics: the line sounding, filled as it goes; before a line, how long until it starts
  const i = lineaEn(p.lineas, t)
  if (i !== linea.value) linea.value = i
  const fill = p.aproximada ? 0 : avanceLinea(p.lineas, i, t, v.duracion)
  actual.value?.style.setProperty('--rk-p', `${Math.round(fill * 1000) / 10}%`)
  const prox = p.lineas[i + 1]
  const hueco = prox ? prox.t - t : 0
  const cur = p.lineas[i]
  const sinCantar = i < 0 || (cur && !cur.text.trim()) || (cur && t - cur.t > 6)
  entrada.value = prox && sinCantar && hueco > 0 && hueco <= 4 ? '●'.repeat(Math.ceil(hueco)) : i < 0 && prox ? '♪ Intro' : ''
  if (barra.value && v.duracion) barra.value.style.width = `${Math.min(100, (t / v.duracion) * 100)}%`

  // the canvas, at the screen's pixels
  const dpr = window.devicePixelRatio || 1
  const W = Math.round(c.clientWidth * dpr)
  const H = Math.round(c.clientHeight * dpr)
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
  const g = c.getContext('2d')!
  g.clearRect(0, 0, W, H)
  const { min, max } = p.rango
  const filas = max - min + 1
  const alto = H / filas
  const x0 = W * 0.25
  const pps = (W - x0) / DELANTE
  const X = (s: number) => x0 + (s - t) * pps
  const Y = (n: number) => H - (n - min + 0.5) * alto
  const enRango = (n: number) => { let m = n; while (m < min) m += 12; while (m > max) m -= 12; return m }

  // a faint stave: one line per octave's C and G
  g.strokeStyle = 'rgba(255,255,255,.06)'
  g.lineWidth = dpr
  for (let n = min; n <= max; n++) if (n % 12 === 0 || n % 12 === 7) { g.beginPath(); g.moveTo(0, Y(n)); g.lineTo(W, Y(n)); g.stroke() }

  // the notes
  const h = Math.max(6 * dpr, alto * 0.62)
  for (const nota of p.notas) {
    if (nota.b < t - ATRAS) continue
    if (nota.a > t + DELANTE) break
    const n = enRango(nota.n)
    const xa = X(nota.a)
    const xb = X(nota.b)
    const y = Y(n) - h / 2
    const ahora = nota.a <= t && nota.b >= t
    g.globalAlpha = nota.b < t ? 0.35 : 1
    g.fillStyle = colorNota(nota.a)
    g.shadowColor = g.fillStyle
    g.shadowBlur = ahora ? 22 * dpr : 0
    redondo(g, xa, y, Math.max(h, xb - xa), h, h / 2)
    g.fill()
  }
  g.globalAlpha = 1
  g.shadowBlur = 0

  // the singer's voice: brought to the octave of the note it sings (or of the melody there)
  const voz = escenario.voz
  g.lineWidth = 5 * dpr
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.strokeStyle = '#ffffff'
  g.shadowColor = colorLinea(i)
  g.shadowBlur = 14 * dpr
  g.beginPath()
  let antes: { x: number; t: number } | null = null
  for (const punto of voz) {
    if (punto.t < t - ATRAS || isNaN(punto.m)) { antes = null; continue }
    const objetivo = notaEn(p.notas, punto.t, 0.25)?.n ?? tonoEn(p.tono, p.hop, punto.t)
    const m = enRango(isNaN(objetivo) ? punto.m : plegar(punto.m, objetivo))
    const x = X(punto.t)
    const y = Y(m)
    if (antes && punto.t - antes.t < 0.05) g.lineTo(x, y)
    else g.moveTo(x, y)
    antes = { x, t: punto.t }
  }
  g.stroke()
  g.shadowBlur = 0

  // now
  g.fillStyle = 'rgba(255,255,255,.85)'
  g.fillRect(x0 - dpr, 0, 2 * dpr, H)
}
function redondo(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}

watch(() => v.fase, (f) => {
  cancelAnimationFrame(raf)
  if (f === 'cantando') { linea.value = -1; nextTick(() => { raf = requestAnimationFrame(dibujar) }); moverse() }
  else quieto.value = false
}, { immediate: true })

function tecla(e: KeyboardEvent) {
  if (e.key === 'Escape' && viendoCola.value) { viendoCola.value = false; e.preventDefault() }
  else if ((e.key === ' ' || e.key === 'Enter') && (v.fase === 'siguiente' || v.fase === 'fin') && !viendoCola.value) { escenario.ya(); e.preventDefault() }
}
onMounted(() => addEventListener('keydown', tecla))
onBeforeUnmount(() => { cancelAnimationFrame(raf); clearTimeout(quietoTimer); removeEventListener('keydown', tecla) })
</script>
