/**
 * A song to listen to (from YouTube Music, `Song.stream`) that one has after all: where one's own copy of it is, so it
 * plays from there (sooner, and without the network when it is on this device). The player asks (player.ts's
 * `setLocalizer`) before a song to listen to plays, and for the whole queue meanwhile.
 *
 * Looked for, in order: this device's music (its index has no ISRC: by title, take, artist and length), then what the
 * catalogue knows one has (`/api/have`: the server's cloud and what it downloaded, or what the app downloaded without a
 * server, pocket.ts). Pure but for the API's call.
 */
import type { Api, HeldFile } from './api.ts'
import type { DeviceLibrary, DeviceTrack } from './device.ts'
import { norm, sameArtist, versionOf } from './discography.ts'
import type { Song } from './library.ts'

/** how far apart (seconds) two lengths of the same recording can be */
const SLACK = 3

const titleKey = (title: string) => `${norm(title)}#${versionOf(title)}`

/** This device's songs by their title (and take), to find one quickly among many. */
export function deviceIndex(tracks: readonly DeviceTrack[]): Map<string, DeviceTrack[]> {
  const out = new Map<string, DeviceTrack[]>()
  for (const t of tracks) {
    if (!t.title) continue
    const k = titleKey(t.title)
    const list = out.get(k)
    if (list) list.push(t)
    else out.set(k, [t])
  }
  return out
}

/** The device's track that is this song: the same title and take, by the same artist (both known: a title alone, say
 *  «Intro», is many songs), as long give or take a few seconds (when both lengths are known). */
export function onDevice(song: Pick<Song, 'title' | 'artist' | 'duration'>, index: Map<string, DeviceTrack[]>): DeviceTrack | null {
  if (!song.title || !song.artist) return null
  for (const t of index.get(titleKey(song.title)) || []) {
    const artist = t.artist || t.album_artist
    if (!artist || !(sameArtist(artist, song.artist) || sameArtist(t.album_artist || '', song.artist))) continue
    if (song.duration && t.duration && Math.abs(song.duration - t.duration) > SLACK) continue
    return t
  }
  return null
}

/** A file of the catalogue one has (`/api/have`) as the song to play, keeping what the song to listen to knew. */
export function heldSong(song: Song, f: HeldFile): Song {
  return {
    key: f.path, path: f.path, title: f.title || song.title, artist: f.artist || song.artist, album: f.album || song.album,
    cover: f.cover || song.cover, duration: song.duration, releaseId: f.release_id || undefined, trackId: song.trackId ?? null,
    albumId: song.albumId ?? null, artistId: song.artistId ?? null
  }
}

/** The app's localizer: this device's music first, then the catalogue (a server, or the app's own without one). */
export function localizer(api: Api | null, device: DeviceLibrary | null): (songs: Song[]) => Promise<(Song | null)[]> {
  let index: { tracks: readonly DeviceTrack[]; map: Map<string, DeviceTrack[]> } | null = null
  const deviceIndexNow = () => {
    const tracks = device?.state.tracks || []
    if (!index || index.tracks !== tracks) index = { tracks, map: deviceIndex(tracks) }
    return index.map
  }
  return async (songs) => {
    const map = device ? deviceIndexNow() : null
    const out: (Song | null)[] = songs.map((s) => {
      const t = map && onDevice(s, map)
      // it stands for the song to listen to (on other devices, in the history, it is that one)
      return t ? { ...device!.song(t), listen: s.listen || s } : null
    })
    const rest = songs.map((s, i) => ({ s, i })).filter(({ i }) => !out[i])
    if (api && rest.length) {
      const files = await api.have(rest.map(({ s }) => ({
        id: s.trackId || 0, title: s.stream?.title || s.title, artist: s.stream?.artist || s.artist, album: s.album,
        duration: s.stream?.duration || s.duration || 0, isrc: s.stream?.isrc || null
      }))).catch(() => [] as (HeldFile | null)[])
      rest.forEach(({ s, i }, j) => { const f = files[j]; if (f?.path) out[i] = heldSong(s, f) })
    }
    return out
  }
}
