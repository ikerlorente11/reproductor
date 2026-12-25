<template>
  <div :class="['rp', { 'rp-phone': phone && !mini, 'rp-minimode': mini }]">
    <!-- the desktop's mini player: the app made a small card (its window), everything else kept as it is -->
    <MiniPlayer v-if="mini" />
    <template v-else>
    <aside v-if="!phone" class="rp-side" aria-label="Tu biblioteca">
      <div class="rp-brand">
        <span class="rp-brand-mark" aria-hidden="true"><span class="rp-brand-disc"></span></span>
        <strong class="rp-ellipsis">El Reproductor</strong>
        <span class="rp-grow"></span>
        <a v-if="$slots.settings" href="#" :class="['rp-brandbtn', { on: view.v === 'settings' }]" title="Ajustes" aria-label="Ajustes" @click.prevent="go({ v: 'settings' })"><i class="rp-i rp-i-settings" aria-hidden="true"></i></a>
        <a v-if="back" href="#" class="rp-brandbtn" :title="back.title || back.label" :aria-label="back.label" @click.prevent="back.go()"><i class="rp-i rp-i-back" aria-hidden="true"></i></a>
      </div>
      <!-- the sections, a row of icons (their names on hover): the library below keeps the height -->
      <nav class="rp-nav rp-navstrip" aria-label="Secciones">
        <a v-for="n in navItems" :key="n.key" href="#" :class="{ on: n.on }" :title="n.title || n.label" :aria-label="n.label" :aria-current="n.on ? 'page' : undefined"
           @click.prevent="n.go()">
          <span v-if="n.spin" class="rp-spin"></span><i v-else :class="['rp-i', n.icon]" aria-hidden="true"></i>
          <span v-if="n.count" :class="['rp-navcount', n.countClass]">{{ n.count }}</span>
        </a>
      </nav>
      <div class="rp-lib">
        <div class="rp-libfilter">
          <i class="rp-i rp-i-search" aria-hidden="true"></i>
          <input v-model="filter" class="rp-libfilter-input" type="search" placeholder="Filtrar tu biblioteca" aria-label="Filtrar artistas, canciones, listas y carpetas"
                 @keydown.esc="filter = ''" />
          <button v-if="filter" class="rp-libfilter-clear" title="Quitar el filtro" aria-label="Quitar el filtro" @click="filter = ''"><i class="rp-i rp-i-close" aria-hidden="true"></i></button>
        </div>
        <p v-if="filtering && !shownArtists.length && !shownSongs.length && !shownLists.length && !shownAlbums.length && !shownFolders.length" class="rp-muted rp-small rp-libnone">
          <template v-if="songsLoading"><span class="rp-spin"></span> Buscando…</template><template v-else>Nada con «{{ filter.trim() }}».</template></p>
        <div v-if="!filtering || shownArtists.length" class="rp-libh rp-libh-row">
          <button class="rp-group" :aria-expanded="isOpen('artists')" @click="toggleGroup('artists')">
            <span class="rp-chev" :class="{ open: isOpen('artists') }"><i class="rp-i rp-i-chev" aria-hidden="true"></i></span> Artistas <small class="rp-muted">{{ filtering ? shownArtists.length : allArtists.length }}</small>
          </button>
        </div>
        <template v-if="isOpen('artists') && (!filtering || shownArtists.length)">
        <p v-if="!loaded" class="rp-muted rp-small"><span class="rp-spin"></span> Cargando…</p>
        <p v-else-if="!allArtists.length && !filtering" class="rp-muted rp-small">
          <template v-if="server">Aún no tienes a nadie. <a href="#" @click.prevent="go({ v: 'search' })">Busca un artista</a> y síguelo: suena sin descargar nada.</template>
          <template v-else>Aún no hay música en tus carpetas.</template>
        </p>
        <ul v-else class="rp-artists">
          <li v-for="a in shownArtists.slice(0, filtering ? 30 : 500)" :key="a.key">
            <a href="#" :class="{ on: isHere(a.view) }" @click.prevent="go(a.view)">
              <img v-if="a.picture" :src="a.picture" alt="" class="rp-avatar" loading="lazy" />
              <span v-else class="rp-avatar rp-avatar-none"><i class="rp-i rp-i-artist" aria-hidden="true"></i></span>
              <span class="rp-aname">
                <span class="rp-ellipsis">{{ a.name }}</span>
                <small v-if="a.note" class="rp-muted rp-ellipsis">{{ a.note }}</small>
              </span>
            </a>
          </li>
        </ul>
        </template>
        <template v-if="filtering && shownSongs.length">
          <div class="rp-libh rp-libh-row"><span class="rp-group">Canciones <small class="rp-muted">{{ matchedSongs.length }}</small></span></div>
          <ul class="rp-artists">
            <li v-for="s in shownSongs" :key="s.key">
              <a href="#" :class="{ on: nowPlaying?.key === s.key }" :title="`Reproducir «${s.title}»`" @click.prevent="play(matchedSongs, s, false)">
                <img v-if="s.cover" :src="s.cover" alt="" class="rp-avatar rp-avatar-song" loading="lazy" />
                <span v-else class="rp-avatar rp-avatar-song rp-avatar-none"><i class="rp-i rp-i-music" aria-hidden="true"></i></span>
                <span class="rp-aname">
                  <span class="rp-ellipsis">{{ s.title }}</span>
                  <small class="rp-muted rp-ellipsis">{{ [s.artist, s.album].filter(Boolean).join(' · ') }}</small>
                </span>
              </a>
            </li>
          </ul>
          <p v-if="matchedSongs.length > shownSongs.length" class="rp-muted rp-small">Y {{ matchedSongs.length - shownSongs.length }} más: afina la búsqueda.</p>
        </template>
        <template v-if="albums.length && (!filtering || shownAlbums.length)">
          <div class="rp-libh rp-libh-row">
            <button class="rp-group" :aria-expanded="isOpen('albums')" @click="toggleGroup('albums')">
              <span class="rp-chev" :class="{ open: isOpen('albums') }"><i class="rp-i rp-i-chev" aria-hidden="true"></i></span> Discos <small class="rp-muted">{{ filtering ? shownAlbums.length : albums.length }}</small>
            </button>
          </div>
          <ul v-if="isOpen('albums')" class="rp-artists">
            <li v-for="a in shownAlbums" :key="a.key">
              <a href="#" :class="{ on: isHere(a.view) }" @click.prevent="go(a.view)">
                <img v-if="a.picture" :src="a.picture" alt="" class="rp-avatar rp-avatar-song" loading="lazy" />
                <span v-else class="rp-avatar rp-avatar-song rp-avatar-none"><i class="rp-i rp-i-album" aria-hidden="true"></i></span>
                <span class="rp-aname">
                  <span class="rp-ellipsis">{{ a.name }}</span>
                  <small v-if="a.note" class="rp-muted rp-ellipsis">{{ a.note }}</small>
                </span>
              </a>
            </li>
          </ul>
        </template>
        <div v-if="!filtering || shownLists.length" class="rp-libh rp-libh-row">
          <button class="rp-group" :aria-expanded="isOpen('lists')" @click="toggleGroup('lists')">
            <span class="rp-chev" :class="{ open: isOpen('lists') }"><i class="rp-i rp-i-chev" aria-hidden="true"></i></span> Listas <small class="rp-muted">{{ filtering ? shownLists.length : lists.length }}</small>
          </button>
          <button class="rp-mini" title="Nueva lista" @click="newPlaylist"><i class="rp-i rp-i-add" aria-hidden="true"></i></button>
        </div>
        <template v-if="isOpen('lists') && (!filtering || shownLists.length)">
        <form v-if="creating" class="rp-newlist" @submit.prevent="createPlaylist">
          <input ref="newListInput" v-model="newListName" class="rp-input" placeholder="Nombre de la lista" maxlength="120" @keydown.esc="creating = false" />
        </form>
        <p v-if="loaded && !lists.length && !creating && !filtering" class="rp-muted rp-small">
          Aún no tienes listas. Crea una con ＋ y añade canciones<template v-if="server && !pocket">, discos o artistas</template>.
        </p>
        <ul v-else class="rp-artists">
          <li v-for="p in shownLists" :key="p.key">
            <a href="#" :class="{ on: isHere(p.view) }" @click.prevent="go(p.view)">
              <ListCover class="rp-avatar rp-avatar-song" :picture="p.picture" :covers="p.covers" :seed="p.seed || p.key" />
              <span class="rp-aname">
                <span :class="['rp-ellipsis', { 'rp-nowlist': sounding(p.view) }]">{{ p.name }}</span>
                <small class="rp-muted rp-ellipsis">{{ p.note }}</small>
              </span>
              <i v-if="sounding(p.view)" :class="['rp-i', 'rp-i-volume', 'rp-nowlist-icon', { paused: !player.playing }]" :title="player.playing ? 'Sonando ahora' : 'En pausa'"
                 aria-label="Sonando ahora"></i>
            </a>
          </li>
        </ul>
        </template>
        <div v-if="!filtering || shownFolders.length" class="rp-libh rp-libh-row">
          <button class="rp-group" :aria-expanded="isOpen('folders')" @click="toggleGroup('folders')">
            <span class="rp-chev" :class="{ open: isOpen('folders') }"><i class="rp-i rp-i-chev" aria-hidden="true"></i></span> Carpetas <small class="rp-muted">{{ filtering ? shownFolders.length : allFolders.length }}</small>
          </button>
        </div>
        <ul v-if="isOpen('folders') && (!filtering || shownFolders.length)" class="rp-artists rp-folders">
          <li v-for="f in shownFolders" :key="f.key">
            <a href="#" :class="{ on: isHere(f.view) }" :title="f.title" @click.prevent="go(f.view)">
              <span class="rp-avatar rp-avatar-folder"><i :class="['rp-i', f.device ? 'rp-i-computer' : 'rp-i-folder']" aria-hidden="true"></i></span><span class="rp-ellipsis">{{ f.name }}</span>
            </a>
          </li>
          <li v-if="!filtering && server && !pocket">
            <a href="#" :class="{ on: view.v === 'folder' && view.path === rootPath }" @click.prevent="go({ v: 'folder', path: rootPath })">
              <span class="rp-avatar rp-avatar-folder"><i class="rp-i rp-i-folder" aria-hidden="true"></i></span><span class="rp-ellipsis">Toda «{{ musicRoot }}»</span>
            </a>
          </li>
        </ul>
      </div>
    </aside>

    <main ref="mainEl" class="rp-main" @touchstart.passive="pullStart" @touchmove.passive="pullMove" @touchend="pullEnd" @touchcancel="pullEnd">
      <!-- a phone: pulled down from the top, the page is asked again -->
      <div v-if="phone && (pull > 0 || refreshing)" class="rp-pull" aria-hidden="true"
           :style="{ transform: `translate(-50%, ${refreshing ? PULL_AT : pull}px)`, opacity: refreshing ? 1 : Math.min(1, pull / PULL_AT) }">
        <i :class="['rp-i', 'rp-i-refresh', { 'rp-pull-turn': refreshing }]" :style="refreshing ? undefined : { transform: `rotate(${pull * 4}deg)` }"></i>
      </div>
      <!-- a phone: back on the pages under a tab; the app's name and its settings on Inicio -->
      <div v-if="phone && view.v !== 'search' && view.v !== 'library'" :class="['rp-ptopbar', { 'rp-ptopbar-home': view.v === 'home' }]">
        <template v-if="view.v === 'home'">
          <span class="rp-brand-mark" aria-hidden="true"><span class="rp-brand-disc"></span></span><strong>El Reproductor</strong>
        </template>
        <button v-else class="rp-iconbtn" aria-label="Volver" @click="goBack"><i class="rp-i rp-i-back" aria-hidden="true"></i></button>
        <span class="rp-grow"></span>
        <button v-if="$slots.settings && view.v === 'home'" class="rp-iconbtn" aria-label="Ajustes" @click="go({ v: 'settings' })"><i class="rp-i rp-i-settings" aria-hidden="true"></i></button>
        <button v-if="back && view.v === 'home'" class="rp-iconbtn" :aria-label="back.label" :title="back.title || back.label" @click="back.go()"><i class="rp-i rp-i-close" aria-hidden="true"></i></button>
      </div>
      <HandoffBanner v-if="server && !pocket" />
      <p v-if="state.error" class="rp-banner rp-banner-error">
        {{ state.error }} <button class="rp-btn rp-small" @click="connect()">Reintentar</button>
      </p>
      <!-- the page (made again when pulled down to refresh); the player's panels (lyrics, queue, devices) take its place until
           closed or another page is opened -->
      <div :key="refreshes" class="rp-shown">
      <LyricsPanel v-if="panel === 'lyrics' && !phone" class="rp-lyrics-page" @close="panel = ''" />
      <QueuePanel v-else-if="panel === 'queue' && !phone" class="rp-panel-page" @close="panel = ''" />
      <DevicesPanel v-else-if="panel === 'devices' && !phone" class="rp-panel-page" @close="panel = ''" />
      <SongInfoPanel v-else-if="panel === 'info' && !phone" class="rp-panel-page" @close="panel = ''" @go="(v: View) => { panel = ''; go(v) }" />
      <template v-else-if="view.v === 'home' || view.v === 'year'"><HomeView v-if="server && !pocket" /><DeviceHomeView v-else-if="device" /></template>
      <template v-else-if="view.v === 'search'">
        <template v-if="server"><SearchView :q="view.q || ''" :tab="view.tab" /><DeviceSearchView v-if="device && view.q" :q="view.q" embedded /></template>
        <DeviceSearchView v-else-if="device" :q="view.q || ''" />
      </template>
      <template v-else-if="server && view.v === 'artist'"><ArtistView :key="`a${view.id}`" :id="view.id" /></template>
      <template v-else-if="server && view.v === 'release'"><ReleaseView :key="`r${view.id}`" :id="view.id" /></template>
      <template v-else-if="server && view.v === 'folder'"><FolderView :key="`f${view.path}`" :path="view.path" :play-file="props.playFile" /></template>
      <template v-else-if="server && view.v === 'playlist'"><PlaylistView :key="`p${view.id}`" :id="view.id" /></template>
      <template v-else-if="server && view.v === 'dzlist'"><DeezerPlaylistView :key="`d${view.id}`" :id="view.id" /></template>
      <DownloadsView v-else-if="server && view.v === 'downloads'" />
      <SoundliftView v-else-if="server && !pocket && view.v === 'soundlift'" />
      <SpotifyView v-else-if="server && !pocket && view.v === 'spotify'" />
      <template v-else-if="device && (view.v === 'songs' || view.v === 'albums' || view.v === 'artists')"><DeviceCollectionView :key="view.v" :kind="view.v" /></template>
      <template v-else-if="device && view.v === 'lalbum'"><DeviceAlbumView :key="view.key" :album-key="view.key" /></template>
      <template v-else-if="device && view.v === 'lartist'"><DeviceArtistView :key="view.name" :name="view.name" /></template>
      <template v-else-if="device && view.v === 'lfolder'"><DeviceFolderView :key="view.path" :path="view.path" /></template>
      <template v-else-if="view.v === 'likes' || view.v === 'recent'"><MyListView :key="view.v" :kind="view.v" /></template>
      <template v-else-if="view.v === 'llist'"><MyListView :key="view.id" kind="list" :id="view.id" /></template>
      <DeviceDownloadView v-else-if="engine && view.v === 'get'" />
      <YearsView v-else-if="view.v === 'years'" />
      <KaraokeView v-else-if="mesa && view.v === 'karaoke'" :tab="view.tab" />
      <slot v-else-if="view.v === 'settings'" name="settings" />
      <LibraryPage v-else-if="view.v === 'library'" :show="view.show" :artists="allArtists" :albums="albums" :lists="lists" :folders="allFolders" :loaded="loaded"
                   :pinned="pinned" :create="createNamed" />
      <p v-else class="rp-muted">{{ server ? 'Esta página es de la música de otro dispositivo: ábrela allí.' : 'Para esta página hace falta conectar un servidor de El Reproductor (en Ajustes).' }}</p>
      </div>
    </main>

    <PlayerBar class="rp-bar" />
    <!-- «Tu banda sonora»: over everything, as stories -->
    <YearStory v-if="view.v === 'year'" :key="`${view.year}${view.demo ? 'd' : ''}`" :year="view.year" :demo="view.demo" />
    <!-- the karaoke's stage, over everything when this window is the stage (one screen) -->
    <EscenarioView v-if="escenario && escenario.state.fase !== 'cerrado' && !escenario.fuera" :escenario="escenario" cola />
    <!-- a phone: the main pages as tabs at the bottom (a page opened from one keeps it lit) -->
    <nav v-if="phone" class="rp-tabbar" aria-label="Secciones">
      <a v-for="t in tabs" :key="t.key" href="#" :class="{ on: tab === t.key }" @click.prevent="openTab(t)">
        <span class="rp-tab-icon"><i :class="['rp-i', t.icon]" aria-hidden="true"></i><span v-if="t.count" class="rp-tab-count">{{ t.count }}</span></span>
        <span class="rp-tab-name">{{ t.label }}</span>
      </a>
    </nav>
    </template>
    <div v-if="removing" class="rp-modal" @click.self="!removing.busy && answerRemove(false)">
      <div class="rp-dialog" role="dialog" :aria-label="removing.title">
        <h2 class="rp-h2">{{ removing.title }}</h2>
        <p>
          {{ removing.paths.length === 1 ? 'Se borra 1 canción' : `Se borran ${removing.paths.length} canciones` }} de {{ where }}.
          {{ removing.paths.length === 1 ? 'Va' : 'Van' }} a la papelera de {{ cloudName }}, desde donde se {{ removing.paths.length === 1 ? 'puede' : 'pueden' }} recuperar.
        </p>
        <p v-if="removing.detail" class="rp-muted">{{ removing.detail }}</p>
        <p v-if="removing.busy" class="rp-muted rp-small"><span class="rp-spin"></span> Borrando {{ removing.done }} de {{ removing.paths.length }}…</p>
        <div class="rp-rules-actions">
          <button class="rp-btn" :disabled="removing.busy" @click="answerRemove(false)">Cancelar</button>
          <button class="rp-btn rp-danger-solid" :disabled="removing.busy" @click="answerRemove(true)">Borrar</button>
        </div>
      </div>
    </div>
    <div v-if="question.resolve" class="rp-modal" @click.self="answer(false)">
      <div class="rp-dialog" role="alertdialog" :aria-label="question.text">
        <p>{{ question.text }}</p>
        <div class="rp-rules-actions">
          <button class="rp-btn" @click="answer(false)">Cancelar</button>
          <button :class="['rp-btn', question.danger ? 'rp-danger-solid' : 'rp-primary']" @click="answer(true)">{{ question.ok }}</button>
        </div>
      </div>
    </div>
    <div v-if="toast.text" :class="['rp-toast', { 'rp-toast-error': toast.error }]" role="status">{{ toast.text }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, watch } from 'vue'
import type { Api } from '../lib/api'
import type { DeviceLibrary } from '../lib/device'
import type { LocalEngine } from '../lib/engine'
import type { Offline } from '../lib/offline'
import { Memo } from '../lib/memo'
import { createList, mine } from '../lib/mine'
import { coversOf } from '../lib/listcover'
import { Soundlift, soundliftState } from '../lib/soundlift'
import { isAudioName, isBusy, libraryArtists, oncePerSong, releaseSongs, type Song } from '../lib/library'
import { nowPlaying, pause as pausePlayer, play, player, playingFrom, setLocalizer, setRadio, setResolver, setSourceOf } from '../lib/player'
import { localizer } from '../lib/localize'
import { radioSongs } from '../lib/radio'
import { listKey } from '../lib/sources'
import { searchView } from '../lib/searchmemory'
import { control, startConnect, stopConnect, type Me } from '../lib/connect'
import { startHandoff, stopHandoff } from '../lib/handoff'
import { startPrefs, stopPrefs } from '../lib/prefs'
import { savedAlbums, savedArtists, savedLists, startSaved, stopSaved } from '../lib/saved'
import HandoffBanner from './HandoffBanner.vue'
import { STORE, createState, queryFromView, type Files, type LibraryEntry, type MiniWindow, type RemoveRequest, type View } from '../lib/store'
import '../lib/ui.css'
import '../lib/year.css'
import HomeView from './HomeView.vue'
import SearchView from './SearchView.vue'
import ArtistView from './ArtistView.vue'
import ReleaseView from './ReleaseView.vue'
import FolderView from './FolderView.vue'
import PlaylistView from './PlaylistView.vue'
import DeezerPlaylistView from './DeezerPlaylistView.vue'
import { YtMusic, setYtMusic, ytMusic } from '../lib/ytmusic'
import DownloadsView from './DownloadsView.vue'
import PlayerBar from './PlayerBar.vue'
import SoundliftView from './SoundliftView.vue'
import SpotifyView from './SpotifyView.vue'
import DeviceAlbumView from './DeviceAlbumView.vue'
import DeviceArtistView from './DeviceArtistView.vue'
import DeviceCollectionView from './DeviceCollectionView.vue'
import DeviceFolderView from './DeviceFolderView.vue'
import DeviceHomeView from './DeviceHomeView.vue'
import DeviceSearchView from './DeviceSearchView.vue'
import MyListView from './MyListView.vue'
import ListCover from './ListCover.vue'
import LibraryPage from './LibraryPage.vue'
import YearStory from './YearStory.vue'
import YearsView from './YearsView.vue'
import { loadYears, remindYear, setYearFetcher, yearReady, years } from '../lib/year'
import { startDiary, stopDiary, syncLikes } from '../lib/diarysync'
import { isPhone as phone, panel } from '../lib/phone'
import { answer, question } from '../lib/ask'
import LyricsPanel from './LyricsPanel.vue'
import QueuePanel from './QueuePanel.vue'
import DevicesPanel from './DevicesPanel.vue'
import SongInfoPanel from './SongInfoPanel.vue'
import MiniPlayer from './MiniPlayer.vue'
import DeviceDownloadView from './DeviceDownloadView.vue'
import KaraokeView from '../karaoke/KaraokeView.vue'
import { MESA, Mesa } from '../karaoke/mesa'
import { ESCENARIO, Escenario, type PantallasKaraoke } from '../karaoke/escenario'
import EscenarioView from '../karaoke/EscenarioView.vue'
import { lyricsOf } from '../lib/lyrics'
import { GeneradorLetras, subirPendientes, type AlmacenLetras } from '../lib/generadas'
import type { KaraokeProcesado } from '../karaoke/procesado'

/**
 * El Reproductor: the artists you follow and their music, always up to date in your cloud.
 * Following an artist asks the El Reproductor service to download their releases (through
 * soundlift, into Música/Artistas); the player plays straight from the cloud.
 *
 * Each platform hosts it: it gives the API, soundlift, how to reach the files and where the app is
 * (`view`, changed with `navigate`; the web keeps it in the route's query so the back button works).
 * `playFile`: a song to play once its folder (the view) shows it.
 *
 * Without `api` (an app not connected to a server) it is a player of the device's music (`device`): its songs,
 * albums, artists and folders, and what is yours (likes, playlists, what you listened to). With both, both.
 * `#settings`: the host's settings page (its folders, the server…), behind «Ajustes».
 */
const props = defineProps<{
  api?: Api
  sl?: Soundlift
  files: Files
  device?: DeviceLibrary | null
  /** an app's own download engine (without a server it downloads music to the device) */
  engine?: LocalEngine | null
  /** an app connected to a server: songs of the cloud kept on the device («Guardar en este equipo») */
  offline?: Offline | null
  view: View
  navigate: (view: View, replace?: boolean) => void
  musicRoot?: string
  cloudName?: string
  /** where the music is, in words (default «tu nube»; an app with its own engine: «este equipo») */
  where?: string
  /** this device, in words («este teléfono»; default «este equipo»; the web keeps nothing: '') */
  here?: string
  /** songs of the device under this folder are the server's too (an app's engine downloads there): not twice */
  deviceAlso?: string
  /** a link out of the app (the web: back to the cloud's files) */
  back?: { label: string; title?: string; go: () => void }
  playFile?: string
  /** this device among the user's (connected to a server): pass the playback to another, bring it, control it */
  me?: Me
  /** one device per browser, not per tab (the web): a tab takes it over with the browser's lock */
  oneTab?: boolean
  /** the app's fetch that reaches any site (not the web's): Deezer is asked a song's info with it, server or not */
  openFetch?: (url: string, init?: RequestInit) => Promise<Response>
  /** shown as the mini player (the desktop's window made a small card), and how the app does it with its window */
  mini?: boolean
  miniWindow?: MiniWindow
  /** an app that does the karaoke (the desktop's): its heavy work, which the karaoke's queue feeds */
  karaoke?: KaraokeProcesado | null
  /** how the app puts the karaoke's stage on screen (another window on the TV, the whole screen) */
  karaokePantallas?: PantallasKaraoke | null
  /** where the app keeps the lyrics written on it (the desktop's; with `karaoke`, its pack writes them) */
  letras?: AlmacenLetras | null
}>()

const server = !!props.api
/** no server: the app answers the catalogue's pages itself (pocket.ts); the device's music is the library */
const pocket = !!props.api?.pocket
const api = props.api as Api
const sl = props.sl || new Soundlift('', () => '')
const files = props.files
const device = props.device || null
const engine = props.engine || null
const offline = server ? props.offline || null : null
const musicRoot = props.musicRoot || 'Música'
const cloudName = props.cloudName || 'tu nube'
const where = props.where || 'tu nube'
/** this device in words; the cloud of a server in words, '' when what is downloaded stays here (pocket, the PC's engine) */
const here = props.here ?? (device || offline ? 'este equipo' : '')
/** an app with a server keeps what its pages showed, to show it at once next time (and without connection) */
const memo = server && !pocket && here ? new Memo(api.baseUrl) : null
const cloud = server && !pocket && !props.where?.startsWith('este') ? where : ''
const rootPath = `/${musicRoot}`
const state = createState()
const mainEl = ref<HTMLElement>()

// ---- a phone: pulled down from the top of a page, it is asked again (the library, «Me gusta» and the page itself) ----
const PULL_AT = 72
const pull = ref(0)
const refreshing = ref(false)
/** made again on each refresh: the page asks for what it shows again */
const refreshes = ref(0)
let pullFrom: { x: number; y: number } | null = null
function pullStart(e: TouchEvent) {
  pullFrom = phone.value && !refreshing.value && (mainEl.value?.scrollTop ?? 1) <= 0 && e.touches.length === 1
    ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null
}
function pullMove(e: TouchEvent) {
  if (!pullFrom) return
  const dy = e.touches[0].clientY - pullFrom.y
  const dx = Math.abs(e.touches[0].clientX - pullFrom.x)
  // sideways (a row of covers) or scrolled meanwhile: not a pull
  if ((pull.value === 0 && dx > dy) || (mainEl.value?.scrollTop ?? 0) > 0) { pullFrom = null; pull.value = 0; return }
  pull.value = Math.max(0, Math.min(PULL_AT * 1.5, dy * 0.5))
}
function pullEnd() {
  if (pullFrom && pull.value >= PULL_AT) refresh()
  pullFrom = null
  pull.value = 0
}
async function refresh() {
  refreshing.value = true
  const shown = new Promise((r) => setTimeout(r, 600))
  try {
    if (server && state.error) await connect()
    else await Promise.all([
      syncLikes(),
      ...(server ? [refreshFollows(), refreshPlaylists(), refreshDownloads(), refreshAlbums()] : [])
    ].map((p) => Promise.resolve(p).catch(() => {})))
  } finally {
    refreshes.value++
    await shown
    refreshing.value = false
  }
}
const toast = reactive({ text: '', error: false })
let toastTimer: any = null

const view = computed<View>(() => props.view)
function go(next: View, replace = false) { props.navigate(next, replace) }
watch(() => JSON.stringify(view.value), () => { mainEl.value?.scrollTo({ top: 0 }); if (!phone.value) panel.value = '' })

function notify(text: string, error = false) {
  toast.text = text
  toast.error = error
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.text = '' }, error ? 7000 : 3500)
}

/** what came from the server in this run (what was kept from the last one does not replace it) */
const fresh = { follows: false, playlists: false, albums: false }
async function refreshFollows() {
  try {
    state.follows = await api.follows()
    fresh.follows = true
    state.loaded = true
    memo?.put('follows', state.follows)
  } catch (err: any) {
    state.error = `No se pudo hablar con El Reproductor: ${err?.message || err}`
  }
}
/** What is coming and what finished: the Descargas counter, and a word when something is ready. */
const downloading = computed(() => state.downloads.active.some((r) => r.status === 'downloading'))
let lastActive = new Set<number>()
/** How many songs the reorganisation left to place (counted in the bell of «Descargar música»). */
async function refreshUnplaced() {
  if (!state.connected) return
  try { soundliftState.unplaced = (await api.unplaced()).length } catch (_) {}
}
async function refreshDownloads() {
  try {
    const d = await api.downloads()
    const finished = d.recent.filter((r) => lastActive.has(r.release_id))
    const before = JSON.stringify(state.downloads.active.map((r) => [r.release_id, r.status]))
    const wasIdle = !state.downloads.active.length
    state.downloads = d
    lastActive = new Set(d.active.map((r) => r.release_id))
    if (wasIdle && d.active.length) schedule()   // something started: follow it every few seconds from now
    if (finished.length === 1) notify(`Descargado: «${finished[0].title}».`)
    else if (finished.length > 1) notify(`${finished.length} descargas terminadas.`)
    // Something started or ended: the counts on every page move too.
    if (before !== JSON.stringify(d.active.map((r) => [r.release_id, r.status]))) {
      refreshFollows()
      refreshAlbums()
      // what was asked to be saved on this device and has just reached the cloud is copied here
      if (offline?.state.wanted.length) offline.syncWanted(api).catch(() => {})
    }
  } catch (_) { /* the follows' error already shows */ }
}
/** What there is of artists not followed (releases and songs downloaded by hand, or that were here
 * already): with the followed ones, the library's artists. */
async function refreshAlbums() {
  try {
    state.albums = (await api.releases({ lite: true })).filter((r) => !r.followed && ['done', 'downloading', 'wanted'].includes(r.status))
    fresh.albums = true
    memo?.put('albums', state.albums)
  } catch (_) { /* the follows' error already shows */ }
}
/** The sidebar's entries: each leads to a page (`view`). */
type Entry = LibraryEntry
const isHere = (v: View) => JSON.stringify(queryFromView(v)) === JSON.stringify(queryFromView(view.value))
const loaded = computed(() => (server && !pocket ? state.loaded : !!device?.state.loaded))
/** With a server, the artists of the cloud (followed or with music there); else this device's. */
const artists = computed<Entry[]>(() => (server && !pocket
  ? libraryArtists(state.follows, state.albums).map((a) => ({ key: `a${a.artist_id}`, name: a.name, picture: a.picture, view: { v: 'artist', id: a.artist_id } as View,
      // where their music is: the cloud (an artist downloaded with nothing there yet: on its way)
      note: a.followed ? `Se descarga en ${where}${a.note ? ` · ${a.note}` : ''}` : `${a.note} · en ${where}` }))
  : device ? (device.state.tracks, device.artists).map((a) => ({ key: `l${a.name}`, name: a.name, picture: device.cover(a.cover),
      note: `${a.tracks.length} ${a.tracks.length === 1 ? 'canción' : 'canciones'}`, view: { v: 'lartist', name: a.name } as View })) : []))
/** and those followed (saved.ts) or downloaded without having anything of theirs yet: they lead to their page */
const allArtists = computed<Entry[]>(() => (server ? withFollowed(artists.value) : artists.value))
/** Those one has music of, and those one follows (saved.ts) without having anything of theirs, by name. */
function withFollowed(own: Entry[]): Entry[] {
  const there = new Set(own.map((e) => (e.view.v === 'artist' ? e.view.id : 0)))
  // without a server, this device's artists are by name: one followed who is here already is not twice
  const named = new Set(pocket ? own.map((e) => plain(e.name)) : [])
  const downloading = pocket ? state.follows.map((f) => ({ id: f.artist_id, name: f.name, picture: f.picture, note: `Se descarga en ${where}` })) : []
  const followed = [...savedArtists.value.map((a) => ({ id: a.id, name: a.name, picture: a.picture, note: 'Siguiendo · sin descargar' })), ...downloading]
    .filter((a) => !there.has(a.id) && !named.has(plain(a.name)) && !!there.add(a.id))
    .map((a) => ({ key: `a${a.id}`, name: a.name, note: a.note, picture: a.picture, view: { v: 'artist', id: a.id } as View }))
  return followed.length ? [...own, ...followed].sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })) : own
}
/** The albums saved in the library (saved.ts), the latest first. */
const albums = computed<Entry[]>(() => (server
  ? savedAlbums.value.map((a) => ({ key: `b${a.id}`, name: a.name, note: a.note, picture: a.picture, view: { v: 'release', id: a.id } as View }))
  : []))
/** «Me gusta» (the songs with a heart, the first, even empty: where they go), the server's playlists and the ones of
 *  this device; and the Deezer playlists saved. */
const lists = computed<Entry[]>(() => [
  { key: 'likes', name: 'Me gusta', note: `${mine.likes.length} ${mine.likes.length === 1 ? 'canción' : 'canciones'}`, view: { v: 'likes' } as View,
    covers: coversOf(mine.likes.map((l) => l.song)), seed: 'likes' },
  ...state.playlists.map((p) => ({ key: `p${p.id}`, name: p.name, view: { v: 'playlist', id: p.id } as View, picture: p.cover, covers: p.covers, seed: `playlist:${p.id}`,
                                  note: `${p.items} ${p.items === 1 ? 'elemento' : 'elementos'}${p.download ? ` · se descarga en ${where}` : ''}` })),
  // the lists kept on this device (with a server, said apart from the server's)
  ...mine.lists.map((l) => ({ key: `l${l.id}`, name: l.name, note: `${l.songs.length} ${l.songs.length === 1 ? 'canción' : 'canciones'}${server && !pocket ? ` · lista de ${here}` : ''}`,
                              view: { v: 'llist', id: l.id } as View, picture: l.cover, covers: coversOf(l.songs), seed: `list:${l.id}` })),
  ...(server ? savedLists.value.map((l) => ({ key: `d${l.id}`, name: l.name, note: l.note || 'Lista de Deezer', picture: l.picture, view: { v: 'dzlist', id: l.id } as View })) : [])
])
async function refreshPlaylists() {
  if (!server) return
  try {
    state.playlists = await api.playlists()
    fresh.playlists = true
    memo?.put('playlists', state.playlists)
  } catch (_) { /* the follows' error already shows */ }
}
/** The library as it was last time, at once (the server's answer replaces it when it comes). */
async function restoreLibrary() {
  if (!memo) return
  const [follows, playlists, albums] = await Promise.all([memo.get<typeof state.follows>('follows'), memo.get<typeof state.playlists>('playlists'),
                                                          memo.get<typeof state.albums>('albums')])
  if (follows && !fresh.follows) { state.follows = follows; state.loaded = true }
  if (playlists && !fresh.playlists) state.playlists = playlists
  if (albums && !fresh.albums) state.albums = albums
}
/** The library's groups fold; all folded at first, and each stays as you leave it. */
const GROUPS_KEY = 'reproductor.groups'
const groups = reactive({ artists: false, albums: false, lists: false, folders: false })
try { Object.assign(groups, JSON.parse(localStorage.getItem(GROUPS_KEY) || '{}')) } catch (_) {}
// ---- the sidebar's filter: artists, playlists and folders by name; groups with matches open ----
const filter = ref('')
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const filtering = computed(() => filter.value.trim().length > 0)
const matches = (name: string) => plain(name).includes(plain(filter.value.trim()))
const shownArtists = computed(() => (filtering.value ? allArtists.value.filter((a) => matches(a.name)) : allArtists.value))
const shownLists = computed(() => (filtering.value ? lists.value.filter((p) => matches(p.name)) : lists.value))
const shownAlbums = computed(() => (filtering.value ? albums.value.filter((a) => matches(a.name)) : albums.value))
const shownFolders = computed(() => (filtering.value ? allFolders.value.filter((f) => matches(f.name)) : allFolders.value))
const isOpen = (key: keyof typeof groups) => filtering.value || groups[key]

// Songs too: every downloaded one, loaded the first time the filter is used (and again after new downloads).
const librarySongs = ref<Song[] | null>(null)
const songsLoading = ref(false)
async function loadSongs() {
  if (songsLoading.value) return
  // without a server what is downloaded is this device's music, already among its songs
  if (!server || pocket) { librarySongs.value = []; return }
  songsLoading.value = true
  try {
    const done = await api.releases({ status: 'done' })
    const seen = new Set<string>()
    librarySongs.value = done.flatMap((r) => releaseSongs(r)).filter((s) => !seen.has(s.key) && !!seen.add(s.key))
  } catch (_) { /* the filter just finds no songs */ } finally { songsLoading.value = false }
}
watch(filtering, (on) => { if (on && !librarySongs.value) loadSongs() })
watch(() => state.downloads.recent.length, () => { librarySongs.value = null; if (filtering.value) loadSongs() })
/** with the songs of this device, which need no loading */
const deviceSongs = computed(() => {
  if (!device) return []
  const also = server && props.deviceAlso ? props.deviceAlso.toLowerCase().replace(/[\\/]+$/, '') : ''
  const tracks = also ? device.state.tracks.filter((t) => !t.path.toLowerCase().startsWith(also)) : device.state.tracks
  return device.songs(tracks)
})
const matchedSongs = computed(() => {
  if (!filtering.value || (!librarySongs.value && !device)) return []
  const words = plain(filter.value.trim()).split(/\s+/)
  // the same song on several releases (its album, its single, a compilation) or in the cloud and here: once
  return oncePerSong([...(librarySongs.value || []), ...deviceSongs.value].filter((s) => { const text = plain(`${s.title} ${s.artist} ${s.album}`); return words.every((w) => text.includes(w)) }))
    .sort((a, b) => Number(!matches(a.title)) - Number(!matches(b.title)))   // title matches first
})
const shownSongs = computed(() => matchedSongs.value.slice(0, 30))

function toggleGroup(key: keyof typeof groups, open?: boolean) {
  groups[key] = open ?? !groups[key]
  try { localStorage.setItem(GROUPS_KEY, JSON.stringify(groups)) } catch (_) {}
}
const creating = ref(false)
const newListName = ref('')
const newListInput = ref<HTMLInputElement>()
function newPlaylist() {
  toggleGroup('lists', true)
  creating.value = !creating.value
  if (creating.value) nextTick(() => newListInput.value?.focus())
}
async function createPlaylist() {
  const name = newListName.value.trim()
  if (!name) { creating.value = false; return }
  await createNamed(name)
}
/** A new list with this name (of the server when there is one, else of this device), opened. */
async function createNamed(name: string) {
  if (!server || pocket) {
    const list = createList(name)
    newListName.value = ''
    creating.value = false
    go({ v: 'llist', id: list.id })
    return
  }
  try {
    const created = await api.createPlaylist(name.trim())
    newListName.value = ''
    creating.value = false
    await refreshPlaylists()
    go({ v: 'playlist', id: created.id })
  } catch (err: any) { notify(err?.message || String(err), true) }
}
async function connect() {
  if (!server) return
  state.error = ''
  restoreLibrary()
  // the library is asked at once, not after making sure the service can download (one round trip less to see it)
  const asked = Promise.all([refreshFollows(), refreshPlaylists(), refreshDownloads(), refreshAlbums()])
  try {
    await api.ensureConnected()
    state.connected = true
    if (props.me) {
      startConnect(api, props.me, notify, !!props.oneTab)
      // what is listened to and where it was left, shared with the user's other devices; and the player's settings
      startHandoff(api, props.me)
      startPrefs(api)
      startSaved(api)
      // the listening diary too: «Tu banda sonora» counts every device (what this one kept, sent; then the years again)
      if (!pocket) startDiary(api, props.me.id).then(() => loadYears())
    }
  } catch (err: any) {
    // no network (the gym, the plane…): what was kept shows, and what is on this device plays
    state.error = !err?.status && memo
      ? `Sin conexión con ${where}: ves tu biblioteca como la dejaste y suena lo guardado en ${here}.`
      : `No se pudo conectar El Reproductor con ${where}: ${err?.message || err}`
    return
  }
  await Promise.all([asked, refreshUnplaced()])
}

// ---- deleting music: to the cloud's trash bin, then empty folders, then the service forgets it ----
interface Removing extends RemoveRequest { paths: string[]; busy: boolean; done: number; resolve: (ok: boolean) => void }
const removing = ref<Removing | null>(null)
function remove(req: RemoveRequest): Promise<boolean> {
  const paths = [...new Set(req.paths.filter((p): p is string => !!p))]
  if (!paths.length) {
    notify(`No hay nada de eso en ${where}.`, true)
    return Promise.resolve(false)
  }
  return new Promise((resolve) => { removing.value = { ...req, paths, busy: false, done: 0, resolve } })
}
async function answerRemove(ok: boolean) {
  const r = removing.value
  if (!r || r.busy) return
  if (!ok) {
    removing.value = null
    r.resolve(false)
    return
  }
  r.busy = true
  const gone: string[] = []
  let failed = 0
  for (const path of r.paths) {
    try {
      await files.remove(path)
      gone.push(path)
    } catch (err: any) {
      if (err?.status === 404) gone.push(path)  // already gone
      else failed++
    }
    r.done++
  }
  if (!pocket) await pruneFolders(gone)
  try {
    if (gone.length) await api.forget(gone)
    if (r.unfollow && !failed) await api.unfollow(r.unfollow)
  } catch (err: any) {
    notify(err?.message || String(err), true)
  }
  notify(failed ? `Borradas ${gone.length}; ${failed} no se ${failed === 1 ? 'pudo' : 'pudieron'} borrar.` : gone.length === 1 ? 'Borrada 1 canción.' : `Borradas ${gone.length} canciones.`, failed > 0)
  removing.value = null
  r.resolve(gone.length > 0)
  await Promise.all([refreshFollows(), refreshDownloads(), refreshAlbums(), refreshPlaylists(), loadFolders()])
}
/** Folders left with no songs (a cover at most) go too, up to the artist's; never the music root's own folders. */
async function pruneFolders(paths: string[]) {
  const keepDepth = rootPath.split('/').length + 1          // /Música/Artistas stays
  const dirs = [...new Set(paths.map((p) => p.slice(0, p.lastIndexOf('/'))))].sort((a, b) => b.length - a.length)
  const done = new Set<string>()
  for (let dir of dirs) {
    while (dir.startsWith(`${rootPath}/`) && dir.split('/').length > keepDepth && !done.has(dir)) {
      done.add(dir)
      try {
        const found = await files.list(dir)
        if (found.folders.length || found.files.some((f) => isAudioName(f.name))) break
        await files.remove(dir)
      } catch (_) {
        break
      }
      dir = dir.slice(0, dir.lastIndexOf('/'))
    }
  }
}

const library = reactive({ artists: allArtists, albums, lists, folders: computed(() => allFolders.value), loaded })
// the karaoke: its table (who sings, the queue, what was sung), kept on this device; its queue, prepared by the app
const mesa = props.karaoke ? new Mesa(props.karaoke, {
  url: async (c) => (await files.play(c as Song)).url,
  letra: (c) => lyricsOf(c as Song, { api: server && !pocket ? api : null, device, letras: props.letras || null })
}) : null
// the lyrics no source has, written by the karaoke pack on this PC (and corrected by hand) — kept here, and on the server
const generador = props.letras && props.karaoke?.backend.letras
  ? new GeneradorLetras(props.karaoke.backend.letras, props.letras, { api: () => (server && !pocket ? api : null), url: async (s) => (await files.play(s)).url, notify })
  : null
if (generador) generador.refresh().catch(() => {})
if (props.letras && server && !pocket) {
  // what was written or corrected without the server, to it (now and every 10 minutes, in case it was down)
  const pendientes = () => subirPendientes(api, props.letras!).catch(() => 0)
  setTimeout(pendientes, 15_000)
  setInterval(pendientes, 600_000)
}
if (mesa) provide(MESA, mesa)
// its stage: on the TV (a window of its own) or over this one; the music that was playing, paused
const escenario = mesa ? new Escenario(mesa, props.karaokePantallas || null, { antes: () => pausePlayer() }) : null
if (escenario) provide(ESCENARIO, escenario)
provide(STORE, { api, server, pocket, device, engine, offline, memo, musicRoot, cloudName, where, here, cloud, files, openFetch: props.openFetch || null, mini: props.miniWindow || null, letras: { almacen: props.letras || null, generador }, library, state, refreshFollows, refreshPlaylists, refreshDownloads, go, view, notify, sl, remove })

// ---- folders of the music root (the music that is not by followed artist yet) ----
const folders = ref<{ path: string; name: string }[]>([])
async function loadFolders() {
  if (!server || pocket) return
  try {
    const found = await files.list(rootPath)
    folders.value = found.folders
      .filter((f) => f.name !== 'Artistas')
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
  } catch (_) { folders.value = [] }
}

/** The cloud's folders, then the folders of this device the app reads. */
const allFolders = computed<Entry[]>(() => [
  ...folders.value.map((f) => ({ key: `f${f.path}`, name: f.name, view: { v: 'folder', path: f.path } as View })),
  ...(device ? device.state.roots.map((r) => ({ key: `d${r}`, name: r.split(/[\\/]/).filter(Boolean).pop() || r, title: r, device: true, view: { v: 'lfolder', path: r } as View })) : [])
])

// ---- a phone: the tabs at the bottom, and what the library pins at its top ----
interface Tab { key: string; label: string; icon: string; view: View; count?: number }
const tabs = computed<Tab[]>(() => [
  { key: 'home', label: 'Inicio', icon: 'rp-i-home', view: { v: 'home' } },
  { key: 'search', label: 'Buscar', icon: 'rp-i-search', view: { v: 'search' } },
  { key: 'library', label: 'Tu biblioteca', icon: 'rp-i-playlist', view: { v: 'library' } },
  ...(server ? [{ key: 'downloads', label: 'Descargas', icon: 'rp-i-download', view: { v: 'downloads' } as View,
                  count: state.downloads.active.length || undefined }]
    : engine ? [{ key: 'get', label: 'Descargar', icon: 'rp-i-download', view: { v: 'get' } as View }] : [])
])
/** the tab lit: the one of the page, or for a page opened from a tab (an album, an artist…), that tab */
const tab = ref('home')
watch(() => view.value.v, (v) => {
  const own: Record<string, string> = { home: 'home', search: 'search', library: 'library', downloads: 'downloads', get: 'get', settings: 'home' }
  if (own[v]) tab.value = own[v]
}, { immediate: true })
function openTab(t: Tab) {
  if (tab.value === t.key && view.value.v === t.view.v) { mainEl.value?.scrollTo({ top: 0, behavior: 'smooth' }); return }
  // «Buscar»: back to the last search, as it was (searchmemory.ts)
  go(t.key === 'search' ? searchView() : t.view)
}
function goBack() { if (history.length > 1) history.back(); else go({ v: 'home' }) }
const pinned = computed(() => [
  ...(server && !pocket && (soundliftState.url || soundliftState.unplaced) ? [{ key: 'soundlift', name: 'Descargar por enlace', note: 'Pega enlaces o busca canciones sueltas', icon: 'rp-i-music', view: { v: 'soundlift' } as View }] : []),
  ...(server && !pocket ? [{ key: 'spotify', name: 'Traer tu Spotify', note: 'Tus listas y lo que sigues', icon: 'rp-i-up', view: { v: 'spotify' } as View }] : [])
])

// ---- player: cloud path → playable URL ----
// a song to listen to: found on YouTube Music first, by its very video (ytmusic.ts); not there, it is said before it sounds
setYtMusic(files.stream && props.openFetch ? new YtMusic(props.openFetch) : null)
setResolver(async (song, now) => {
  const yt = ytMusic()
  if (!yt || !song.stream || song.path || song.device) return files.play(song, now)
  // not reached: the app's host looks for it itself
  const videos = yt.known(song.stream) ?? (now ? await yt.find(song.stream).catch(() => null) : null)
  const missing = () => Object.assign(new Error('no está en YouTube Music'), { missing: true })
  if (now && videos && !videos.length) throw missing()
  try {
    return await files.play({ ...song, stream: { ...song.stream, videos: videos || undefined } }, now)
  } catch (err: any) {
    // it is there but YouTube does not give it (taken down, not in this country): as if it were not
    if (err?.missing) yt.lost(song.stream)
    throw err
  }
})
// a song to listen to that one has (on this device, in the cloud, downloaded since): it plays from there
setLocalizer(localizer(server ? api : null, device))
// the radio, when the queue ends: songs like the last ones, of the library (and of the artists Deezer relates, if the
// app can ask it)
setRadio((seeds, exclude) => radioSongs(seeds, exclude, { api: server && !pocket ? api : undefined, device, artists: () => library.artists, fetcher: props.openFetch || null }))
/** the list what sounds comes from (marked in the library) */
const sounding = (v: View) => !!playingFrom.value && playingFrom.value.key === listKey(v)
// what is played from a list's page counts for that list («Lo que más escuchas» on Inicio)
setSourceOf(() => {
  const v = view.value
  const key = listKey(v)
  if (!key) return null
  const name = v.v === 'playlist' ? state.playlists.find((p) => p.id === v.id)?.name : v.v === 'llist' ? mine.lists.find((l) => l.id === v.id)?.name : 'Me gusta'
  return { kind: 'list', key, name: name || '', view: v }
})

// ---- keep an eye on downloads while something is going on ----
let poll: any = null
function schedule() {
  clearTimeout(poll)
  const busy = state.downloads.active.length > 0 || isBusy(state.follows)
  poll = setTimeout(async () => {
    if (!server) return
    if (document.visibilityState === 'visible' && state.connected) await refreshDownloads()
    if (document.visibilityState === 'visible' && isBusy(state.follows)) await refreshFollows()
    if (document.visibilityState === 'visible' && view.value.v !== 'soundlift') await Promise.all([sl.refreshCounts(), refreshUnplaced()])
    schedule()
  }, busy ? 4000 : 30000)
}

/**
 * The keyboard: space plays and pauses; Ctrl+←/→ the previous and next song, Ctrl+↑/↓ the volume, Shift+←/→ 5 s back and
 * forward. The mini player, which has nothing to scroll, also takes the arrows alone (←/→ the second, ↑/↓ the volume).
 * Not while writing (a search, a name); on a slider, its arrows are its own.
 */
function onKey(e: KeyboardEvent) {
  const target = e.target as HTMLElement
  // «Tu banda sonora» has its own keys
  if (e.altKey || e.metaKey || e.defaultPrevented || view.value.v === 'year') return
  if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return
  const arrows = (props.mini && !e.ctrlKey && !e.shiftKey) ? 'plain' : e.ctrlKey && !e.shiftKey ? 'ctrl' : e.shiftKey && !e.ctrlKey ? 'shift' : ''
  const act = (fn: () => void) => { e.preventDefault(); fn() }
  switch (e.code) {
    case 'Space':
      // a button with the focus (reached with Tab) is pressed with space, as always
      if (target?.tagName !== 'BUTTON' && !e.ctrlKey && !e.shiftKey) act(control.toggle)
      break
    case 'ArrowLeft': case 'ArrowRight': {
      const forward = e.code === 'ArrowRight'
      if (arrows === 'ctrl') act(forward ? control.next : control.prev)
      else if (arrows === 'shift' || arrows === 'plain') act(() => control.seekBy(forward ? 5 : -5))
      break
    }
    case 'ArrowUp': case 'ArrowDown':
      if (arrows === 'ctrl' || arrows === 'plain') act(() => control.volumeBy(e.code === 'ArrowUp' ? 0.05 : -0.05))
      break
  }
}

// «Tu banda sonora»: Deezer's genres and pictures (with the app's fetch), the years there are, the December notice
// Deezer for «Tu banda sonora» (genres, pictures): the app's own, else through the server (the web)
setYearFetcher(props.openFetch || (server && !pocket ? api.deezerFetcher() : null))
const hasYears = computed(() => years.list.some((y) => yearReady(y)))

/** The sidebar's sections (a wide screen), each an icon: its name on hover, with how many are waiting or failed. */
interface NavItem { key: string; label: string; title?: string; icon: string; on: boolean; go: () => void; spin?: boolean; count?: number; countClass?: string }
const navItems = computed<NavItem[]>(() => {
  const v = view.value.v
  const to = (next: View) => () => go(next)
  const items: NavItem[] = [
    { key: 'home', label: 'Inicio', icon: 'rp-i-home', on: v === 'home', go: to({ v: 'home' }) },
    { key: 'search', label: 'Buscar', icon: 'rp-i-search', on: v === 'search', go: () => { if (v !== 'search') go(searchView()) } }
  ]
  if (hasYears.value) items.push({ key: 'years', label: 'Tus bandas sonoras', icon: 'rp-i-music', on: v === 'years' || v === 'year', go: to({ v: 'years' }) })
  if (mesa) {
    const n = mesa.state.cola.length
    items.push({ key: 'karaoke', label: 'Karaoke', title: n ? `Karaoke · ${n} en la cola` : 'Karaoke', icon: 'rp-i-mic', on: v === 'karaoke', go: to({ v: 'karaoke' }), count: n || undefined })
  }
  if (engine && !server) items.push({ key: 'get', label: 'Descargar música', icon: 'rp-i-download', on: v === 'get', go: to({ v: 'get' }) })
  if (server) {
    const active = state.downloads.active.length, failed = state.downloads.failed.length
    items.push({ key: 'downloads', label: 'Descargas', icon: 'rp-i-download', on: v === 'downloads', go: to({ v: 'downloads' }), spin: downloading.value,
                 title: active ? `Descargas · ${active} descargándose o en espera` : failed ? `Descargas · ${failed} con fallos` : 'Descargas',
                 count: active || failed || undefined, countClass: !active && failed ? 'rp-navcount-bad' : '' })
    if (soundliftState.url || soundliftState.unplaced) {
      const decide = soundliftState.review + soundliftState.unplaced
      items.push({ key: 'soundlift', label: 'Descargar por enlace', icon: 'rp-i-web', on: v === 'soundlift', go: to({ v: 'soundlift' }), spin: soundliftState.active > 0,
                   title: decide ? `Descargar por enlace · ${decide} ${decide === 1 ? 'canción necesita' : 'canciones necesitan'} que decidas` : 'Descargar por enlace',
                   count: decide || undefined, countClass: 'rp-navcount-bad' })
    }
    if (!pocket) items.push({ key: 'spotify', label: 'Traer tu Spotify', icon: 'rp-i-up', on: v === 'spotify', go: to({ v: 'spotify' }) })
  }
  return items
})
onMounted(() => {
  loadYears().then(() => remindYear())
  connect()
  loadFolders()
  if (server) { sl.refreshCounts(); schedule() }
  window.addEventListener('keydown', onKey)
})
// the playlists kept on the device get what was added to them (on connecting, then every 10 minutes)
let keepTimer: any = null
if (offline) {
  const keep = () => {
    if (!state.connected) return
    offline.syncKept(api).catch(() => {})
    // what is saved here once it reaches the cloud: what arrived while the app was closed, too
    if (offline.state.wanted.length) offline.syncWanted(api).catch(() => {})
  }
  watch(() => state.connected, (on) => { if (on) keep() })
  keepTimer = setInterval(keep, 600000)
}
onBeforeUnmount(() => {
  stopConnect()
  stopHandoff()
  stopDiary()
  stopPrefs()
  stopSaved()
  clearInterval(keepTimer)
  clearTimeout(poll)
  window.removeEventListener('keydown', onKey)
})
</script>
