/** What every page of the app shares: the API, the followed artists and how to move around. */
import { inject, reactive, type InjectionKey, type Ref } from 'vue'
import type { Api, Downloads, Follow, PlaylistSummary, Release } from './api.ts'
import type { DeviceLibrary } from './device.ts'
import type { LocalEngine } from './engine.ts'
import type { Offline } from './offline.ts'
import type { Memo } from './memo.ts'
import type { Song } from './library.ts'
import type { Soundlift } from './soundlift.ts'
import type { View } from './views.ts'
import type { AlmacenLetras, GeneradorLetras } from './generadas.ts'

export { queryFromView, viewFromQuery, type View } from './views.ts'

/** A thing of the library (a list, an artist, a folder) as the sidebar and «Tu biblioteca» show it: it leads to `view`. */
/** `covers` and `seed`: a list without a picture of its own shows a mix of these (ListCover) */
export interface LibraryEntry { key: string; name: string; note?: string; picture?: string | null; view: View; device?: boolean; title?: string
  covers?: string[]; seed?: string }

/** The desktop's mini player (MiniPlayer): its window made a card, always on top and anywhere on the screen, and back;
 *  `compact`: the card shrunk to a bar (as the phone's widget), kept for the next times. Only an app that can do it with
 *  its window gives it. `minimize` and `close`: the window's own buttons, which the card (without frame) shows itself. */
export interface MiniWindow {
  enter(): void
  exit(): void
  readonly compact: boolean
  setCompact(on: boolean): void
  minimize?(): void
  close?(): void
}

/** Something the audio element can play, and how to give it back when the song changes. */
export interface Playable { url: string; release?: () => void }

/** What is in a folder of the music (only audio files; paths as the player uses them). */
export interface Listing {
  folders: { path: string; name: string }[]
  files: { path: string; name: string; size: number }[]
}

/**
 * The music's files, as each platform reaches them: the web through the cloud's WebDAV with its session,
 * the apps through their own side. A missing folder or file fails with `status: 404`.
 */
export interface Files {
  list(dir: string): Promise<Listing>
  /** to the cloud's bin; a file already gone counts as removed */
  remove(path: string): Promise<void>
  /** a URL the audio element can play */
  /** `now`: it is about to sound: one YouTube does not give whole fails here, not halfway */
  play(song: Song, now?: boolean): Promise<Playable>
  /** it can play a song one does not have (`Song.stream`), straight from YouTube Music */
  stream?: boolean
  /** those songs (the ones a page shows) are got ready beforehand, so they sound at once when played */
  prepare?(songs: Song[]): void
}

export interface Store {
  /** the El Reproductor service; only the server's pages use it (they show only when `server`) */
  api: Api
  /** connected to a server of El Reproductor (else only the device's music and what is yours on it) */
  server: boolean
  /** no server, but the app answers the catalogue's pages itself (pocket.ts): searching Deezer, listening and
   *  downloading to the device; `server` is true then too (those pages show), what only a server has does not */
  pocket: boolean
  /** the music of this device, when the platform has some (the apps) */
  device: DeviceLibrary | null
  /** an app's own download engine (soundlift on the device), when it has one */
  engine: LocalEngine | null
  /** songs of the cloud kept on the device (an app connected to a server) */
  offline: Offline | null
  /** what the pages showed last time, kept on this device to show it at once (an app with a server; null: the web) */
  memo: Memo | null
  musicRoot: string
  /** the cloud's name, as people know it (where deleted songs go, where soundlift delivers) */
  cloudName: string
  /** where the music is, in words: «tu nube» (the web) or «este equipo» (an app with its own engine) */
  where: string
  /** this device, in words: «este teléfono», «este equipo» ('' the web, which keeps nothing) */
  here: string
  /** the cloud of a server, in words («tu nube»); '' when what is downloaded stays on this device (no server) */
  cloud: string
  files: Files
  /** the app's own fetch, which reaches any site (an app's host, the desktop's; null on the web, where the browser does
   *  not let a page ask other sites): the song's info is asked to Deezer with it, without a server */
  openFetch: ((url: string, init?: RequestInit) => Promise<Response>) | null
  /** the mini player's window, when the app has one (the desktop's) */
  mini: MiniWindow | null
  /** the lyrics written on this device (the desktop's) and its karaoke pack writing them, when the app can */
  letras: { almacen: AlmacenLetras | null; generador: GeneradorLetras | null }
  /** the library's lists, artists and folders (what the sidebar shows), and whether they have loaded */
  library: { artists: LibraryEntry[]; albums: LibraryEntry[]; lists: LibraryEntry[]; folders: LibraryEntry[]; loaded: boolean }
  state: { follows: Follow[]; playlists: PlaylistSummary[]; downloads: Downloads; albums: Release[]; loaded: boolean; connected: boolean; error: string }
  refreshFollows: () => Promise<void>
  refreshPlaylists: () => Promise<void>
  refreshDownloads: () => Promise<void>
  /** moves to a page; `replace`: without a new entry in the history (to keep a search's words, say) */
  go: (view: View, replace?: boolean) => void
  /** the page on screen */
  view: Readonly<Ref<View>>
  notify: (text: string, error?: boolean) => void
  sl: Soundlift
  /** Deletes songs from the cloud (to its trash bin) after asking; true when something was deleted. */
  remove: (req: RemoveRequest) => Promise<boolean>
}

export interface RemoveRequest {
  title: string
  paths: (string | null | undefined)[]
  detail?: string
  /** an artist to stop following once their music is gone */
  unfollow?: number
}

export const STORE: InjectionKey<Store> = Symbol('reproductor')

export function createState(): Store['state'] {
  return reactive({ follows: [], playlists: [], downloads: { active: [], waiting: 0, failed: [], recent: [] }, albums: [], loaded: false, connected: false, error: '' })
}

export function useStore(): Store {
  const store = inject(STORE)
  if (!store) throw new Error('El Reproductor: store not provided')
  return store
}
