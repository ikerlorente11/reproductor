<template>
  <!-- one round button, as Spotify's download one: empty (not here), its number of songs missing, turning while it saves,
       full and green once it is all here -->
  <!-- while it saves, touching it stops it (what is saved stays) -->
  <button v-if="offline && paths.length && busy" class="rp-act on" :title="`Guardando una copia en ${here}: ${done} de ${paths.length}. Pulsa para parar`"
          :aria-label="`Guardando una copia en ${here}: ${done} de ${paths.length}. Parar`" @click="stop">
    <span class="rp-spin"></span><span class="rp-act-count">{{ done }}/{{ paths.length }}</span>
  </button>
  <button v-else-if="offline && paths.length && done === paths.length" class="rp-act on"
          :title="`Guardado en ${here}: suena sin conexión${kept ? '; lo que se añada a la lista también se guarda' : ''}. Pulsa para quitar la copia (seguirá en ${cloud || 'tu nube'})`"
          :aria-label="`Copia en ${here}: quitarla`" @click="drop">
    <i class="rp-i rp-i-saved" aria-hidden="true"></i><i :class="['rp-i', 'rp-act-where', deviceIcon]" aria-hidden="true"></i>
  </button>
  <button v-else-if="offline && paths.length" class="rp-act"
          :title="done ? `${done} de ${paths.length} guardadas en ${here}. Pulsa para guardar las que faltan` : `Guardar una copia en ${here} para escuchar sin conexión (seguirá también en ${cloud || 'tu nube'})`"
          :aria-label="done ? `Guardar en ${here} lo que falta (${paths.length - done})` : `Guardar una copia en ${here}`" @click="save">
    <i class="rp-i rp-i-save" aria-hidden="true"></i><i :class="['rp-i', 'rp-act-where', deviceIcon]" aria-hidden="true"></i><span v-if="done" class="rp-act-count">{{ paths.length - done }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { ask } from '../lib/ask'
import { useStore } from '../lib/store'

/** An album's or a playlist's songs kept on this device (an app connected to a server). A playlist's can also be «kept»
 *  (what is added to it later comes down by itself): that option is in its «⋯» (PlaylistView, `keepList`). */
const props = defineProps<{ paths: string[]; listId?: number }>()
const { offline, notify, here, cloud } = useStore()
/** the device it keeps the copy on, drawn small at its corner (it is not «Bajar a tu nube», the cloud's) */
const deviceIcon = /tel[eé]fono/i.test(here) ? 'rp-i-phone' : 'rp-i-computer'
const done = computed(() => props.paths.filter((p) => offline?.has(p)).length)
const kept = computed(() => !!props.listId && !!offline?.isKept(props.listId))
const busy = computed(() => !!offline && props.paths.some((p) => offline.state.queued.has(p)))
watch(() => props.paths.join('\n'), () => { offline?.check(props.paths).catch(() => {}) }, { immediate: true })
/** Once it stops, what could not be kept is said (before, the button only went back to its count, as if stopped). */
watch(busy, (now, before) => {
  if (!before || now || !offline) return
  const failed = props.paths.filter((p) => offline.state.failed[p])
  if (!failed.length) return
  const first = `«${songName(failed[0])}»: ${offline.state.failed[failed[0]]}`
  notify(failed.length === 1 ? `No se pudo guardar ${first}.`
    : `No se pudieron guardar ${failed.length} canciones en ${here} (${first}…). Las tienes en Descargas.`, true)
})
const songName = (path: string) => (path.split('/').pop() || path).replace(/\.[^.]+$/, '')

async function save() {
  try {
    const n = await offline!.download(props.paths)
    if (n) notify(`Guardando una copia de ${n} ${n === 1 ? 'canción' : 'canciones'} en ${here}.`)
  } catch (err: any) { notify(err?.message || String(err), true) }
}
/** Stops saving (what is saved stays here); a list kept here is no longer kept, so it does not start again by itself. */
async function stop() {
  const left = props.paths.length - done.value
  if (!(await ask(`¿Dejar de guardar en ${here}? Faltan ${left} ${left === 1 ? 'canción' : 'canciones'}. Lo ya guardado se queda.`, 'Parar', true))) return
  try {
    await offline!.cancel(props.paths, props.listId ? [props.listId] : [])
    notify(`Parado. Lo ya guardado se queda en ${here}.`)
  } catch (err: any) { notify(err?.message || String(err), true) }
}
async function drop() {
  if (!(await ask(`¿Quitar la copia de ${here}? La música sigue en ${cloud || 'tu nube'}; solo dejará de sonar sin conexión.`, 'Quitar', true))) return
  if (props.listId) offline!.setKept(props.listId, false)
  try { await offline!.remove(props.paths); notify(`Copia quitada de ${here}.`) } catch (err: any) { notify(err?.message || String(err), true) }
}
</script>

<script lang="ts">
import type { Offline } from '../lib/offline'
/** A playlist kept on the device (on: it saves what it lacks now, and what is added later by itself). */
export async function keepList(offline: Offline, listId: number, paths: string[], on: boolean, notify: (text: string, error?: boolean) => void, here = 'este equipo') {
  offline.setKept(listId, on)
  if (!on) {
    // what was on its way for it stops (what is saved stays)
    if (offline.cancellable) {
      const waiting = paths.some((p) => offline.state.queued.has(p))
      await offline.cancel(paths).catch(() => {})
      if (waiting) notify(`Esta lista ya no se guarda en ${here}. Lo ya guardado se queda.`)
    }
    return
  }
  try {
    const n = await offline.download(paths)
    if (n) notify(`Guardando una copia de ${n} ${n === 1 ? 'canción' : 'canciones'} en ${here}.`)
  } catch (err: any) { notify(err?.message || String(err), true) }
}
</script>
