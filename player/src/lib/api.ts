/** El Reproductor's API (see the service's app.py). Every call carries an Authorization header the
 *  service checks against the cloud: the web session's bearer token, or basic with an app password (the apps). */
import { logEvent, type DiaryEventKind } from './diary.ts'

export type Mode = 'all' | 'since' | 'new'
export type Kind = 'album' | 'ep' | 'single' | 'compile' | 'live'
export type Status = 'wanted' | 'skipped' | 'downloading' | 'done' | 'failed' | 'preview-wanted' | 'preview-skipped' | 'preview-pending'

export interface Rules {
  mode: Mode
  since_year: number | null
  types: Kind[]
}

export interface Follow extends Rules {
  artist_id: number
  name: string
  picture: string | null
  followed_on: string
  /** epoch seconds of the last look at Deezer; null while a check is due */
  checked: number | null
  check_error: string | null
  counts: Partial<Record<Status, number>>
}

export interface Artist {
  id: number
  name: string
  picture: string | null
  fans: number | null
  albums: number | null
  followed?: boolean
}

export interface DeliveredFile {
  title: string
  artist: string
  status: string
  /** in the personal space; null for a song soundlift could not get */
  path: string | null
  /** the Deezer song it is (to add it to a playlist) */
  track_id?: number | null
  isrc?: string | null
  duration?: number
}

/** How far a download is: songs finished of the total, soundlift's phase, and the fraction done (counting the song under way). */
export interface DownloadProgress {
  done: number
  total: number
  stage?: 'queued' | 'resolving' | 'searching' | 'downloading' | 'finishing' | 'running'
  fraction?: number
}

export interface Release {
  release_id: number
  artist_id: number
  artist_name?: string | null
  title: string
  kind: string
  date: string
  cover: string | null
  tracks: number
  status: Status
  reason: string
  manual?: number
  attempts?: number
  result?: { done: number; review: number; failed: number } | null
  error?: string | null
  files?: DeliveredFile[] | null
  /** a loose song (kind 'song'): its Deezer track and the release it is from */
  track_id?: number | null
  album_id?: number | null
  /** while downloading: songs ready of the total */
  progress?: DownloadProgress | null
  /** epoch seconds of its last change */
  updated?: number
  /** its artist is followed (else it was asked for by hand) */
  followed?: number | boolean
}

export interface Downloads {
  active: Release[]
  waiting: number
  failed: Release[]
  recent: Release[]
}

export interface ReleaseDetail extends Release {
  tracklist: { title: string; duration: number }[]
}

export interface AlbumHit {
  id: number
  title: string
  cover: string | null
  kind: string
  date: string
  artist_id: number | null
  artist_name: string
  tracks: number | null
  /** its status in my library, if any */
  status: Status | null
}

export interface HeldFile {
  path: string
  release_id: number
  title: string
  artist: string
  album: string
  cover: string | null
}

export interface TrackHit {
  id: number
  title: string
  duration: number
  isrc?: string | null
  artist_id: number | null
  artist_name: string
  album_id: number | null
  album_title: string
  cover: string | null
  /** the song on Deezer */
  link?: string | null
  /** what I have of it: downloaded, on its way, or nothing */
  have: 'done' | 'coming' | null
  /** where it plays from, once downloaded */
  file: HeldFile | null
  /** of an artist's songs (/api/artists/<id>/songs): its release's date, its place on it and how much it is listened
   *  to on Deezer */
  date?: string
  position?: number
  rank?: number
}

/** A song the reorganisation could not place: Deezer did not recognise it (it stays in its old folder). */
export interface Unplaced {
  path: string
  title: string
  artist: string
  album: string
  duration: number
  reason: string
  /** what is searched in Deezer by default */
  query: string
}

/** Everyone on a song, as Deezer says: its main artists first, then who features on it. */
export interface SongArtist { id: number; name: string; role: 'main' | 'featured'; picture: string | null }
/** A song with everything Deezer knows of it (the player's ⓘ). */
export interface SongInfo {
  id: number
  title: string
  /** «Remix», «Live»… */
  version: string
  duration: number
  isrc: string | null
  date: string
  bpm: number | null
  explicit: boolean
  track_position: number | null
  disk_number: number | null
  link: string
  artists: SongArtist[]
  album: { id: number; title: string; cover: string | null; kind: string; date: string; tracks: number | null; label: string; genres: string[]; artist_name: string } | null
}

/** A release with everything Deezer says of it (its page's ⓘ). */
export interface AlbumInfo {
  id: number
  title: string
  cover: string | null
  kind: string
  date: string
  artist_id: number | null
  artist_name: string
  tracks: number | null
  artists: SongArtist[]
  label: string
  genres: string[]
  /** seconds */
  duration: number
  fans: number | null
  upc: string
  explicit: boolean
  link: string
}
/** An artist with everything Deezer says of them (their page's ⓘ). */
export interface ArtistInfo extends Artist {
  picture_big: string | null
  /** how many releases of each kind (album, ep, single, compile) */
  releases: Record<string, number>
  first: string
  last: string
  genres: string[]
  related: Artist[]
  link: string
}

export interface AlbumPage {
  id: number
  title: string
  cover: string | null
  kind: string
  date: string
  artist_id: number | null
  artist_name: string
  tracks: number | null
  /** my row of it (downloaded, wanted, skipped…), if any */
  mine: Release | null
  followed: boolean
  songs: TrackHit[]
}

export interface DeezerPlaylistHit {
  id: number
  title: string
  cover: string | null
  tracks: number | null
  owner: string
}

export interface DeezerPlaylistPage extends DeezerPlaylistHit {
  description: string
  songs: TrackHit[]
}

export type ItemKind = 'song' | 'release' | 'artist' | 'file'

export interface PlaylistSummary {
  id: number
  name: string
  created: number
  updated: number
  items: number
  in_navidrome: boolean
  nd_error: string | null
  /** its «Descargar»: what it has is downloaded (else it is only listened to, what is not here from YouTube Music) */
  download?: boolean
  /** a picture of its own (a data: URL), else `covers`: some of what it has, for a mix (ListCover) */
  cover?: string | null
  covers?: string[]
}

export interface PlaylistEntry {
  id: number
  kind: ItemKind
  deezer_id: number
  title: string
  subtitle: string
  cover: string | null
  artist_id: number | null
  release_id: number | null
  /** a file already in the cloud (the songs of the old folder playlists) */
  path?: string | null
  added_on: string
  new_too: boolean
  /** an artist: their releases left out of the playlist */
  skip_releases: number[]
  /** nothing of it can play (not in the cloud, and the catalogue does not give it now) */
  pending: boolean
  /** how many of its songs are not in the cloud (they play from YouTube Music) */
  streamed?: number
}

export interface PlaylistSong {
  key: string
  path: string
  title: string
  artist: string
  album: string
  cover: string | null
  duration: number
  release_id: number
  artist_id: number
  isrc: string | null
  item_id: number
  /** the album it is on, and the Deezer song */
  album_id?: number | null
  track_id?: number | null
  /** not in the cloud: it plays from YouTube Music (`path` is empty) */
  stream?: boolean
}

/** A playlist holding something: by itself (`own`, or `file` in an old folder list: out by `item_id`), or a song that
 *  comes in with a release or an artist of the list (`release`/`artist`: left out by `key`). */
export interface Containing {
  playlist_id: number
  via: 'own' | 'file' | 'release' | 'artist'
  item_id: number
  /** the list's entry it is in (the song, or the release or artist it comes with) */
  title: string
  key: string | null
  /** the song's own title */
  song: string
}

export interface Playlist extends PlaylistSummary {
  /** songs, releases and artists (the files of an old folder playlist are only in `songs`) */
  entries: PlaylistEntry[]
  file_entries: number
  excluded: { key: string; title: string }[]
  songs: PlaylistSong[]
}

export interface ArtistPage extends Artist {
  follow: Follow | null
  releases: Release[]
}

// ---- moving from Spotify (phase 7): its data download paired with Deezer ----
export type SpotifyStatus = 'found' | 'doubtful' | 'missing' | 'skipped'
export interface SpotifyPick<T> {
  status: SpotifyStatus | null
  score?: number
  /** what it is on Deezer (chosen by El Reproductor or by hand) */
  match: T | null
  candidates: (T & { score?: number })[]
  manual?: boolean
  error?: string
}
export interface SpotifySong extends SpotifyPick<TrackHit> { uri: string; title: string; artist: string; album: string }
export interface SpotifyAlbum extends SpotifyPick<AlbumHit> { uri: string; title: string; artist: string; download: boolean }
export interface SpotifyArtist extends SpotifyPick<Artist> { uri: string; name: string; mode: Mode | 'none'; since_year: number | null }
export interface SpotifyPlaylist { key: string; name: string; kind: 'playlist' | 'liked'; include: boolean; songs: string[] }
export interface SpotifySummary {
  playlists: number
  songs: Partial<Record<SpotifyStatus | 'pending', number>>
  albums: Partial<Record<SpotifyStatus | 'pending', number>>
  artists: Partial<Record<SpotifyStatus | 'pending', number>>
  skipped: { local: number; episodes: number }
  per_playlist: { key: string; name: string; kind: string; include: boolean; total: number; found: number }[]
  artists_bytes: number
  albums_bytes: number
}
export interface SpotifyImport {
  id: number
  status: 'matching' | 'ready' | 'error' | 'applying' | 'applied'
  progress: { done: number; total: number } | null
  error: string | null
  created: number
  updated: number
  summary: SpotifySummary
  free_bytes: number
  album_bytes: number
  /** what the import made, once applied */
  applied: { playlists_created: number; playlists_updated: number; songs_added: number; follows: number; already_followed: number
    albums: number; albums_failed: number; at: number } | null
  data?: { playlists: SpotifyPlaylist[]; songs: Record<string, SpotifySong>; albums: SpotifyAlbum[]; artists: SpotifyArtist[] }
}
export interface SpotifyChoices {
  playlists?: Record<string, { include?: boolean; name?: string }>
  albums?: Record<string, { download?: boolean }>
  artists?: Record<string, { mode?: Mode | 'none'; since_year?: number | null }>
}

export interface Lyrics {
  found: boolean
  /** where they came from: Deezer, LRCLIB, «archivo .lrc» or «Generada» (written by a karaoke pack, generadas.ts) */
  source: string | null
  instrumental: boolean
  /** lines with the second they start at (generated ones: also where they end and each word's times) */
  synced: { t: number; text: string; e?: number; palabras?: { t: number; e: number; w: string }[]; fija?: boolean }[] | null
  plain: string | null
  /** which song a hand-made shift belongs to, and that shift in seconds (+: later), the same for everyone */
  key: string
  offset: number
  /** generated lyrics: what Whisper heard, with which model, whether someone corrected them, and when (seconds) */
  generated?: { language: string; model: string; edited: boolean; updated: number; removed?: { t: number; e: number }[] }
}

export type DeviceKind = 'web' | 'desktop' | 'android'
/** What a device plays, as it tells the others (`time` at the moment it told: see DeviceInfo.age). */
export interface RemoteState {
  song: { key: string; title: string; artist: string; album: string; cover: string | null; duration: number } | null
  index: number
  length: number
  playing: boolean
  time: number
  duration: number
  volume: number
  shuffle: boolean
  repeat: boolean
}
export interface DeviceInfo {
  id: string
  name: string
  kind: DeviceKind
  /** the device asking */
  me: boolean
  online: boolean
  state: RemoteState | null
  /** seconds since it told its state */
  age: number
}
export interface DeviceCommand { seq: number; from: string; type: string; data: Record<string, any> }

/** Gives the Authorization header of each call (it may change: a web session renews its token). */
export type Auth = () => string
/** How requests go out: the browser's fetch, or an app's own (Tauri's, from Rust: no CORS). */
export type Fetch = (input: string, init?: RequestInit) => Promise<Response>

/** What the user did, told to the listening diary once the server (or the app, without one) did it; what it answers,
 *  as it was. */
function logged<T>(kind: DiaryEventKind, extra: (r: T) => Parameters<typeof logEvent>[1]) {
  return (r: T): T => { try { logEvent(kind, extra(r)) } catch (_) {} return r }
}

/** The diary of every device of the user between two moments, as the server keeps it (diarysync.ts reads it). */
export interface RemoteDiary { plays: unknown[]; events: unknown[]; songs: unknown[] }
/** A song of «Me gusta» on any device, from the diary: as its last like or unlike left it, and when (its song, liked). */
export interface RemoteLike { key: string; liked: boolean; at: number; song: unknown | null }

export class Api {
  /** `mintAppToken`: makes an app password the service keeps to download in the background (the web mints one
   *  in the cloud; an app already logs in with one and hands it over itself). */
  constructor(readonly baseUrl: string, readonly auth: Auth, private mintAppToken?: () => Promise<string>) {
    this.baseUrl = baseUrl.replace(/\/+$/, '')
  }

  /** how requests go out (an app sets its own) */
  fetch: Fetch = (input, init) => globalThis.fetch(input, init)
  /** answered in the app itself, without a server (pocket.ts): only the catalogue and what is downloaded to the device */
  pocket = false

  static bearer(token: () => string): Auth { return () => `Bearer ${token()}` }
  static basic(user: string, password: string): Auth {
    const bytes = new TextEncoder().encode(`${user}:${password}`)
    let bin = ''
    for (const b of bytes) bin += String.fromCharCode(b)
    const header = `Basic ${btoa(bin)}`
    return () => header
  }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await this.fetch(this.baseUrl + path, {
      ...init,
      headers: { Authorization: this.auth(), 'Content-Type': 'application/json', ...((init.headers as any) || {}) }
    })
    if (!res.ok) {
      const detail = await res.json().then((b) => b.detail).catch(() => res.statusText)
      const err: any = new Error(typeof detail === 'string' ? detail : Array.isArray(detail) ? detail.map((d) => d.msg).join('; ') : res.statusText)
      err.status = res.status
      throw err
    }
    return res.json()
  }

  /** Who the service says we are ({connected, username}). */
  cloud() { return this.call<{ connected: boolean; username?: string }>('/api/cloud') }
  /** Hands the service an app password of this user, to download in the background. */
  connectCloud(token: string) { return this.call('/api/cloud/connect', { method: 'POST', body: JSON.stringify({ token }) }) }

  /** Makes sure the service holds an app token of this user: mints one the first time. */
  async ensureConnected(): Promise<void> {
    const status = await this.cloud()
    if (status.connected) return
    if (!this.mintAppToken) throw new Error('el servicio no tiene una contraseña de aplicación tuya')
    await this.connectCloud(await this.mintAppToken())
  }

  search(q: string) { return this.call<Artist[]>(`/api/search?q=${encodeURIComponent(q)}`) }
  /** An artist's most listened songs (Deezer's), each with what I have of it. */
  artistTop(id: number, limit = 10) { return this.call<TrackHit[]>(`/api/artists/${id}/top?limit=${limit}`) }
  /** Every song of their discography once (no lives, compilations nor singles already on an album), newest release
   *  first, each with what I have of it. */
  artistSongs(id: number) { return this.call<TrackHit[]>(`/api/artists/${id}/songs`) }
  /** Everything Deezer says of an artist, and of a release (their pages' ⓘ; 404 on a server too old). */
  artistInfo(id: number) { return this.call<ArtistInfo>(`/api/artists/${id}/info`) }
  albumInfo(id: number) { return this.call<AlbumInfo>(`/api/albums/${id}/info`) }
  /** A song's lyrics (LRCLIB), synced line by line when there are. */
  lyrics(artist: string, title: string, album = '', duration = 0, trackId?: number | null) {
    const q = new URLSearchParams({ artist, title, ...(album ? { album } : {}), ...(duration ? { duration: String(Math.round(duration)) } : {}),
                                    ...(trackId && trackId > 0 ? { track_id: String(trackId) } : {}) })
    return this.call<Lyrics>(`/api/lyrics?${q}`)
  }
  /** Shift a song's synced lyrics for everyone (0: as they came). */
  setLyricsOffset(key: string, source: string, offset: number) {
    return this.call<{ offset: number }>('/api/lyrics/offset', { method: 'PUT', body: JSON.stringify({ key, source, offset }) })
  }
  /** Lyrics a karaoke pack wrote (or someone corrected), for everyone; the server keeps the newest (`updated`). */
  saveGeneratedLyrics(body: { artist: string; title: string; lines: { t: number; e: number; text: string; palabras?: { t: number; e: number; w: string }[]; fija?: boolean }[];
                              removed: { t: number; e: number }[]; language: string; model: string; edited: boolean; updated: number }) {
    return this.call<{ language: string; model: string; edited: boolean; updated: number }>('/api/lyrics/generated', { method: 'PUT', body: JSON.stringify(body) })
  }
  dropGeneratedLyrics(artist: string, title: string) {
    return this.call<{ ok: boolean }>(`/api/lyrics/generated?${new URLSearchParams({ artist, title })}`, { method: 'DELETE' })
  }
  /** `quick`: the releases at once, without deciding yet what following would download ('preview-pending'). */
  artist(id: number, quick = false) { return this.call<ArtistPage>(`/api/artists/${id}${quick ? '?quick=true' : ''}`) }

  follows() { return this.call<Follow[]>('/api/follows') }
  follow(artistId: number, rules: Rules) {
    return this.call<Follow>('/api/follows', { method: 'POST', body: JSON.stringify({ artist_id: artistId, ...rules }) })
      .then(logged('follow', (f) => ({ item: `artist:${artistId}`, text: f?.name })))
  }
  changeRules(artistId: number, rules: Rules) {
    return this.call<Follow>(`/api/follows/${artistId}`, { method: 'PUT', body: JSON.stringify(rules) })
  }
  unfollow(artistId: number) {
    return this.call<{ unfollowed: number }>(`/api/follows/${artistId}`, { method: 'DELETE' }).then(logged('unfollow', () => ({ item: `artist:${artistId}` })))
  }
  checkNow() { return this.call<{ checking: number }>('/api/follows/check', { method: 'POST' }) }

  searchAlbums(q: string) { return this.call<AlbumHit[]>(`/api/search/albums?q=${encodeURIComponent(q)}`) }
  searchTracks(q: string) { return this.call<TrackHit[]>(`/api/search/tracks?q=${encodeURIComponent(q)}`) }
  searchPlaylists(q: string) { return this.call<DeezerPlaylistHit[]>(`/api/search/playlists?q=${encodeURIComponent(q)}`) }
  album(id: number) { return this.call<AlbumPage>(`/api/albums/${id}`) }
  deezerPlaylist(id: number) { return this.call<DeezerPlaylistPage>(`/api/deezer/playlists/${id}`) }
  downloadDeezerPlaylist(id: number) {
    return this.call<{ asked: number }>(`/api/deezer/playlists/${id}/download`, { method: 'POST' })
      .then(logged('download', (r) => ({ item: `dzlist:${id}`, n: r?.asked })))
  }
  /** Kept as a list of the user's (a list made, as the diary tells it). */
  saveDeezerPlaylist(id: number) {
    return this.call<Playlist>(`/api/deezer/playlists/${id}/save`, { method: 'POST', body: '{}' })
      .then(logged('list', (l) => ({ item: `dzlist:${id}`, text: l?.name })))
  }
  /** Everything of a song: its artists (who features on it too), its album, date, BPM… (404 on a server too old) */
  songInfo(trackId: number) { return this.call<SongInfo>(`/api/songs/${trackId}/info`) }
  downloadSong(trackId: number) {
    return this.call<Release>(`/api/songs/${trackId}/download`, { method: 'POST' }).then(logged('download', () => ({ item: `song:${trackId}` })))
  }

  // ---- the user's devices, as Spotify Connect (connect.ts) ----
  devices(me: string) { return this.call<DeviceInfo[]>(`/api/devices?me=${encodeURIComponent(me)}`) }
  putDevice(id: string, body: { name: string; kind: DeviceKind; state: RemoteState | null }) {
    return this.call<DeviceInfo[]>(`/api/devices/${id}`, { method: 'PUT', body: JSON.stringify(body) })
  }
  deviceEvents(id: string, since: number, wait: number) {
    return this.call<{ seq: number; commands: DeviceCommand[]; devices: DeviceInfo[] }>(`/api/devices/${id}/events?since=${since}&wait=${wait}`)
  }
  deviceCommand(target: string, sender: string, type: string, data: Record<string, unknown> = {}) {
    return this.call<{ sent: string }>(`/api/devices/${target}/commands`, { method: 'POST', body: JSON.stringify({ sender, type, data }) })
  }
  /** Leaving (the page closes): the others stop listing it at once. */
  leaveDevice(id: string) {
    this.fetch(`${this.baseUrl}/api/devices/${id}`, { method: 'DELETE', keepalive: true, headers: { Authorization: this.auth() } }).catch(() => {})
  }

  playlists() { return this.call<PlaylistSummary[]>('/api/playlists') }
  /** The playlists that hold this song, release or artist (by itself, or a song coming in with a release or an artist). */
  playlistsContaining(kind: Exclude<ItemKind, 'file'>, id: number) {
    return this.call<Containing[]>(`/api/playlists/containing?kind=${kind}&id=${id}`)
  }
  playlist(id: number) { return this.call<Playlist>(`/api/playlists/${id}`) }
  createPlaylist(name: string) {
    return this.call<Playlist>('/api/playlists', { method: 'POST', body: JSON.stringify({ name }) })
      .then(logged('list', (l) => ({ item: `playlist:${l?.id}`, text: l?.name || name })))
  }
  renamePlaylist(id: number, name: string) { return this.call<Playlist>(`/api/playlists/${id}`, { method: 'PUT', body: JSON.stringify({ name }) }) }
  /** its own picture (`null`: none, a mix of what it has) */
  setPlaylistCover(id: number, cover: string | null) {
    return this.call<Playlist>(`/api/playlists/${id}/cover`, { method: 'PUT', body: JSON.stringify({ cover }) })
  }
  deletePlaylist(id: number) { return this.call<{ removed: number }>(`/api/playlists/${id}`, { method: 'DELETE' }) }
  /** A list's «Descargar»: on, what it has is downloaded (and what comes into it); off, it is only listened to. */
  setPlaylistDownload(id: number, on: boolean) {
    return this.call<Playlist>(`/api/playlists/${id}/download`, { method: 'PUT', body: JSON.stringify({ on }) })
  }
  /** `skipReleases`: an artist's releases left out; `exclude`: a release's songs left out. */
  addToPlaylist(id: number, kind: ItemKind, deezerId: number,
                { newToo = true, skipReleases = [], exclude = [] }: { newToo?: boolean; skipReleases?: number[]; exclude?: { key: string; title: string }[] } = {}) {
    return this.call<Playlist>(`/api/playlists/${id}/items`, {
      method: 'POST', body: JSON.stringify({ kind, id: deezerId, new_too: newToo, skip_releases: skipReleases, exclude }) })
      .then(logged('list-add', (l) => ({ item: `${kind}:${deezerId}`, text: l?.name })))
  }
  removeFromPlaylist(id: number, itemId: number) { return this.call<Playlist>(`/api/playlists/${id}/items/${itemId}`, { method: 'DELETE' }) }
  changeItem(id: number, itemId: number, change: { new_too?: boolean; skip_releases?: number[] }) {
    return this.call<Playlist>(`/api/playlists/${id}/items/${itemId}`, { method: 'PATCH', body: JSON.stringify(change) })
  }
  reorder(id: number, itemIds: number[]) { return this.call<Playlist>(`/api/playlists/${id}/order`, { method: 'PUT', body: JSON.stringify({ items: itemIds }) }) }
  exclude(id: number, key: string, title: string) {
    return this.call<Playlist>(`/api/playlists/${id}/exclude`, { method: 'POST', body: JSON.stringify({ key, title }) })
  }
  include(id: number, key: string) { return this.call<Playlist>(`/api/playlists/${id}/exclude?key=${encodeURIComponent(key)}`, { method: 'DELETE' }) }

  releases(query: { status?: Status; artist?: number; recent?: boolean; limit?: number; lite?: boolean } = {}) {
    const params = new URLSearchParams()
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== false) params.set(k, String(v))
    return this.call<Release[]>(`/api/releases?${params}`)
  }
  release(id: number) { return this.call<ReleaseDetail>(`/api/releases/${id}`) }
  downloads() { return this.call<Downloads>('/api/downloads') }
  /** For each song of the catalogue, the user's file of it (null: they do not have it): to play it from there. */
  have(songs: { id: number; title: string; artist: string; album: string; duration: number; isrc: string | null }[]) {
    return this.call<(HeldFile | null)[]>('/api/have', { method: 'POST', body: JSON.stringify({ songs }) })
  }
  // ---- what the user listened to, on any of their devices, and where each device left its playback ----
  addPlay(song: object, at: number, device: string) {
    return this.call<{ at: number }>('/api/plays', { method: 'POST', body: JSON.stringify({ song, at, device }) })
  }
  plays(limit = 50) { return this.call<{ song: any; at: number; device: string }[]>(`/api/plays?limit=${limit}`) }
  topPlays(limit = 20) { return this.call<{ song: any; at: number; count: number }[]>(`/api/plays/top?limit=${limit}`) }
  putSession(deviceId: string, body: { name: string; kind: string; session: object; updated: number }) {
    return this.call<{ kept: boolean }>(`/api/sessions/${encodeURIComponent(deviceId)}`, { method: 'PUT', body: JSON.stringify(body) })
  }
  sessions() {
    return this.call<{ device: string; name: string; kind: string; updated: number; session: any }[]>('/api/sessions')
  }
  // ---- the library kept without downloading (saved.ts): artists followed, albums and Deezer playlists saved ----
  saved() { return this.call<{ kind: 'artist' | 'album' | 'dzlist'; id: number; data: any; updated: number; gone: boolean }[]>('/api/saved') }
  putSaved(items: object[]) {
    return this.call<{ kind: 'artist' | 'album' | 'dzlist'; id: number; data: any; updated: number; gone: boolean }[]>('/api/saved', { method: 'PUT', body: JSON.stringify({ items }) })
  }
  // ---- the listening diary, gathered from every device of the user (diarysync.ts) ----
  putDiary(body: { plays: object[]; events: object[]; songs: object[] }) {
    return this.call<{ new: number }>('/api/diary', { method: 'POST', body: JSON.stringify(body) })
  }
  /** `tz`: this device's offset (minutes: UTC - local) */
  diaryYears(tz: number) { return this.call<number[]>(`/api/diary/years?tz=${Math.round(tz)}`) }
  /** between two moments (ms since 1970) */
  diary(from: number, to: number) { return this.call<RemoteDiary>(`/api/diary?from=${from}&to=${to}`) }
  // ---- the player's settings, the same on every device of the user (prefs.ts) ----
  likes() { return this.call<RemoteLike[]>('/api/likes') }
  prefs() { return this.call<{ prefs: Record<string, any>; updated: number }>('/api/prefs') }
  putPrefs(prefs: object, updated: number) {
    return this.call<{ kept: boolean; prefs: Record<string, any>; updated: number }>('/api/prefs', { method: 'PUT', body: JSON.stringify({ prefs, updated }) })
  }

  /** Deezer asked through this service, as deezer.ts asks it (`Fetcher`): for a player that cannot reach Deezer itself
   *  (the web), only searches, songs, albums and artists. */
  deezerFetcher() {
    return (url: string) => this.fetch(`${this.baseUrl}/api/deezer/raw?path=${encodeURIComponent(url.replace(/^https:\/\/api\.deezer\.com/, ''))}`,
                                       { headers: { Authorization: this.auth() } })
  }

  /** Deezer's 30-second sample of a song. */
  async preview(trackId: number): Promise<Blob> {
    const res = await this.fetch(`${this.baseUrl}/api/songs/${trackId}/preview`, { headers: { Authorization: this.auth() } })
    if (!res.ok) throw new Error(res.status === 404 ? 'Deezer no tiene muestra de esta canción' : 'No se pudo cargar la muestra')
    return res.blob()
  }
  unplaced() { return this.call<Unplaced[]>('/api/unplaced') }
  unplacedCandidates(path: string, q?: string) {
    return this.call<TrackHit[]>(`/api/unplaced/candidates?path=${encodeURIComponent(path)}${q ? `&q=${encodeURIComponent(q)}` : ''}`)
  }
  /** Moves it into Artistas as that Deezer song; without one, it stays where it is. */
  place(path: string, trackId: number | null) {
    return this.call<{ path: string; kept: boolean; was_there?: boolean }>('/api/unplaced/place', { method: 'POST', body: JSON.stringify({ path, track_id: trackId }) })
  }
  /** Files deleted from the cloud: out of the releases (one left empty is not downloaded again). */
  forget(paths: string[]) { return this.call<{ releases: number }>('/api/forget', { method: 'POST', body: JSON.stringify({ paths }) }) }
  choose(id: number, choice: 'download' | 'skip' | 'auto' | 'cancel') {
    const asked = this.call<Release>(`/api/releases/${id}/${choice}`, { method: 'POST' })
    return choice === 'download' ? asked.then(logged('download', (r) => ({ item: `release:${id}`, text: [r?.artist_name, r?.title].filter(Boolean).join(' — ') }))) : asked
  }
  spotifyImport(detail = false) { return this.call<{ import: SpotifyImport | null }>(`/api/spotify/import${detail ? '?detail=true' : ''}`) }
  /** The ZIP of Spotify's data download (or one of its JSON files), as it is. */
  spotifyUpload(file: Blob) {
    return this.call<{ import: SpotifyImport }>('/api/spotify/import', { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/zip' } })
  }
  spotifyChoices(choices: SpotifyChoices) {
    return this.call<{ import: SpotifyImport }>('/api/spotify/import/choices', { method: 'PUT', body: JSON.stringify(choices) })
  }
  /** Which Deezer song, album or artist it is (`id`), or that it does not come (null). */
  spotifyMatch(kind: 'song' | 'album' | 'artist', uri: string, id: number | null) {
    return this.call<{ item: SpotifySong | SpotifyAlbum | SpotifyArtist; summary: SpotifySummary }>('/api/spotify/import/match',
      { method: 'PUT', body: JSON.stringify({ kind, uri, id }) })
  }
  /** Brings the reviewed import over, in the background (spotifyImport() says how it goes). */
  spotifyApply() { return this.call<{ import: SpotifyImport }>('/api/spotify/import/apply', { method: 'POST' }) }
  spotifyDiscard() { return this.call<{ removed: number }>('/api/spotify/import', { method: 'DELETE' }) }
}
