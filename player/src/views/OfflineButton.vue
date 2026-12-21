<template>
  <!-- one round button, as Spotify's download one: empty (not here), its number of songs missing, turning while it saves,
       full and green once it is all here -->
  <!-- while it saves (or waits for the cloud to get it, to save it then), touching it stops it (what is saved stays) -->
  <button v-if="shown && busy" class="rp-act on" :title="busyText"
          :aria-label="busyText" @click="stop">
    <span class="rp-spin"></span><span v-if="paths.length" class="rp-act-count">{{ done }}/{{ total }}</span>
  </button>
  <button v-else-if="shown && complete" class="rp-act on"
          :title="`Guardado en ${here}: suena sin conexión${kept ? '; lo que se añada también se guarda' : ''}. Pulsa para quitar la copia (seguirá en ${cloud || 'tu nube'})`"
          :aria-label="`Copia en ${here}: quitarla`" @click="drop">
    <i class="rp-i rp-i-saved" aria-hidden="true"></i><i :class="['rp-i', 'rp-act-where', deviceIcon]" aria-hidden="true"></i>
  </button>
  <button v-else-if="shown" class="rp-act" :title="saveText" :aria-label="saveText" @click="save">
    <i class="rp-i rp-i-save" aria-hidden="true"></i><i :class="['rp-i', 'rp-act-where', deviceIcon]" aria-hidden="true"></i><span v-if="done" class="rp-act-count">{{ left }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { ask } from '../lib/ask'
import type { Wanted } from '../lib/offline'
import { useStore } from '../lib/store'

/** An album's, an artist's or a playlist's songs kept on this device (an app connected to a server). A playlist's can also
 *  be «kept» (what is added to it later comes down by itself): that option is in its «⋯» (PlaylistView, `keepList`).
 *  With `wanted`, what is not in the cloud yet can be saved here too, in one touch: `missing` songs are not in the cloud
 *  (the button says `want` and the page asks the cloud for them), `coming` ones are on their way there; once they reach
 *  it they are copied here by themselves (Offline.syncWanted). */
const props = withDefaults(defineProps<{ paths: string[]; listId?: number; wanted?: Wanted; missing?: number; coming?: number }>(), { missing: 0, coming: 0 })
const emit = defineEmits<{ want: [] }>()
const { offline, notify, here, cloud, api } = useStore()
/** the device it keeps the copy on, drawn small at its corner (it is not «Bajar a tu nube», the cloud's) */
const deviceIcon = /tel[eé]fono/i.test(here) ? 'rp-i-phone' : 'rp-i-computer'
/** what is not in the cloud yet counts only with a cloud (the PC's engine and the phone without a server download here) */
const missing = computed(() => (cloud && props.wanted ? props.missing : 0))
const coming = computed(() => (cloud && props.wanted ? props.coming : 0))
const shown = computed(() => !!offline && (props.paths.length > 0 || missing.value > 0 || coming.value > 0))
const done = computed(() => props.paths.filter((p) => offline?.has(p)).length)
const total = computed(() => props.paths.length + missing.value + coming.value)
const left = computed(() => total.value - done.value)
const complete = computed(() => props.paths.length > 0 && left.value === 0)
const wanting = computed(() => !!props.wanted && !!offline?.isWanted(props.wanted))
const kept = computed(() => (!!props.listId && !!offline?.isKept(props.listId)) || (props.wanted?.k === 'artist' && wanting.value))
const copying = computed(() => !!offline && props.paths.some((p) => offline.state.queued.has(p)))
/** waiting for the cloud to get it, to copy it here then */
const waiting = computed(() => wanting.value && coming.value > 0)
const busy = computed(() => copying.value || waiting.value)
const busyText = computed(() => (copying.value
  ? `Guardando una copia en ${here}: ${done.value} de ${total.value}. Pulsa para parar`
  : `Bajando a ${cloud} para guardarlo en ${here} en cuanto llegue (${coming.value} ${coming.value === 1 ? 'canción' : 'canciones'}). Pulsa para no guardarlo aquí`))
const saveText = computed(() => {
  if (missing.value) return `Guardar en ${here}: se baja a ${cloud} y se copia aquí en cuanto llegue, para escucharlo sin conexión`
  return done.value ? `${done.value} de ${total.value} guardadas en ${here}. Pulsa para guardar las que faltan`
    : `Guardar una copia en ${here} para escuchar sin conexión (seguirá también en ${cloud || 'tu nube'})`
})
watch(() => props.paths.join('\n'), () => { offline?.check(props.paths).catch(() => {}) }, { immediate: true })
/** Once it stops, what could not be kept is said (before, the button only went back to its count, as if stopped). */
watch(copying, (now, before) => {
  if (!before || now || !offline) return
  const failed = props.paths.filter((p) => offline.state.failed[p])
  if (!failed.length) return
  const first = `«${songName(failed[0])}»: ${offline.state.failed[failed[0]]}`
  notify(failed.length === 1 ? `No se pudo guardar ${first}.`
    : `No se pudieron guardar ${failed.length} canciones en ${here} (${first}…). Las tienes en Descargas.`, true)
})
const songName = (path: string) => (path.split('/').pop() || path).replace(/\.[^.]+$/, '')

async function save() {
  // not in the cloud yet: the page asks the cloud for it (and calls `wanted` once it has)
  if (missing.value) { emit('want'); return }
  try {
    // on its way to the cloud, or an artist (what is downloaded of them later): copied here once it arrives
    if (props.wanted && (coming.value || props.wanted.k === 'artist')) {
      offline!.want(props.wanted)
      if (coming.value) notify(`Se guardará en ${here} en cuanto llegue a ${cloud}.`)
    }
    const n = await offline!.download(props.paths)
    if (n) notify(`Guardando una copia de ${n} ${n === 1 ? 'canción' : 'canciones'} en ${here}.`)
  } catch (err: any) { notify(err?.message || String(err), true) }
}
/** Stops saving (what is saved stays here); a list kept here is no longer kept, so it does not start again by itself. */
async function stop() {
  const wasCopying = copying.value
  const text = wasCopying
    ? `¿Dejar de guardar en ${here}? Faltan ${left.value} ${left.value === 1 ? 'canción' : 'canciones'}. Lo ya guardado se queda.`
    : `¿No guardarlo en ${here}? Sigue bajándose a ${cloud}; solo no se copiará aquí.`
  if (!(await ask(text, 'Parar', true))) return
  try {
    if (props.wanted) offline!.unwant(props.wanted)
    if (wasCopying) await offline!.cancel(props.paths, props.listId ? [props.listId] : [])
    notify(wasCopying ? `Parado. Lo ya guardado se queda en ${here}.` : `No se guardará en ${here}; sigue bajándose a ${cloud}.`)
  } catch (err: any) { notify(err?.message || String(err), true) }
}
async function drop() {
  if (!(await ask(`¿Quitar la copia de ${here}? La música sigue en ${cloud || 'tu nube'}; solo dejará de sonar sin conexión.`, 'Quitar', true))) return
  if (props.listId) offline!.setKept(props.listId, false)
  if (props.wanted) offline!.unwant(props.wanted)
  try { await offline!.remove(props.paths); notify(`Copia quitada de ${here}.`) } catch (err: any) { notify(err?.message || String(err), true) }
}
// what is wanted here and already reached the cloud is copied at once (the page shows it now)
watch(() => props.paths.length, () => { if (wanting.value && offline) offline.syncWanted(api).catch(() => {}) })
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
