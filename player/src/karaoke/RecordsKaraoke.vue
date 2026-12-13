<template>
  <section class="rk-historico" aria-label="Récords">
    <p v-if="!filas.length" class="rk-vacia">
      <i class="rp-i rp-i-trophy" aria-hidden="true"></i>
      <span>Aquí saldrá el récord de cada canción (la mejor nota y quién la hizo) en cuanto se cante alguna con puntuación.</span>
    </p>
    <template v-else>
      <ol class="rk-podio" aria-label="Los mejores de este equipo">
        <li v-for="(p, i) in podio" :key="p.id" :style="{ '--rk-c': mesa.color(p.id) }">
          <span class="rk-podio-pos">{{ i + 1 }}</span>
          <span class="rk-dot">{{ inicial(p.id) }}</span>
          <span class="rk-fila-main"><strong class="rp-ellipsis">{{ mesa.nombre(p.id) }}</strong>
            <small class="rp-muted">{{ p.records }} {{ p.records === 1 ? 'récord' : 'récords' }} · media {{ fmtPuntos(p.media) }}</small></span>
        </li>
      </ol>
      <ul class="rk-lista">
        <li v-for="f in filas" :key="f.clave" class="rk-fila">
          <img v-if="f.cancion.cover" :src="f.cancion.cover" alt="" class="rk-cover" loading="lazy" />
          <span v-else class="rk-cover rk-cover-none"><i class="rp-i rp-i-music" aria-hidden="true"></i></span>
          <span class="rk-fila-main">
            <strong class="rp-ellipsis">{{ f.cancion.title }}</strong>
            <small class="rp-muted rp-ellipsis">{{ f.cancion.artist }} · {{ f.veces }} {{ f.veces === 1 ? 'vez' : 'veces' }}</small>
          </span>
          <span class="rk-resultado">
            <span class="rk-pill" :style="{ '--rk-c': mesa.color(f.quien) }"><i class="rp-i rp-i-trophy" aria-hidden="true"></i> {{ mesa.nombre(f.quien) }}<b>{{ fmtPuntos(f.puntos) }}</b></span>
          </span>
          <span class="rk-acciones">
            <button class="rp-btn rp-small" @click="retar(f)"><i class="rp-i rp-i-mic" aria-hidden="true"></i> Batir el récord</button>
          </span>
        </li>
      </ul>
    </template>
    <FormaDialog v-if="retando" :cancion="retando.cancion" :inicial="{ modo: 'solo', cantantes: [], voz: false, diversion: false, nivel: ultimaForma().nivel }" titulo="Batir el récord"
                 boton="Añadir a la cola" @listo="anadir" @cerrar="retando = null" />
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useStore } from '../lib/store'
import { fmtPuntos, marcas, ultimaForma, useMesa, type CancionMesa, type Forma } from './mesa'
import FormaDialog from './FormaDialog.vue'

const { notify } = useStore()
const mesa = useMesa()
const inicial = (id: string) => (mesa.nombre(id).trim()[0] || '?').toUpperCase()

/** each song's record, the most recent songs first */
const filas = computed(() => {
  const records = mesa.records()
  const veces: Record<string, number> = {}
  const cancion: Record<string, CancionMesa> = {}
  for (const a of mesa.state.historico) {
    if (a.estado !== 'terminada') continue
    veces[a.cancion.key] = (veces[a.cancion.key] || 0) + 1
    cancion[a.cancion.key] ||= a.cancion
  }
  return Object.entries(records).map(([clave, r]) => ({ clave, ...r, cancion: cancion[clave], veces: veces[clave] || 1 }))
    .filter((f) => f.cancion).sort((a, b) => b.fecha - a.fecha)
})
/** who holds the most records (the ones still here) */
const podio = computed(() => {
  const n: Record<string, number> = {}
  for (const f of filas.value) n[f.quien] = (n[f.quien] || 0) + 1
  const m = marcas(mesa.state.historico)
  return Object.entries(n).filter(([id]) => mesa.participante(id)).map(([id, records]) => ({ id, records, media: m[id]?.media || 0 }))
    .sort((a, b) => b.records - a.records || b.media - a.media).slice(0, 3)
})

const retando = ref<{ cancion: CancionMesa } | null>(null)
function retar(f: { cancion: CancionMesa }) { retando.value = f }
function anadir(forma: Forma) {
  const c = retando.value?.cancion
  if (!c) return
  mesa.anadir(c, forma)
  retando.value = null
  notify(`«${c.title}» a la cola (${mesa.state.cola.length}.ª).`)
}
</script>
