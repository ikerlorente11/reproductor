/**
 * Where a song is, said the same way everywhere (each row's mark, the legend under a list, the song's info): on this
 * device, in the cloud of one's server, in both (the cloud's, with a copy kept here), on its way, or not had (it plays
 * from YouTube Music). Pure logic: the words of each app come from the store (`here`, `where`).
 */
import type { TrackHit } from './api.ts'
import type { Song } from './library.ts'

export type Place = 'here' | 'cloud' | 'both' | 'library' | 'coming' | 'stream' | 'none'

/** What the app is: `here` is this device in words («este teléfono», «este equipo»; '' the web, which keeps nothing);
 *  `cloud`: the server's cloud in words («tu nube»), '' when the music the app downloads stays on this device (an app
 *  without a server: pocket.ts on the phone, the engine on the PC); `has`: a cloud song with a copy kept here. */
export interface PlaceContext {
  here: string
  cloud: string
  has?: (path: string) => boolean
  /** the app can listen to what is not had (from YouTube Music) */
  streams: boolean
}

/** Where a song of the player is. */
export function placeOf(s: Pick<Song, 'path' | 'device' | 'stream'>, c: PlaceContext): Place {
  if (!s.path && !s.device) return s.stream && c.streams ? 'stream' : 'none'
  // a song of a music server of one's own (Navidrome, Jellyfin: Ajustes › Bibliotecas), joined to this device's music
  if (s.device?.startsWith('r:')) return 'library'
  if (s.device || s.path.startsWith('pocket:') || !c.cloud) return 'here'
  return c.has?.(s.path) ? 'both' : 'cloud'
}

/** Where a song of the catalogue is (what one has of it). */
export function placeOfHit(t: Pick<TrackHit, 'have' | 'file'>, c: PlaceContext): Place {
  if (t.have === 'coming') return 'coming'
  if (t.have === 'done' && t.file?.path) return placeOf({ path: t.file.path }, c)
  return c.streams ? 'stream' : 'none'
}

export interface PlaceWords {
  /** the icon (ui.css's rp-i-…) */
  icon: string
  /** in a few words, for a legend («En tu nube») */
  short: string
  /** in a sentence, for its title and the song's info */
  long: string
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** How a place is shown and said in this app. */
export function placeWords(p: Place, c: PlaceContext): PlaceWords {
  const here = c.here || 'este dispositivo'
  const hereIcon = /tel[eé]fono|m[oó]vil/i.test(here) ? 'rp-i-phone' : 'rp-i-computer'
  switch (p) {
    case 'here':
      return { icon: hereIcon, short: `En ${here}`, long: `En ${here}: suena sin conexión` }
    case 'cloud':
      return { icon: 'rp-i-cloud', short: `En ${c.cloud}`, long: `En ${c.cloud}: suena en todos tus dispositivos, con conexión` }
    case 'both':
      return { icon: hereIcon, short: `En ${c.cloud} y en ${here}`, long: `En ${c.cloud} y con una copia en ${here}: suena también sin conexión` }
    case 'library':
      return { icon: 'rp-i-cloud', short: 'En Navidrome/Jellyfin', long: 'En tu Navidrome o Jellyfin: suena con conexión' }
    case 'coming':
      return { icon: 'rp-i-download', short: 'Descargándose', long: `Descargándose a ${c.cloud || here}` }
    case 'stream':
      return { icon: 'rp-i-web', short: 'Sin descargar', long: 'Sin descargar: suena desde YouTube Music (necesita conexión)' }
    default:
      return { icon: 'rp-i-web', short: 'No la tienes', long: cap('no la tienes descargada (aquí no se puede escuchar sin descargar)') }
  }
}

/** The places of a list's songs, in the legend's order (what is on this device first). */
export function placesIn(places: Place[]): Place[] {
  const order: Place[] = ['here', 'both', 'cloud', 'library', 'coming', 'stream', 'none']
  const there = new Set(places)
  return order.filter((p) => there.has(p))
}

/** Where a list's songs are, in a line for its header: «Todo en tu nube», «8 en tu nube (2 también en este teléfono) ·
 *  4 sin descargar»… ('' with no songs). */
export function placeSummary(places: Place[], c: PlaceContext): string {
  if (!places.length) return ''
  const n = (p: Place) => places.filter((x) => x === p).length
  const here = c.here || 'este dispositivo'
  const only = placesIn(places)
  if (only.length === 1) {
    const p = only[0]
    if (p === 'both') return `Todo en ${c.cloud} y en ${here}`
    if (p === 'stream') return 'Nada descargado: suena desde YouTube Music'
    if (p === 'none') return 'No tienes nada descargado'
    if (p === 'coming') return 'Todo descargándose'
    return `Todo ${placeWords(p, c).short.replace(/^En /, 'en ')}`
  }
  const inCloud = n('cloud') + n('both')
  const parts = [
    n('here') && `${n('here')} en ${here}`,
    inCloud && `${inCloud} en ${c.cloud}${n('both') ? ` (${n('both') === inCloud ? 'todas' : n('both')} también en ${here})` : ''}`,
    n('library') && `${n('library')} en Navidrome/Jellyfin`,
    n('coming') && `${n('coming')} descargándose`,
    n('stream') && `${n('stream')} sin descargar`,
    n('none') && `${n('none')} que no tienes`
  ]
  return parts.filter(Boolean).join(' · ')
}
