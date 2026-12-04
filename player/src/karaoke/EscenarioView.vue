<template>
  <div :class="['rke', `rke-fase-${v.fase}`, { 'rke-quieto': quieto }]" @mousemove="moverse" @click="v.bloqueado && escenario.desbloquear()">
    <div class="rke-fondo" aria-hidden="true"></div>

    <!-- what there is to touch: the volume, the queue (one screen) and leaving; it hides while nobody moves the mouse -->
    <header class="rke-barra">
      <span v-if="v.turno && (v.fase === 'cantando' || v.fase === 'cargando')" class="rke-ahora">
        <strong class="rp-ellipsis">{{ v.turno.cancion.title }}</strong>
        <small class="rp-ellipsis">{{ v.turno.cancion.artist }}<template v-if="v.ajusteLetra"> · letra ajustada {{ fmtAjuste(v.ajusteLetra) }}</template></small>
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
      <p v-if="aBatir" class="rke-reto">{{ aBatir }}</p>
      <p v-if="v.calibrado == null && v.puntua && v.ronda === 0 && !aBatir" class="rke-consejo">Consejo: calibra el sonido en la Mesa («Calibrar el sonido») para que la voz cuadre con lo que se oye.</p>
      <p v-else-if="v.record && v.puntua" class="rke-reto"><i class="rp-i rp-i-trophy" aria-hidden="true"></i> Récord de la canción: <b>{{ fmtPuntos(v.record.puntos) }}</b> · {{ mesa.nombre(v.record.quien) }}</p>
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
          <template v-if="v.puntua && v.marcador[id]">
            <b class="rke-puntos">{{ fmtPuntos(v.marcador[id].puntos) }}</b>
            <span v-if="v.marcador[id].multi > 1" class="rke-multi" :key="v.marcador[id].multi">×{{ v.marcador[id].multi }}</span>
          </template>
        </span>
        <span v-if="v.rondas > 1" class="rke-etq">Ronda {{ v.ronda + 1 }} de {{ v.rondas }}</span>
      </div>
      <div class="rke-lienzo">
        <canvas ref="lienzo" class="rke-notas" aria-hidden="true"></canvas>
        <p v-if="v.aviso && v.puntua" :key="v.aviso.n" :class="['rke-aviso-vivo', `rke-nivel-${v.aviso.nivel}`]" :style="{ '--rk-c': mesa.color(v.aviso.quien) }">
          {{ v.aviso.texto }}<small v-if="v.cantan.length > 1">{{ mesa.nombre(v.aviso.quien) }}</small>
        </p>
        <p v-if="v.puntua && rachaDe(cantaAhora) >= 4" class="rke-racha">{{ rachaDe(cantaAhora) }} notas seguidas</p>
      </div>
      <div class="rke-letra" aria-live="off">
        <p v-if="entrada" class="rke-entrada">{{ entrada }}</p>
        <p ref="actual" :class="['rke-linea', 'rke-linea-actual', { 'rke-aprox': partitura?.aproximada }]" :style="{ '--rk-c': colorLinea(linea) }">{{ textoLinea(linea) }}</p>
        <p class="rke-linea rke-linea-siguiente" :style="{ '--rk-c': colorLinea(linea + 1) }">{{ textoLinea(linea + 1) }}</p>
        <p v-if="!partitura?.lineas.length" class="rke-sinletra">Sin letra: sigue las notas</p>
      </div>
      <span class="rke-avance"><i ref="barra"></i></span>
    </section>

    <!-- sung -->
    <section v-else-if="v.fase === 'fin' && v.turno && hayResultados" class="rke-resultados">
      <p class="rke-kicker">{{ titularResultado }}</p>
      <p class="rke-canta">«{{ v.turno.cancion.title }}»</p>
      <div class="rke-tarjetas-res">
        <article v-for="id in v.cantan" :key="id" :class="['rke-res', { 'rke-res-gana': ganadorFin === id }]" :style="{ '--rk-c': mesa.color(id) }">
          <span v-if="ganadorFin === id" class="rke-copa" aria-label="Gana"><i class="rp-i rp-i-trophy" aria-hidden="true"></i></span>
          <span class="rke-avatar">{{ inicial(id) }}</span>
          <strong class="rke-res-nombre">{{ mesa.nombre(id) }}</strong>
          <template v-if="v.resultados[id]">
            <b class="rke-res-puntos">{{ fmtPuntos(contados[id] ?? 0) }}</b>
            <span class="rke-estrellas" :aria-label="`${v.resultados[id].estrellas} de 5 estrellas`">
              <i v-for="k in 5" :key="k" :class="{ on: k <= v.resultados[id].estrellas }" :style="{ animationDelay: `${0.9 + k * 0.15}s` }">★</i>
            </span>
            <span v-if="esRecord(id)" class="rke-nuevo-record">¡Nuevo récord!</span>
            <span class="rke-desglose">
              <span v-for="d in DESGLOSE" :key="d.k"><small>{{ d.nombre }}</small><span class="rke-barrita"><i :style="{ width: `${Math.round(v.resultados[id][d.k] * 100)}%` }"></i></span><b>{{ Math.round(v.resultados[id][d.k] * 100) }} %</b></span>
            </span>
            <p class="rke-comentario">{{ v.resultados[id].comentario }}</p>
            <small class="rke-res-extra">{{ v.resultados[id].perfectas }} notas perfectas · racha de {{ v.resultados[id].comboMax }}</small>
          </template>
        </article>
      </div>
      <p v-if="v.turno.modo === 'dueto' && v.cantan.length === 2 && v.resultados[v.cantan[0]] && v.resultados[v.cantan[1]]" class="rke-sub">
        Entre los dos: <b>{{ fmtPuntos(Math.round((v.resultados[v.cantan[0]].puntos + v.resultados[v.cantan[1]].puntos) / 2)) }}</b>
      </p>
      <ol v-if="sesion.length > 1" class="rke-sesion" aria-label="Marcador de la sesión">
        <li v-for="(s, i) in sesion.slice(0, 6)" :key="s.id" :style="{ '--rk-c': mesa.color(s.id) }">
          <span class="rke-sesion-pos">{{ i + 1 }}</span><span class="rke-avatar rke-avatar-s">{{ inicial(s.id) }}</span>
          <span class="rke-sesion-nombre">{{ mesa.nombre(s.id) }}</span><b>{{ fmtPuntos(s.total) }}</b><small>{{ s.cantadas }} {{ s.cantadas === 1 ? 'canción' : 'canciones' }}</small>
        </li>
      </ol>
      <p class="rke-sub">{{ siguienteTexto }}</p>
      <div class="rke-acciones"><button class="rke-btn rke-btn-grande" @click="escenario.ya()">Siguiente <template v-if="v.cuenta">({{ v.cuenta }})</template></button></div>
    </section>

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
import { lineaEn, quienCanta } from './actuacion'
import { rellenoLinea } from './letra'
import { notaEn, plegar, tonoEn } from './melodia'
import type { Escenario } from './escenario'
import { fmtPuntos, ganador, marcadorSesion } from './mesa'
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

const fmtAjuste = (s: number) => `${s > 0 ? '+' : '−'}${Math.abs(s).toFixed(1).replace('.', ',')} s`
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

// ---- the score ----
const DESGLOSE = [{ k: 'afinacion', nombre: 'Afinación' }, { k: 'ritmo', nombre: 'Ritmo' }, { k: 'constancia', nombre: 'Constancia' }] as const
const rachaDe = (ids: string[]) => Math.max(0, ...ids.map((id) => v.marcador[id]?.racha || 0))
/** the duel's second round: what to beat */
const aBatir = computed(() => {
  if (v.turno?.modo !== 'duelo' || v.ronda < 1 || !v.puntua) return ''
  const primero = v.turno.cantantes[0]
  const r = v.resultados[primero]
  return r ? `${mesa.nombre(primero)} ha hecho ${fmtPuntos(r.puntos)}. ¿Podrá ${mesa.nombre(v.cantan[0] || '')} superarlo?` : ''
})
const hayResultados = computed(() => v.puntua && v.cantan.some((id) => v.resultados[id]))
const ganadorFin = computed(() => (v.turno ? ganador({ modo: v.turno.modo, cantantes: v.cantan, puntos: Object.fromEntries(Object.entries(v.resultados).map(([id, r]) => [id, r.puntos])) }) : null))
const titularResultado = computed(() => {
  if (v.turno?.modo === 'duelo') return ganadorFin.value ? `¡Gana ${mesa.nombre(ganadorFin.value)}!` : '¡Empate!'
  const mejor = Math.max(...v.cantan.map((id) => v.resultados[id]?.puntos || 0))
  return mejor >= 9000 ? '¡Increíble!' : mejor >= 7500 ? '¡Bravo!' : mejor >= 5000 ? '¡Muy bien!' : '¡Gracias!'
})
/** the best of the song before, beaten by this one (and the best of this time) */
function esRecord(id: string) {
  const r = v.resultados[id]
  if (!r || r.puntos <= 0 || (v.record && r.puntos <= v.record.puntos)) return false
  return v.cantan.every((o) => o === id || (v.resultados[o]?.puntos ?? 0) < r.puntos)
}
const sesion = computed(() => (v.fase === 'fin' ? marcadorSesion(mesa.state.historico, v.sesionDesde) : []))
/** the score counting up on the results */
const contados = ref<Record<string, number>>({})
let contarRaf = 0
watch(() => v.fase === 'fin' && hayResultados.value, (si) => {
  cancelAnimationFrame(contarRaf)
  contados.value = {}
  if (!si) return
  const t0 = performance.now()
  const paso = () => {
    const x = Math.min(1, (performance.now() - t0) / 1600)
    const e = 1 - (1 - x) ** 3
    contados.value = Object.fromEntries(Object.entries(v.resultados).map(([id, r]) => [id, Math.round(r.puntos * e)]))
    if (x < 1) contarRaf = requestAnimationFrame(paso)
  }
  contarRaf = requestAnimationFrame(paso)
}, { immediate: true })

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
  // word by word: as the separated voice sings the line (its silences hold it)
  const cur0 = p.lineas[i]
  const fill = p.aproximada || !cur0 ? 0
    : rellenoLinea(cur0.text, cur0.t, Math.min(p.lineas[i + 1]?.t ?? v.duracion, cur0.t + 10), p.notas, t)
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
  for (let k = 0; k < p.notas.length; k++) {
    const nota = p.notas[k]
    if (nota.b < t - ATRAS) continue
    if (nota.a > t + DELANTE) break
    const n = enRango(nota.n)
    const xa = X(nota.a)
    const xb = X(nota.b)
    const y = Y(n) - h / 2
    const ahora = nota.a <= t && nota.b >= t
    // a note sung: gold if it was perfect, its colour if it went well, faint if it did not
    const q = p.calidad[k]
    const dorada = !isNaN(q) && q >= 0.88
    g.globalAlpha = nota.b >= t ? 1 : isNaN(q) ? 0.35 : q >= 0.5 ? 0.95 : 0.22
    g.fillStyle = dorada ? '#ffd23f' : colorNota(nota.a)
    g.shadowColor = g.fillStyle
    g.shadowBlur = ahora ? 22 * dpr : dorada ? 16 * dpr : 0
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
