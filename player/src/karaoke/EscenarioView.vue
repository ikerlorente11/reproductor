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
        <button v-if="v.fase === 'cantando'" class="rke-btn"
                :title="v.acabada ? 'Terminar y ver la nota' : 'Terminar aquí: lo que queda cuenta como no cantado'" @click="escenario.terminar()">
          <i class="rp-i rp-i-check" aria-hidden="true"></i> Terminar
        </button>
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
            <span v-else class="rke-etq">Nivel {{ NOMBRE_NIVEL[nivelDe(v.turno)].toLowerCase() }}</span>
            <span v-if="dificultad" class="rke-etq"><EstrellasDificultad :dificultad="dificultad" suelta /></span>
            <span v-if="v.turno.letra === 'no' && !v.letra && v.turno.encaje !== 'oida'" class="rke-etq rke-etq-ojo">Sin letra</span>
          </span>
        </span>
      </div>
      <div v-if="v.fase === 'cargando'" class="rke-cuenta"><span class="rp-spin"></span></div>
      <div v-else-if="v.cuenta != null" class="rke-cuenta" :key="v.cuenta">{{ v.cuenta }}</div>
      <div v-else-if="v.letra" class="rke-preparando">
        <p>{{ v.letra.modelo ? 'Descargando lo que escucha la letra (1,6 GB, solo la primera vez)' : 'Cuadrando la letra con la voz' }}… {{ Math.round(v.letra.progreso * 100) }} %</p>
        <span class="rke-progreso"><i :style="{ width: `${Math.round(v.letra.progreso * 100)}%` }"></i></span>
      </div>
      <div v-else class="rke-preparando">
        <p>{{ v.error || `Preparándose… ${Math.round((v.preparando || 0) * 100)} %` }}</p>
        <span v-if="!v.error" class="rke-progreso"><i :style="{ width: `${Math.round((v.preparando || 0) * 100)}%` }"></i></span>
      </div>
      <p v-if="v.error && v.cuenta != null" class="rke-error">{{ v.error }}</p>
      <p v-if="aBatir" class="rke-reto">{{ aBatir }}</p>
      <p v-if="!v.microAjustado && v.puntua && v.ronda === 0 && !aBatir" class="rke-consejo">Consejo: calibra el micro en la Mesa («Calibrar el micro») para estar seguro de que te oye bien y de que tu voz cuadra con lo que suena.</p>
      <p v-else-if="v.record && v.puntua" class="rke-reto"><i class="rp-i rp-i-trophy" aria-hidden="true"></i> Récord de la canción: <b>{{ fmtPuntos(v.record.puntos) }}</b> · {{ mesa.nombre(v.record.quien) }}</p>
      <div class="rke-acciones">
        <button v-if="v.cuenta" class="rke-btn rke-btn-grande" @click="escenario.ya()"><i class="rp-i rp-i-play" aria-hidden="true"></i> ¡Ya!</button>
        <button v-if="v.letra" class="rke-btn" title="La letra puede no ir al compás, o no salir" @click="escenario.ya()">Cantarla ya, sin esperar</button>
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
        <p v-if="v.microMudo" class="rke-mudo"><i class="rp-i rp-i-mic" aria-hidden="true"></i> El micro ({{ v.micro }}) no oye nada: ¿está silenciado?</p>
        <p v-if="v.puntua && rachaDe(cantaAhora) >= 4" class="rke-racha">{{ rachaDe(cantaAhora) }} notas seguidas</p>
      </div>
      <div class="rke-letra" aria-live="off">
        <p v-if="entrada" class="rke-entrada">{{ entrada }}</p>
        <p ref="actual" :class="['rke-linea', 'rke-linea-actual', { 'rke-aprox': partitura?.aproximada }]" :style="{ '--rk-c': colorLinea(linea) }">{{ textoLinea(linea) }}</p>
        <p class="rke-linea rke-linea-siguiente" :style="{ '--rk-c': colorLinea(linea + 1) }">{{ textoLinea(linea + 1) }}</p>
        <p v-if="!partitura?.lineas.length" class="rke-sinletra">Sin letra: sigue las notas</p>
        <button v-if="v.acabada && v.puntua" class="rke-btn rke-btn-grande rke-vernota" @click="escenario.terminar()">
          <i class="rp-i rp-i-trophy" aria-hidden="true"></i> {{ v.ronda < v.rondas - 1 ? 'Terminar la ronda' : 'Ver la nota' }}
        </button>
      </div>
      <span class="rke-avance"><i ref="barra"></i></span>
    </section>

    <!-- sung -->
    <section v-else-if="v.fase === 'fin' && v.turno && hayResultados" class="rke-resultados">
      <p class="rke-kicker">{{ titularResultado }}</p>
      <p class="rke-canta">«{{ v.turno.cancion.title }}» <small class="rke-nivel-res">· nivel {{ NOMBRE_NIVEL[nivelDe(v.turno)].toLowerCase() }}</small></p>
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
      <div class="rke-acciones"><button class="rke-btn rke-btn-grande" @click="escenario.ya()">Siguiente</button></div>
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
      <p v-if="v.turno.diversion" class="rke-sub">Cantada en modo diversión: sin puntos.</p>
      <p v-else-if="!v.puntua" class="rke-sub">Sin nota: no se pudo medir su melodía.</p>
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
import { finCanto, lineaMostrada, rellenoLinea, rellenoPalabras } from './letra'
import { notaEn, plegar, tonoEn } from './melodia'
import { distancia } from './puntuacion'
import type { Escenario } from './escenario'
import { fmtPuntos, ganador, marcadorSesion, nivelDe, NOMBRE_NIVEL } from './mesa'
import EstrellasDificultad from './EstrellasDificultad.vue'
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
/** how hard the song is to sing, once measured */
const dificultad = computed(() => (v.turno ? mesa.dificultadGuardada(v.turno.cancion.key) : null))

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
const ANCHO_MAX = 1600
/** what is on the page now, not to write it again when it is the same */
const pintado = { pct: -1, linea: -2, avance: -1 }
let raf = 0
/** the light of the voice: where it is (MIDI), how bright, and when it was drawn last */
const bola = { m: NaN, a: 0.3, ms: 0 }
function dibujar() {
  raf = requestAnimationFrame(dibujar)
  const p = partitura.value
  const c = lienzo.value
  if (!p || !c) return
  const t = escenario.tiempo()

  // the lyrics: the line sounding, filled as it goes (one still sung stays while an early ♪ comes); before a line, how
  // long until it starts
  const i = p.aproximada ? lineaEn(p.lineas, t) : lineaMostrada(p.lineas, p.notas, t)
  if (i !== linea.value) linea.value = i
  const cur = p.lineas[i]
  const finCur = cur && !p.aproximada ? finCanto(p.lineas, i, p.notas) : 0
  // word by word: as the separated voice sings the line (its silences hold it)
  const fill = p.aproximada || !cur ? 0 : cur.palabras?.length ? rellenoPalabras(cur, t) : rellenoLinea(cur.text, cur.t, Math.max(cur.t + 0.5, finCur), p.notas, t)
  // only when it moves: each change paints the line's letters again, and on a TV they are big
  const pct = Math.round(fill * 250) / 2.5
  if (actual.value && (pct !== pintado.pct || i !== pintado.linea)) { pintado.pct = pct; pintado.linea = i; actual.value.style.setProperty('--rk-p', `${pct}%`) }
  const prox = p.lineas[i + 1]
  const hueco = prox ? prox.t - t : 0
  const sinCantar = i < 0 || (cur && !cur.text.trim()) || (cur && (p.aproximada ? t - cur.t > 6 : t > finCur + 0.3))
  entrada.value = prox && sinCantar && hueco > 0 && hueco <= 4 ? '●'.repeat(Math.ceil(hueco)) : i < 0 && prox ? '♪ Intro' : ''
  const av = v.duracion ? Math.round(Math.min(1, t / v.duracion) * 1000) / 1000 : 0
  if (barra.value && av !== pintado.avance) { pintado.avance = av; barra.value.style.transform = `scaleX(${av})` }

  // the canvas, at the screen's pixels up to ANCHO_MAX across: on a 4K TV (often drawn by a laptop's own graphics) the
  // rest is scaling, that costs nothing and is not seen from the sofa
  const dpr = Math.min(window.devicePixelRatio || 1, ANCHO_MAX / Math.max(1, c.clientWidth))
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

  const h = Math.max(6 * dpr, alto * 0.62)
  dibujarVoz(g, p, t, X, Y, enRango, h)

  // the notes: the bar's outline, filled where it is sung in tune as it goes (gold all of it once it was perfect); those
  // the voice sings with no words (a long «uoooo») faint, to sing them or not
  const cantado = escenario.cantado
  const hop = p.hop
  for (let k = 0; k < p.notas.length; k++) {
    const nota = p.notas[k]
    // the voice with no words there (a choir, a hum in a break): nothing to sing, nothing to see
    if (nota.b < t - ATRAS || p.opcional[k]) continue
    if (nota.a > t + DELANTE) break
    const n = enRango(nota.n)
    const xa = X(nota.a)
    const w = Math.max(h, X(nota.b) - xa)
    const y = Y(n) - h / 2
    const color = colorNota(nota.a)
    const q = p.calidad[k]
    const dorada = !isNaN(q) && q >= 0.88
    const ahora = nota.a <= t && nota.b >= t
    // a glow: a wider bar, faint, under it (a real blur, for each bar and frame, is what made a TV stutter)
    if (dorada || ahora) {
      const m = h * 0.28
      g.globalAlpha = 0.2
      g.fillStyle = dorada ? '#ffd23f' : color
      redondo(g, xa - m, y - m, w + 2 * m, h + 2 * m, h / 2 + m)
      g.fill()
    }
    // the bar, empty: its inside faint, its edge in its colour
    redondo(g, xa, y, w, h, h / 2)
    g.globalAlpha = nota.b < t && !isNaN(q) && q < 0.25 ? 0.14 : 0.26
    g.fillStyle = dorada ? '#ffd23f' : color
    g.fill()
    g.globalAlpha = nota.b < t ? 0.45 : 0.9
    g.lineWidth = Math.max(1.5, 2 * dpr)
    g.strokeStyle = dorada ? '#ffd23f' : color
    g.stroke()
    if (dorada) {
      g.globalAlpha = 1
      g.fill()
      continue
    }
    // filled where the voice was on the note (an octave up or down is the same note), up to now
    if (!cantado || nota.a > t) continue
    const ka = Math.round(nota.a / hop)
    const kb = Math.min(Math.round(nota.b / hop), Math.round(t / hop))
    g.save()
    redondo(g, xa, y, w, h, h / 2)
    g.clip()
    g.globalAlpha = 1
    g.fillStyle = color
    let desde = -1
    for (let f = ka; f <= kb; f++) {
      const bien = f < kb && afinadoEn(cantado, f, nota.n)
      if (bien && desde < 0) desde = f
      else if (!bien && desde >= 0) { g.fillRect(X(desde * hop), y, X(f * hop) - X(desde * hop) + 1, h); desde = -1 }
    }
    g.restore()
  }
  g.globalAlpha = 1

  // the singer's voice now: a light always on the line of now. It glides to the note sung (brought to its octave) and,
  // while nobody sings (or between two syllables), stays where it was and dims slowly, so it never blinks
  const voz = escenario.voz
  let destino = NaN
  for (let j = voz.length - 1; j >= 0 && voz[j].t >= t - 0.25; j--) {
    if (isNaN(voz[j].m)) continue
    const objetivo = notaEn(p.notas, voz[j].t, 0.25)?.n ?? tonoEn(p.tono, p.hop, voz[j].t)
    destino = enRango(isNaN(objetivo) ? voz[j].m : plegar(voz[j].m, objetivo))
    break
  }
  const ahoraMs = performance.now()
  const dt = bola.ms ? Math.min(0.1, (ahoraMs - bola.ms) / 1000) : 0
  bola.ms = ahoraMs
  if (isNaN(bola.m)) bola.m = isNaN(destino) ? (min + max) / 2 : destino
  else if (!isNaN(destino)) bola.m += (destino - bola.m) * (1 - Math.exp(-dt * 16))
  bola.a += ((isNaN(destino) ? 0.3 : 1) - bola.a) * (1 - Math.exp(-dt * (isNaN(destino) ? 2.5 : 12)))
  const yb = Y(Math.max(min, Math.min(max, bola.m)))
  const rb = Math.max(5 * dpr, h * 0.42)
  const disco = (r: number, alfa: number, color: string) => { g.globalAlpha = alfa; g.fillStyle = color; g.beginPath(); g.arc(x0, yb, r, 0, Math.PI * 2); g.fill() }
  const halo = colorLinea(i)
  disco(rb * 2.6, 0.12 * bola.a, halo)
  disco(rb * 1.8, 0.25 * bola.a, halo)
  disco(rb, bola.a, '#ffffff')
  g.globalAlpha = 1

  // now
  g.fillStyle = 'rgba(255,255,255,.85)'
  g.fillRect(x0 - dpr, 0, 2 * dpr, H)
}
/**
 * The singer's voice, where it fell, as pills like the notes': on a note and in tune it is the note that fills (above);
 * off it (out of tune, or where there is no note), a faint pill at the pitch sung, brought to the note's octave. A pill
 * is a run of the voice on the same semitone (it does not jump for a wobble under ¾ of one).
 */
function dibujarVoz(g: CanvasRenderingContext2D, p: NonNullable<typeof escenario.partitura>, t: number, X: (s: number) => number,
  Y: (n: number) => number, enRango: (n: number) => number, h: number) {
  const voz = escenario.voz
  if (!voz.length) return
  let seg: { a: number; b: number; fila: number; color: string } | null = null
  const pintar = () => {
    if (seg && seg.b - seg.a >= 0.05) {
      const xa = X(seg.a)
      const w = Math.max(h, X(seg.b) - xa)
      g.fillStyle = seg.color
      redondo(g, xa, Y(seg.fila) - h / 2, w, h, h / 2)
      g.fill()
    }
    seg = null
  }
  g.save()
  g.globalAlpha = 0.34
  for (const pt of voz) {
    if (pt.t < t - ATRAS || pt.t > t) continue
    if (isNaN(pt.m)) { pintar(); continue }
    const k = indiceNota(p.notas, pt.t)
    const nota = k >= 0 ? p.notas[k] : null
    // in tune on a note that counts: the note fills, nothing to draw here
    if (nota && !p.opcional[k] && distancia(pt.m, nota.n) <= 100) { pintar(); continue }
    const objetivo = nota?.n ?? tonoEn(p.tono, p.hop, pt.t)
    const m = enRango(isNaN(objetivo) ? pt.m : plegar(pt.m, objetivo))
    if (seg && (Math.abs(m - seg.fila) >= 0.75 || pt.t - seg.b > 0.05)) pintar()
    if (!seg) seg = { a: pt.t, b: pt.t, fila: Math.round(m), color: colorNota(pt.t) }
    seg.b = pt.t + p.hop
  }
  pintar()
  g.restore()
}

/** The index of the note sounding at `t` (-1: none), by binary search. */
function indiceNota(ns: { a: number; b: number }[], t: number): number {
  let lo = 0
  let hi = ns.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (ns[mid].b < t) lo = mid + 1
    else if (ns[mid].a > t) hi = mid - 1
    else return mid
  }
  return -1
}

/** Whether the voice was on note `n` at frame `f` (within a semitone, any octave), allowing it a few frames late or early. */
function afinadoEn(voz: Float32Array, f: number, n: number): boolean {
  for (let j = f - 3; j <= f + 3; j++) if (j >= 0 && j < voz.length && !isNaN(voz[j]) && distancia(voz[j], n) <= 100) return true
  return false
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
  if (f === 'cantando') { linea.value = -1; pintado.pct = -1; pintado.linea = -2; pintado.avance = -1; bola.m = NaN; bola.a = 0.3; bola.ms = 0; nextTick(() => { raf = requestAnimationFrame(dibujar) }); moverse() }
  else quieto.value = false
}, { immediate: true })

function tecla(e: KeyboardEvent) {
  if (e.key === 'Escape' && viendoCola.value) { viendoCola.value = false; e.preventDefault() }
  else if ((e.key === ' ' || e.key === 'Enter') && (v.fase === 'siguiente' || v.fase === 'fin') && !viendoCola.value) { escenario.ya(); e.preventDefault() }
}
onMounted(() => addEventListener('keydown', tecla))
onBeforeUnmount(() => { cancelAnimationFrame(raf); clearTimeout(quietoTimer); removeEventListener('keydown', tecla) })
</script>
