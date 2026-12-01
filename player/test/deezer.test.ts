// node --experimental-strip-types test/deezer.test.ts
import assert from 'node:assert/strict'
import { albumInfo, artistInfo, bestMatch, plainName, trackInfo } from '../src/lib/deezer.ts'
import { songsOnce } from '../src/lib/discography.ts'

// «Todos somos Gaza»: Deezer gives Rozalén as its artist; its contributors are everyone, main ones first
const info = trackInfo({
  id: 3617300102, title: 'Todos somos Gaza', duration: 301, bpm: 0, release_date: '2025-10-30', explicit_lyrics: false,
  artist: { id: 1, name: 'Rozalén' },
  contributors: [{ id: 1, name: 'Rozalén', role: 'Main' }, { id: 5, name: 'El Chojin', role: 'Featured' }, { id: 2, name: 'Porta', role: 'Main' },
                 { id: 2, name: 'Porta', role: 'Main' }],
  album: { id: 9, title: 'Todos somos Gaza', cover_medium: 'c.jpg' }
}, { record_type: 'single', release_date: '2025-10-30', nb_tracks: 1, label: 'Sello', genres: { data: [{ name: 'Rap' }] }, artist: { name: 'Rozalén' } })
assert.deepEqual(info.artists.map((a) => [a.name, a.role]), [['Rozalén', 'main'], ['Porta', 'main'], ['El Chojin', 'featured']])
assert.equal(info.bpm, null)
assert.equal(info.album?.label, 'Sello')
assert.deepEqual(info.album?.genres, ['Rap'])
// without contributors: its own artist
assert.deepEqual(trackInfo({ id: 1, title: 'X', artist: { id: 3, name: 'Nach' } }).artists.map((a) => a.name), ['Nach'])

assert.equal(plainName('Have a Drink on Me (Remastered)'), 'have a drink on me')
assert.equal(plainName('Rozalén'), 'rozalen')

// a song of the phone, found among the hits: same title, its artist or its length
const hits = [
  { id: 1, title: 'Have a Drink on Me (Live)', duration: 300, artist: { name: 'AC/DC' } },
  { id: 2, title: 'Have a Drink on Me', duration: 239, artist: { name: 'AC/DC' } },
  { id: 3, title: 'Have a Drink on Me', duration: 180, artist: { name: 'Otro grupo' } }
]
assert.equal(bestMatch(hits, { title: 'Have a Drink on Me', artist: 'AC/DC', duration: 238 })?.id, 2)
// the first of several artists in the tags is enough
assert.equal(bestMatch([{ id: 7, title: 'Todos somos Gaza', duration: 301, artist: { name: 'Rozalén' } }],
                       { title: 'Todos somos Gaza', artist: 'Rozalén, Porta', duration: 300 })?.id, 7)
// another song of the same name by someone else, of another length: not it
assert.equal(bestMatch([hits[2]], { title: 'Have a Drink on Me', artist: 'AC/DC', duration: 238 }), null)

// a release's ⓘ: everyone on it, main ones first, its label and length
const album = albumInfo({ id: 5, title: 'Disco', record_type: 'album', release_date: '2020-05-01', label: 'Sello', duration: 2400, nb_tracks: 10,
                         genres: { data: [{ name: 'Rock' }] }, artist: { id: 7, name: 'Grupo' },
                         contributors: [{ id: 8, name: 'Invitada', role: 'Featured' }, { id: 7, name: 'Grupo', role: 'Main' }] })
assert.deepEqual(album.artists.map((a) => [a.id, a.role]), [[7, 'main'], [8, 'featured']])
assert.equal(album.label, 'Sello')
assert.equal(album.duration, 2400)
// an artist's ⓘ: their releases by kind, the first and the last, their newest release's genres
const artist = artistInfo({ id: 7, name: 'Grupo', nb_fan: 409 },
                          [{ record_type: 'single', release_date: '2026-06-14' }, { record_type: 'single', release_date: '2026-11-27' }, { record_type: 'album', release_date: '2026-07-01' }],
                          [{ id: 9, name: 'Otro', nb_fan: 3 }], { genres: { data: [{ name: 'Metal' }] } })
assert.deepEqual(artist.releases, { single: 2, album: 1 })
assert.equal(artist.first, '2026-06-14')
assert.equal(artist.last, '2026-11-27')
assert.deepEqual(artist.genres, ['Metal'])
assert.deepEqual(artist.related.map((a) => a.name), ['Otro'])

// an artist's songs once: a single that is also on an album is the album's; no lives; only lives: those
const disc = (id: number, title: string, kind: string, date: string, tracks: [number, string, string][]) =>
  ({ id, title, kind, date, cover: null, tracks: tracks.map(([i, t, isrc]) => ({ id: i, title: t, isrc, duration: 200 })) })
const single = disc(2, 'Una', 'single', '2020-01-01', [[20, 'Una', 'ES1']])
const full = disc(1, 'Disco', 'album', '2020-05-01', [[10, 'Una', 'ES1'], [11, 'Otra', 'ES2']])
const fresh = disc(3, 'Nueva', 'single', '2021-01-01', [[30, 'Nueva', 'ES3']])
const live = disc(4, 'Disco (En Directo)', 'album', '2022-01-01', [[40, 'Una', 'ES4']])
assert.deepEqual([...songsOnce([single, full, fresh, live])].sort(), ['1:10', '1:11', '3:30'])
assert.deepEqual([...songsOnce([live])], ['4:40'])

console.log('deezer: ok')
