// node --experimental-strip-types test/localize.test.ts
import assert from 'node:assert/strict'
import { deviceIndex, heldSong, onDevice } from '../src/lib/localize.ts'
import type { DeviceTrack } from '../src/lib/device.ts'
import type { Song } from '../src/lib/library.ts'

const track = (id: string, title: string, artist: string, duration: number, extra: Partial<DeviceTrack> = {}): DeviceTrack => ({
  id, path: `/m/${id}.m4a`, size: 1, mtime: 0, title, artist, album_artist: artist, album: 'Disco', track: 1, disc: 1, year: 2020,
  genre: '', duration, cover: null, added: 0, ...extra
})
const index = deviceIndex([
  track('a', 'Mi Casa', 'El Reno Renardo', 201),
  track('b', 'Mi Casa (Instrumental)', 'El Reno Renardo', 201),
  track('c', 'Intro', '', 60),
  track('d', 'Canción', 'Otro', 180, { artist: 'Otro feat. Nadie' })
])
const want = (title: string, artist: string, duration: number) => ({ title, artist, duration })

// the same song: accents, case and what is in brackets aside ((Remastered), (feat. X)…), a guest, a second or two
assert.equal(onDevice(want('Mi casa', 'El Reno Renardo', 202), index)?.id, 'a')
assert.equal(onDevice(want('Mi Casa (Remastered 2020)', 'El Reno Renardo & Scila', 200), index)?.id, 'a')
// another take is another song; another artist, another length, or an artist unknown on either side: not it
assert.equal(onDevice(want('Mi Casa (Instrumental)', 'El Reno Renardo', 201), index)?.id, 'b')
assert.equal(onDevice(want('Mi Casa', 'Sons of Aguirre', 201), index), null)
assert.equal(onDevice(want('Mi Casa', 'El Reno Renardo', 230), index), null)
assert.equal(onDevice(want('Intro', 'Cualquiera', 60), index), null)
assert.equal(onDevice(want('Mi Casa', '', 201), index), null)
// a guest in the device's tag
assert.equal(onDevice(want('Canción', 'Otro', 181), index)?.id, 'd')

// a file of the catalogue one has: the song to play, by its path, keeping what the song to listen to knew
const yt: Song = { key: 'yt:7', path: '', title: 'Mi Casa', artist: 'El Reno Renardo', album: 'Disco', cover: 'c.jpg', duration: 201,
                   trackId: 7, artistId: 3, albumId: 5, stream: { artist: 'El Reno Renardo', title: 'Mi Casa', duration: 201, isrc: 'X' } }
const own = heldSong(yt, { path: '/Música/R/Mi Casa.opus', release_id: 5, title: '', artist: '', album: '', cover: null })
assert.deepEqual([own.key, own.path, own.title, own.cover, own.trackId, own.stream], ['/Música/R/Mi Casa.opus', '/Música/R/Mi Casa.opus', 'Mi Casa', 'c.jpg', 7, undefined])
console.log('localize: ok')
