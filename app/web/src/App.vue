<template>
  <ReproductorShell :key="mode" :api="server?.api || pocket || undefined" :sl="server?.sl" :files="files" :device="device" :engine="null"
                    :offline="server ? offline : null" :view="view" :navigate="navigate" music-root="Música"
                    :cloud-name="server ? server.connection.name || 'tu nube' : 'este teléfono'" :me="server ? me : undefined"
                    :where="server ? 'tu nube' : pocket ? 'este teléfono' : undefined" here="este teléfono" :open-fetch="hostFetch">
    <template #settings>
      <SettingsView :device="device" :libraries="remotes" :version="version" :server="server?.connection || null" :server-error="serverError"
                    :saved="savedServer" :connect="connectServer" :disconnect="disconnectServer" :allowed="allowed"
                    :downloads="!!(server || pocket)" />
    </template>
  </ReproductorShell>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import {
  DeviceLibrary, Offline, RemoteLibraries, ReproductorShell, withRemotes, deviceId, play, pocketApi, queryFromView, setOutput, setSystem, viewFromQuery,
  type Api, type Files, type Me, type PocketSong, type View
} from 'reproductor-player'
import 'reproductor-player/ui.css'
import { androidDevice, androidOffline, androidSystem, cloud, host, hostFetch, hostUrl, info, nativeOutput, openUri, secrets, tellApp } from './lib/host'
import { connect, disconnect, resume, savedConnection, type Connection, type Server } from './lib/server'
import SettingsView from './SettingsView.vue'
import { rememberView, startView } from './lib/start'

/**
 * El Reproductor for Android: the shared app (reproductor-player) over the music of this phone (Android's media index,
 * read by the host) and, connected to a server of El Reproductor (Ajustes › Servidor), that server's El Reproductor:
 * the cloud's music, its downloads, its playlists, and this phone is one of the person's devices. The sound is
 * Android's own player (nativeOutput): it goes on with the screen off and shows in the notification and the lock screen.
 * Where the app is lives in the hash (#v=album&…), so the back button goes back.
 */
setOutput(nativeOutput)

/** the person's music servers (Subsonic, Jellyfin; Ajustes › Bibliotecas), their passwords in the app's secrets */
const remotes = new RemoteLibraries({
  get: (key) => secrets.get(`player:${key}`),
  set: (key, value) => secrets.set(`player:${key}`, value),
  delete: (key) => secrets.delete(`player:${key}`)
}, hostFetch, 'El Reproductor (Android)')
/** this phone's music, and the libraries' joined to it (each one more folder) */
const device = new DeviceLibrary(withRemotes(androidDevice(), remotes))
/** songs of the cloud kept on this phone */
const offline = new Offline(androidOffline(() => hostFeatures.value.includes('offline-cancel')))
const version = ref('')
const allowed = ref(true)

// ---- a server of its own (El Archivador's El Reproductor) ----
const server = shallowRef<Server | null>(null)
const serverError = ref('')
const savedServer = ref<Connection | null>(null)
/** without a server: the catalogue's pages answered in the app itself (pocket.ts), when the installed app can play
 *  from YouTube Music (and download to the phone, if it knows how) */
const pocket = shallowRef<Api | null>(null)
const mode = computed(() => (server.value ? 'server' : pocket.value ? 'pocket' : 'device'))
/** This phone among the person's devices (once connected to a server): «Android · Pixel 8». */
const me = reactive<Me>({ id: deviceId(), name: 'Android', kind: 'android' })
async function connectServer(c: Connection, password: string) {
  server.value = await connect(c, password, me.name)
  serverError.value = ''
}
async function disconnectServer() {
  if (server.value) await disconnect(server.value.connection)
  server.value = null
}

/** A missing folder or file: the pages expect `status: 404`. */
const failed = (err: any) => Object.assign(err instanceof Error ? err : new Error(String(err)), { status: err?.status === 404 ? 404 : err?.status })
/** The songs: this phone's by their id in the index; the server's by their path in its cloud (through the host). */
const files: Files = {
  async list(dir) {
    try { return await cloud.list(dir) } catch (err) { throw failed(err) }
  },
  async remove(path) {
    // a song downloaded without a server: out of the phone's music
    if (path.startsWith('pocket:')) return void await host('/host/dl/remove', { method: 'POST', body: JSON.stringify({ paths: [path] }) })
    try { await cloud.remove(path) } catch (err) { throw failed(err) }
  },
  async play(song, now) {
    if (song.device) return { url: device.backend.fileUrl(song.device) }
    if (song.path.startsWith('pocket:')) return { url: hostUrl(`/p/${song.path.slice('pocket:'.length)}`) }
    // a song one does not have (no file of it here nor in the cloud): the app's host finds it on YouTube Music and
    // relays its audio (Yt.kt)
    if (song.stream && !song.path) {
      const q = new URLSearchParams({ artist: song.stream.artist, title: song.stream.title, d: String(Math.round(song.stream.duration || 0)),
                                      ...(song.stream.isrc ? { isrc: song.stream.isrc } : {}),
                                      ...(song.stream.videos?.length ? { v: song.stream.videos.join(',') } : {}) })
      // about to sound: the host makes sure YouTube gives it to its end, or it is said now
      if (now && hostFeatures.value.includes('yt-check')) {
        const said = await host<{ ok: boolean; gone?: boolean; reason?: string }>(`/host/yt/check?${q}`)
        if (!said.ok) throw Object.assign(new Error(said.reason || 'YouTube Music no la da'), { missing: !!said.gone, reason: said.reason })
      }
      return { url: hostUrl(`/host/yt/q?${q}`) }
    }
    return { url: cloud.url(song.path) }
  },
  // only if the installed app knows how (one older than this page does not)
  get stream() { return canStream.value },
  prepare(songs) {
    const wanted = songs.filter((s) => s.stream).map((s) => ({ artist: s.stream!.artist, title: s.stream!.title, d: s.stream!.duration || 0, isrc: s.stream!.isrc || '',
                                                                    v: s.stream!.videos?.join(',') || '' }))
    if (wanted.length && canStream.value) host('/host/yt/prepare', { method: 'POST', body: JSON.stringify({ songs: wanted }) }).catch(() => {})
  }
}
/** the app's host can play songs from YouTube Music (it says so in /host/info) */
const canStream = ref(false)
/** what the installed app's host knows how to do (/host/info) */
const hostFeatures = ref<string[]>([])

const readHash = (): View => viewFromQuery(Object.fromEntries(new URLSearchParams(location.hash.replace(/^#/, ''))))
function navigate(next: View, replace = false) {
  const hash = '#' + new URLSearchParams(queryFromView(next)).toString()
  if (replace) history.replaceState(null, '', hash)
  else if (hash !== location.hash) history.pushState(null, '', hash)
  view.value = next
  rememberView(next)
}
// opened afresh (no page in the hash): the page chosen in Ajustes › Apariencia (lib/start.ts)
const view = ref<View>(location.hash.length > 1 ? readHash() : startView())
if (location.hash.length <= 1) history.replaceState(null, '', '#' + new URLSearchParams(queryFromView(view.value)).toString())
const onPop = () => { view.value = readHash(); rememberView(view.value) }

/** Links meant for a new tab (a song on YouTube, a source's page) open in the system's browser. */
function onLink(e: MouseEvent) {
  const a = (e.target as HTMLElement)?.closest?.('a[target="_blank"]') as HTMLAnchorElement | null
  if (!a || !/^https?:/.test(a.href)) return
  e.preventDefault()
  tellApp({ type: 'open-url', url: a.href })
}

/** A song another app opened with El Reproductor: on its own, or with the rest of its album when it is in the library. */
async function playUri(uri: string) {
  try {
    const track = await openUri(uri)
    const album = device.album(device.song(track).albumKey || '')
    const songs = album?.tracks.some((t) => t.id === track.id) ? device.songs(album.tracks) : [device.song(track)]
    play(songs, songs.find((s) => s.device === track.id) || songs[0], false)
  } catch (err: any) {
    console.error(err)
  }
}

onMounted(async () => {
  window.addEventListener('popstate', onPop)
  document.addEventListener('click', onLink, true)
  ;(window as any).__reproductorOpen = (uri: string) => playUri(uri)
  // a link to a page of the app (a notice touched: Reminders.kt): `reproductor://abrir?<the view>`
  ;(window as any).__reproductorLink = (uri: string) => {
    const query = uri.split('?')[1]
    if (query === undefined) return
    const go = () => navigate(viewFromQuery(Object.fromEntries(new URLSearchParams(query))))
    // the player over the whole screen closes first (its step back, as the system's back button)
    if (history.state?.rpFull) { window.addEventListener('popstate', go, { once: true }); history.back() } else go()
  }
  // the player over the whole screen paints the status bar in the colour of its cover
  window.addEventListener('reproductor:top', (e) => tellApp({ type: 'top', color: (e as CustomEvent).detail ?? null }))
  const about = await info().catch(() => null)
  if (about) {
    version.value = about.version
    allowed.value = about.library
    canStream.value = !!about.features?.includes('yt')
    hostFeatures.value = about.features || []
    setSystem(androidSystem(hostFeatures.value))
    if (canStream.value) {
      const downloads = about.features?.includes('dl') ? {
        download: (song: PocketSong) => host<{ path: string }>('/host/dl/song', { method: 'POST', body: JSON.stringify(song) }),
        remove: async (paths: string[]) => { await host('/host/dl/remove', { method: 'POST', body: JSON.stringify({ paths }) }) }
      } : null
      pocket.value = pocketApi(hostFetch, downloads)
    }
    if (about.device) me.name = `Android · ${about.device}`
  }
  // the server saved, if any (while developing, `?pocket` tries the app without it, leaving it saved): at once, as it
  // was left (its lists, what is kept on the phone), also without connection; then it is checked
  const saved = import.meta.env.DEV && new URLSearchParams(location.search).has('pocket') ? null : await savedConnection().catch(() => null)
  const quick = saved ? await resume(saved).catch(() => null) : null
  if (quick) server.value = quick
  const checked = saved ? checkServer(saved, quick) : null
  // opened on Descargas with nothing that downloads (no server, and this app's host cannot): Inicio instead
  if (view.value.v === 'downloads' && !server.value && !saved && !pocket.value) navigate({ v: 'home' }, true)
  await device.start().catch((err) => { device.state.error = String(err?.message || err) })
  remotes.start()
  tellApp({ type: 'ready' })
  await checked
})
/** The saved server asked (where its cloud is, the app's password still good). Opened already: it stays even without
 *  connection (its pages say so); only a password no longer good takes it away, to write it again in Ajustes. */
async function checkServer(saved: Connection, opened: Server | null) {
  try {
    const checked = await connect(saved, undefined, me.name)
    if (!opened) server.value = checked
  } catch (err: any) {
    serverError.value = `No se pudo conectar con ${saved.url}: ${err?.message || err}`
    savedServer.value = saved
    if (opened && err?.status === 401 && server.value === opened) server.value = null
  }
}
// the permission given later (the library reads it then): Ajustes stops asking for it
device.backend.onChanged((error) => { allowed.value = !error || !/permiso/.test(error) })
device.backend.onProgress((p) => { if (p.done > 0) allowed.value = true })
onBeforeUnmount(() => {
  window.removeEventListener('popstate', onPop)
  document.removeEventListener('click', onLink, true)
})
</script>
