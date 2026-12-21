// node --experimental-strip-types test/offline.test.ts
// «Guardar en este equipo» of what is not in the cloud yet: once it reaches the cloud it is copied here by itself; an
// album or a song stops being waited for when its download ends, an artist stays (what comes later is copied too).
import assert from 'node:assert/strict'
import { Offline, type OfflineBackend } from '../src/lib/offline.ts'

const copied: string[] = []
const backend: OfflineBackend = {
  have: async (paths) => paths.filter((p) => copied.includes(p)),
  get: async (paths) => { copied.push(...paths) },
  remove: async () => {},
  onProgress: () => () => {}
}
const offline = new Offline(backend)

// what the cloud has of each, as the server answers (it changes as the downloads go)
let album: any = { mine: { status: 'downloading' }, songs: [
  { have: 'done', file: { path: 'A/Disco/1.opus' } }, { have: 'coming', file: null }] }
let song: any = { status: 'wanted', files: [] }
let artist: any = { releases: [{ status: 'done', files: [{ path: 'A/Otro/1.opus' }, { path: null }] }, { status: 'wanted', files: [] }] }
const api: any = {
  album: async () => album,
  release: async (id: number) => { assert.equal(id, -7); return song },   // a song alone is the release -its track
  artist: async () => artist
}

offline.want({ k: 'album', id: 1 })
offline.want({ k: 'song', id: 7 })
offline.want({ k: 'artist', id: 3 })
offline.want({ k: 'album', id: 1 })                    // asked twice, kept once
assert.equal(offline.state.wanted.length, 3)
assert.ok(offline.isWanted({ k: 'song', id: 7 }) && !offline.isWanted({ k: 'song', id: 1 }))

// halfway: what is in the cloud already is copied; everything is still waited for
await offline.syncWanted(api)
assert.deepEqual(copied.sort(), ['A/Disco/1.opus', 'A/Otro/1.opus'])
assert.equal(offline.state.wanted.length, 3)

// all of it arrived: copied (each once), and the album and the song are no longer waited for; the artist is
album = { mine: { status: 'done' }, songs: [{ have: 'done', file: { path: 'A/Disco/1.opus' } }, { have: 'done', file: { path: 'A/Disco/2.opus' } }] }
song = { status: 'done', files: [{ path: 'A/Suelta.opus' }] }
artist = { releases: [{ status: 'done', files: [{ path: 'A/Otro/1.opus' }] }] }
await offline.syncWanted(api)
assert.deepEqual(copied.sort(), ['A/Disco/1.opus', 'A/Disco/2.opus', 'A/Otro/1.opus', 'A/Suelta.opus'])
assert.deepEqual(offline.state.wanted, [{ k: 'artist', id: 3 }])

// a download that failed is not waited for either; something gone (404) is dropped
offline.want({ k: 'album', id: 2 })
album = { mine: { status: 'failed' }, songs: [{ have: null, file: null }] }
api.artist = async () => { throw Object.assign(new Error('no'), { status: 404 }) }
await offline.syncWanted(api)
assert.deepEqual(offline.state.wanted, [])

// taken away by hand
offline.want({ k: 'song', id: 9 })
offline.unwant({ k: 'song', id: 9 })
assert.deepEqual(offline.state.wanted, [])
console.log('offline ok')
