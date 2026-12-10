<template>
  <span ref="root" class="rp-add">
    <!-- in a row, a small round one; in a page's header, one of its round buttons (the icon alone, its name on hover) -->
    <button :class="buttonClass || (small ? 'rp-mini rp-add-mini' : 'rp-act')" :title="title" :aria-label="title" :aria-expanded="open" @click.stop="toggle">
      <i :class="['rp-i', small && !buttonClass ? 'rp-i-add' : 'rp-i-add-list']" aria-hidden="true"></i>
    </button>
    <!-- a phone: the menu is a sheet from the bottom; touching outside it closes it -->
    <div v-if="open" class="rp-menu-backdrop" @click.stop="close()"></div>
    <div v-if="open" :class="['rp-menu', { 'rp-menu-up': up }]" role="menu" @click.stop>
      <p class="rp-menu-head rp-muted rp-small">Añadir {{ whatNow }} a…</p>
      <button v-for="l in mine.lists" :key="l.id" class="rp-menu-item" role="menuitem" :disabled="busy" @click="add(l.id)">
        <i class="rp-i rp-i-playlist" aria-hidden="true"></i> <span class="rp-ellipsis">{{ l.name }}</span>
      </button>
      <form class="rp-menu-new" @submit.prevent="create">
        <input v-model="newName" class="rp-input" placeholder="Nueva lista…" maxlength="120" aria-label="Nombre de la lista nueva" />
        <button class="rp-btn rp-small rp-primary" :disabled="!newName.trim() || busy">Crear</button>
      </form>
    </div>
  </span>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import type { Song } from '../lib/library'
import { addToList, createList, listById, mine } from '../lib/mine'
import { useStore } from '../lib/store'

/** Adds songs (one, an album, an artist's) to a playlist of yours, or to a new one. `load`: the songs, asked when added
 *  (an album of the catalogue: its songs had, and the rest to listen to); `what`: what they are, in words. */
const props = withDefaults(defineProps<{ songs: Song[]; small?: boolean; load?: () => Promise<Song[]>; what?: string; buttonClass?: string }>(),
                           { small: false, load: undefined, what: '', buttonClass: '' })
const { notify } = useStore()
const root = ref<HTMLElement>()
const open = ref(false)
const busy = ref(false)
const newName = ref('')
/** opens upwards when there is no room below (the last rows of a page, the player's bar) */
const up = ref(false)
const whatNow = computed(() => props.what || (props.songs.length === 1 ? 'la canción' : `${props.songs.length} canciones`))
const title = computed(() => `Añadir ${whatNow.value} a una lista`)
/** the songs to add (asked now, if they are asked when added); none: said so */
async function theSongs(): Promise<Song[] | null> {
  if (!props.load) return props.songs
  busy.value = true
  try {
    const songs = await props.load()
    if (!songs.length) notify('No tiene canciones que añadir.', true)
    return songs.length ? songs : null
  } catch (err: any) {
    notify(err?.message || String(err), true)
    return null
  } finally { busy.value = false }
}

function onOutside(e: MouseEvent) { if (root.value && !root.value.contains(e.target as Node)) close() }
function close() { open.value = false; document.removeEventListener('click', onOutside) }
function toggle() {
  if (open.value) return close()
  const r = root.value?.getBoundingClientRect()
  up.value = !!r && window.innerHeight - r.bottom < Math.min(340, 120 + 36 * mine.lists.length) && r.top > window.innerHeight - r.bottom
  open.value = true
  document.addEventListener('click', onOutside)
}
async function add(id: string) {
  const songs = await theSongs()
  if (!songs) return
  const n = addToList(id, songs)
  const name = listById(id)?.name || ''
  notify(n ? `Añadida${n === 1 ? '' : 's'} a «${name}».` : `Ya estaba${songs.length === 1 ? '' : 'n'} en «${name}».`)
  close()
}
async function create() {
  const songs = await theSongs()
  if (!songs) return
  const list = createList(newName.value, songs)
  newName.value = ''
  notify(`Lista «${list.name}» creada.`)
  close()
}
onBeforeUnmount(() => document.removeEventListener('click', onOutside))
</script>
