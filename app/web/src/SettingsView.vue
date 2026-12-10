<template>
  <SettingsMenu :sections="sections">
    <template #music>
      <section class="ra-box">
        <h2>Música del teléfono</h2>
        <template v-if="!allowed">
          <p class="rp-muted rp-small">El Reproductor necesita permiso para leer la música de este teléfono.</p>
          <div class="ra-actions"><button class="rp-btn rp-primary" @click="askPermission">Dar permiso</button></div>
          <p class="rp-muted rp-tiny">Si Android ya no lo pregunta: Ajustes de Android › Aplicaciones › El Reproductor › Permisos › Música y audio.</p>
        </template>
        <template v-else>
          <p class="rp-muted rp-small">Toda la música que Android tiene en el teléfono, por carpetas. Puedes quitar las que no quieras ver.</p>
          <ul v-if="localRoots.length" class="ra-roots">
            <li v-for="r in localRoots" :key="r">
              <i class="rp-i rp-i-folder" aria-hidden="true"></i>
              <span class="rp-ellipsis" :title="r">{{ short(r) }}</span>
              <span class="rp-muted rp-small">{{ countIn(r) }}</span>
              <button class="rp-mini" title="No ver esta carpeta (no se borra nada)" @click="remove(r)"><i class="rp-i rp-i-close" aria-hidden="true"></i></button>
            </li>
          </ul>
          <p v-else-if="lib.loaded" class="rp-muted">No hay música en el teléfono.</p>
          <div class="ra-actions">
            <button class="rp-btn" :disabled="lib.scanning" @click="device.backend.scan()">
              <span v-if="lib.scanning" class="rp-spin"></span><i v-else class="rp-i rp-i-refresh" aria-hidden="true"></i> Volver a leer
            </button>
            <button class="rp-btn" @click="showAll">Ver las carpetas quitadas</button>
            <span class="rp-muted rp-small">{{ lib.tracks.length }} {{ lib.tracks.length === 1 ? 'canción' : 'canciones' }} · {{ device.albums.length }} {{ device.albums.length === 1 ? 'disco' : 'discos' }} · {{ device.artists.length }} {{ device.artists.length === 1 ? 'artista' : 'artistas' }}</span>
          </div>
          <p v-if="lib.error" class="rp-banner rp-banner-error">{{ lib.error }}</p>
        </template>
      </section>
      <section class="ra-box"><LibrariesSettings :libraries="libraries" /></section>
    </template>
    <template #sound>
      <section class="ra-box"><SoundSettings /></section>
    </template>
    <template #eq>
      <section class="ra-box"><EqualizerPanel /></section>
    </template>
    <template #playback>
      <section class="ra-box"><PlaybackSettings /></section>
    </template>
    <template #server>
      <section class="ra-box">
        <template v-if="server">
          <p>Conectado a <strong>{{ server.name || server.url }}</strong> como <strong>{{ server.username }}</strong>.</p>
          <p class="rp-muted rp-small">Ves la música de tu nube, lo que descargas va a ella y este teléfono es uno más de tus dispositivos.</p>
          <p v-if="diaryShared" class="rp-muted rp-small">{{ diaryWords }}</p>
          <div class="ra-actions"><button class="rp-btn" :disabled="busy" @click="leave">Desconectar</button></div>
        </template>
        <form v-else class="ra-form" @submit.prevent="join">
          <p class="rp-muted rp-small">Conecta un servidor de El Reproductor (el de tu Archivador) para ver toda la música de tu nube, bajar a ella y
            seguir escuchando en otros dispositivos.</p>
          <label>Dirección<input v-model.trim="form.url" class="rp-input" placeholder="https://elreproductor.ejemplo.com" inputmode="url" autocapitalize="off" required /></label>
          <label>Usuario<input v-model.trim="form.username" class="rp-input" autocomplete="username" autocapitalize="off" required /></label>
          <label>Contraseña<input v-model="form.password" class="rp-input" type="password" autocomplete="current-password" required /></label>
          <label>Nombre <small class="rp-muted">(opcional)</small><input v-model.trim="form.name" class="rp-input" placeholder="El Archivador" /></label>
          <p class="rp-muted rp-tiny">La de tu cuenta de la nube. La app la usa una sola vez para crearse su propia contraseña de aplicación, que es la
            única que guarda (cifrada en el teléfono). Puedes quitársela desde tu nube cuando quieras.</p>
          <div class="ra-actions"><button class="rp-btn rp-primary" :disabled="busy"><span v-if="busy" class="rp-spin"></span> Conectar</button></div>
        </form>
        <p v-if="error || serverError" class="rp-banner rp-banner-error">{{ error || serverError }}</p>
      </section>
    </template>
    <template #look>
      <section class="ra-box">
        <h2>Tema</h2>
        <div class="rp-chips ra-theme" role="radiogroup" aria-label="Tema">
          <button v-for="t in THEMES" :key="t.value" :class="['rp-chip', { on: theme === t.value }]" role="radio" :aria-checked="theme === t.value"
                  @click="theme = t.value">
            <span v-if="t.background" class="ra-swatch" :style="{ '--sw-bg': t.background, '--sw-accent': t.accent }" aria-hidden="true"></span>
            <span v-else class="ra-swatch" :style="{ '--sw-bg': '#fafafc', '--sw-accent': '#141417' }" aria-hidden="true"></span>
            {{ t.label }}
          </button>
        </div>
        <p class="rp-muted rp-small">{{ themeOf(theme).note }}</p>
      </section>
      <section class="ra-box">
        <h2>Al abrir la app</h2>
        <div class="rp-chips ra-theme" role="radiogroup" aria-label="Al abrir la app, empezar en">
          <button v-for="s in starts" :key="s.value" :class="['rp-chip', { on: start === s.value }]" role="radio" :aria-checked="start === s.value"
                  @click="start = s.value">{{ s.label }}</button>
        </div>
        <p class="rp-muted rp-small">{{ start === 'last' ? 'Se abre en la página en la que estabas la última vez.' : `Se abre en ${startLabel}.` }}</p>
      </section>
    </template>
    <template #about>
      <section class="ra-box">
        <p class="rp-muted rp-small">Versión {{ version || '—' }}.</p>
        <h3 class="ra-news-h">Novedades de la 0.7.2</h3>
        <ul class="ra-news">
          <li>«Añadir a lista» junto al corazón en el reproductor, en cada canción de una lista (para meterla en otra o quitarla) y en la cola.</li>
          <li>Se ve qué lista está sonando: marcada en Biblioteca y, en el reproductor, «De la lista» con un enlace a ella.</li>
          <li>Las búsquedas ya no repiten la misma canción (remasterizada, con «feat.», en la nube y en el móvil).</li>
        </ul>
        <h3 class="ra-news-h">Novedades de la 0.7.1</h3>
        <ul class="ra-news">
          <li>«Me gusta» es el mismo en todos tus dispositivos (con tu servidor): lo que marcas en el ordenador sale en el móvil, y al revés.</li>
          <li>Arrastra hacia abajo desde arriba de una página para refrescarla.</li>
          <li>Las canciones que suenan desde YouTube Music ya no pueden sonar como otra distinta: si no la encuentra, te dice que no está.</li>
        </ul>
        <h3 class="ra-news-h">Novedades de la 0.7.0</h3>
        <ul class="ra-news">
          <li>Temas nuevos además de claro y oscuro: Negro (negro puro), Medianoche, Vino y Arena, cada uno con su color (Ajustes › Apariencia).</li>
          <li>Elige en qué página se abre la app: Inicio, Buscar, Tu biblioteca, Descargas o donde lo dejaste (Ajustes › Apariencia).</li>
          <li>Vuelve el corazón: «Me gusta» en el reproductor y en las canciones, y «Me gusta» como una lista más de Tu biblioteca.</li>
          <li>Si una canción que eliges no se puede reproducir, se queda en ella y te dice por qué (▶ la intenta otra vez), en vez de saltar a otras. Al ir de una a otra solas, se para tras tres fallos seguidos o sin conexión.</li>
          <li>«Tus bandas sonoras» pasa al final de Inicio.</li>
        </ul>
        <h3 class="ra-news-h">Novedades de la 0.6.0</h3>
        <ul class="ra-news">
          <li>«Tu banda sonora»: tu año en música, en historias (tus artistas, canciones, horas, rachas…), con un trozo de cada canción y una imagen para compartir. En diciembre sale en Inicio; los de otros años, en Tu biblioteca.</li>
          <li>Con el servidor conectado, junta lo que escuchas en todos tus dispositivos: el móvil, el ordenador y la web.</li>
          <li>Apunta lo que escuchas también con la pantalla apagada, y avisa el 1 de diciembre cuando tu resumen está listo.</li>
          <li>El widget muestra por dónde va la canción y cuánto dura.</li>
          <li>Las listas sin carátula muestran una mezcla de las de sus canciones, y puedes ponerles una tuya: toca la carátula de la lista o «⋯ › Poner una carátula».</li>
        </ul>
        <h3 class="ra-news-h">Novedades de la 0.5.2</h3>
        <ul class="ra-news">
          <li>Siempre en vertical: girar el móvil ya no descoloca las páginas.</li>
          <li>Guardar en el teléfono aguanta los cortes de red (lo reintenta solo) y cada canción que no se pudo guardar dice por qué.</li>
        </ul>
        <h3 class="ra-news-h">Novedades de la 0.5.1</h3>
        <ul class="ra-news">
          <li>Icono nuevo: un vinilo con ▶ (también con los iconos temáticos de Android).</li>
          <li>Artistas: ▶, aleatorio y «Populares» también en los que Deezer no tiene «más escuchadas» (los nuevos, los de solo sencillos), sin tener nada suyo; y «Canciones» es toda su discografía, no solo lo descargado.</li>
          <li>ⓘ en cada artista y disco: fans, lanzamientos, género y artistas parecidos; del disco, quién sale, la fecha, la duración y la discográfica.</li>
          <li>Buscador nuevo: la caja espera a media pantalla y sube al tocarla; «Recientes» con lo último que buscaste y abriste; y «Buscar» vuelve a tu última búsqueda.</li>
          <li>Listas al momento: «Tu biblioteca» y cada lista salen como las dejaste (también sin conexión) mientras llega lo último; una lista larga ya no se cuelga mientras se guarda en el teléfono, y lo que no se pudo guardar sale en Descargas con el motivo.</li>
          <li>Una canción que añades a una lista sale con las demás; las opciones de «⋮» salen en la misma línea de la canción, y la cabecera de un disco sin descargar ya no se descoloca.</li>
        </ul>
        <h3 class="ra-news-h">Novedades de la 0.5.0</h3>
        <ul class="ra-news">
          <li>Si ya tienes una canción (en el teléfono o en tu nube), suena desde ahí aunque la hayas puesto desde el catálogo: antes de tirar de YouTube Music se busca la tuya.</li>
          <li>Cada canción dice dónde está: en este teléfono, en tu nube o sin descargar (suena desde YouTube Music); cada disco y lista, cuánto tienes; cada botón de descargar, a dónde va.</li>
          <li>Las listas de tu servidor suenan enteras sin descargarlas; «Descargar en tu nube» en su menú, solo si lo quieres. Sin servidor, «Añadir a lista» usa las listas del teléfono.</li>
          <li>Lo que se guarda en el teléfono se puede parar (en su botón, en el menú de la lista y en Descargas).</li>
        </ul>
        <h3 class="ra-news-h">Novedades de la 0.4.0</h3>
        <ul class="ra-news">
          <li>Escucha sin descargar: cualquier canción, disco, lista o artista suena al momento desde YouTube Music, con ▶ y aleatorio en cada página, también con la pantalla apagada.</li>
          <li>Sin servidor: busca en todo el catálogo, abre cualquier artista, disco o lista de Deezer y descárgalo al teléfono, con sus etiquetas y su portada (en Música › El Reproductor). Los artistas que descargas se mantienen al día solos.</li>
          <li>«Seguir» y «Guardar» ponen artistas, discos y listas en tu biblioteca sin descargar nada; «Descargar» los baja a tu nube (o, sin servidor, al teléfono). Con tu servidor, tu biblioteca es la misma en todos tus dispositivos.</li>
          <li>Aleatorio junto a ▶.</li>
        </ul>
        <h3 class="ra-news-h">Novedades de la 0.3.0</h3>
        <ul class="ra-news">
          <li>Sonido: todas las canciones igual de fuertes y sin silencios al principio y al final; ecualizador de 10 bandas con preajustes, uno para cada salida (altavoz, cascos, cada aparato Bluetooth); volumen extra (Ajustes › Sonido y Ecualizador).</li>
          <li>Temporizador para dormir (también al acabar la canción, con un fundido) y velocidad, en el botón de la luna del reproductor; funcionan con la pantalla apagada. Las canciones largas siguen donde las dejaste.</li>
          <li>Radio al acabar la cola: sigue con canciones parecidas que tienes. Calidad de Navidrome y Jellyfin, con otra para datos móviles (Ajustes › Reproducción).</li>
          <li>Con tu servidor, los ajustes de sonido, ecualizador, radio y calidad son los mismos en todos tus dispositivos.</li>
          <li>Ajustes en apartados, y botones de listas, artistas y discos más claros (lo menos usado, en «···»).</li>
        </ul>
        <h3 class="ra-news-h">Novedades de la 0.2.1</h3>
        <ul class="ra-news">
          <li>El widget, estrecho (dos celdas de ancho): la canción arriba y los botones debajo, grandes, en vez de apretados al lado.</li>
        </ul>
        <h3 class="ra-news-h">Novedades de la 0.2.0</h3>
        <ul class="ra-news">
          <li>Widget para la pantalla de inicio: lo que suena, sus botones y por dónde va, del tamaño que quieras. Funciona con la app cerrada.</li>
          <li>Sigue donde lo dejaste: la canción y el segundo, aunque Android cierre la app con la pantalla apagada.</li>
          <li>Inicio: lo que más escuchas (tus listas y artistas), en grande y a un toque.</li>
          <li>Información de la canción (ⓘ en el reproductor): todos sus artistas, su disco, la fecha, el ritmo y la discográfica.</li>
          <li>Tu biblioteca: listas, artistas y carpetas por separado; descargar música y traer tu Spotify, en el botón de arriba.</li>
          <li>Tema claro, oscuro o el del móvil (Ajustes › Apariencia).</li>
          <li>«Suena en otro dispositivo» solo sale cuando otro de tus dispositivos está sonando.</li>
        </ul>
        <h3 class="ra-news-h">Novedades de la 0.1.0</h3>
        <ul class="ra-news">
          <li>La música del móvil, por artistas, discos y carpetas, con sus portadas y sus letras (de un .lrc o de LRCLIB).</li>
          <li>Sigue sonando con la pantalla apagada, con sus botones en la notificación, la pantalla de bloqueo y los auriculares.</li>
          <li>Conecta tu servidor de El Reproductor y verás toda la música de tu nube; guarda discos y listas en el móvil para escucharlos sin conexión.</li>
          <li>Este móvil es uno más de tus dispositivos: pásale lo que suena en el ordenador o en la web, o llévatelo de aquí.</li>
          <li>Bibliotecas: añade tu Navidrome (o cualquier servidor Subsonic) o tu Jellyfin.</li>
        </ul>
      </section>
    </template>
  </SettingsMenu>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { EqualizerPanel, LibrariesSettings, PlaybackSettings, SettingsMenu, SoundSettings, playbackSummary, ask, diaryShared, diaryState, eqSummary, soundSummary, type DeviceLibrary, type RemoteLibraries } from 'reproductor-player'
import { tellApp } from './lib/host'
import { THEMES, theme, themeOf } from './lib/theme'
import { STARTS, start } from './lib/start'
import type { Connection } from './lib/server'

/** «Tu banda sonora» counts every device: how this one's diary goes to the server */
const diaryWords = computed(() => {
  const { pending, sent, error } = diaryState
  const when = sent ? `; lo último, a las ${new Date(sent).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}` : ''
  if (error) return `«Tu banda sonora»: quedan ${pending ?? 'algunas'} cosas por enviar a tu servidor (${error})${when}.`
  if (pending === null) return '«Tu banda sonora»: comprobando si lo que escuchas aquí está en tu servidor…'
  if (pending) return `«Tu banda sonora»: enviando lo que escuchas a tu servidor (quedan ${pending})${when}.`
  return `«Tu banda sonora»: lo que escuchas aquí ya está en tu servidor${when}.`
})

const props = defineProps<{
  device: DeviceLibrary
  libraries: RemoteLibraries
  version: string
  server: Connection | null
  serverError: string
  saved?: Connection | null
  connect: (c: Connection, password: string) => Promise<void>
  disconnect: () => Promise<void>
  /** the permission to read the music was given */
  allowed: boolean
  /** there are Descargas (a server, or this app's own downloads): a place to open on */
  downloads?: boolean
}>()
/** where it may open: Descargas only when there are */
const starts = computed(() => STARTS.filter((s) => s.value !== 'downloads' || props.downloads || start.value === 'downloads'))
const startLabel = computed(() => (start.value === 'search' ? 'Buscar' : `«${STARTS.find((s) => s.value === start.value)?.label}»`))
const form = reactive({ url: props.saved?.url || '', username: props.saved?.username || '', password: '', name: props.saved?.name || '' })
const busy = ref(false)
const error = ref('')
async function join() {
  busy.value = true
  error.value = ''
  try {
    if (!/^https?:\/\//i.test(form.url)) form.url = `https://${form.url}`
    await props.connect({ url: form.url, username: form.username, name: form.name }, form.password)
    form.password = ''
  } catch (err: any) { error.value = `No se pudo conectar: ${err?.message || err}` } finally { busy.value = false }
}
async function leave() {
  if (!(await ask('¿Desconectar el servidor? La música de tu nube deja de verse aquí; no se borra nada.', 'Desconectar', true))) return
  busy.value = true
  try { await props.disconnect() } finally { busy.value = false }
}
const lib = props.device.state
/** the phone's folders (the libraries' are in Bibliotecas) */
const localRoots = computed(() => lib.roots.filter((r) => r.startsWith('/')))
const short = (root: string) => root.replace(/^\/storage\/emulated\/\d+\/?/, 'Memoria interna/').replace(/^\/storage\/([^/]+)\/?/, 'Tarjeta $1/').replace(/\/$/, '') || root
const countIn = (root: string) => { const n = lib.tracks.filter((t) => t.path.startsWith(root + '/')).length; return `${n} ${n === 1 ? 'canción' : 'canciones'}` }
const askPermission = () => tellApp({ type: 'permission' })
async function remove(root: string) {
  if (!(await ask(`¿Dejar de ver «${short(root)}»? Sus canciones salen de El Reproductor, pero no se borra ningún archivo.`, 'Quitar', true))) return
  await props.device.backend.removeRoot(root)
}
async function showAll() { await props.device.backend.addRoot() }
/** Ajustes' parts, each with a line of how it is now */
const sections = computed(() => [
  { key: 'music', title: 'Tu música', icon: 'rp-i-folder', note: `${lib.tracks.length} ${lib.tracks.length === 1 ? 'canción' : 'canciones'} en el teléfono` },
  { key: 'sound', title: 'Sonido', icon: 'rp-i-volume', note: soundSummary.value },
  { key: 'eq', title: 'Ecualizador', icon: 'rp-i-equalizer', note: eqSummary.value },
  { key: 'playback', title: 'Reproducción', icon: 'rp-i-play', note: playbackSummary.value },
  { key: 'server', title: 'Servidor', icon: 'rp-i-cloud', note: props.server ? `Conectado a ${props.server.name || props.server.url.replace(/^https?:\/\//, '')}` : 'Sin conectar' },
  { key: 'look', title: 'Apariencia', icon: 'rp-i-palette', note: `${themeOf(theme.value).label} · se abre en ${STARTS.find((s) => s.value === start.value)?.label}` },
  { key: 'about', title: 'El Reproductor', icon: 'rp-i-info', note: `Versión ${props.version || '—'}` }
])
</script>
