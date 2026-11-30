// node --experimental-strip-types test/place.test.ts
import assert from 'node:assert/strict'
import { placeOf, placeOfHit, placesIn, placeWords, type PlaceContext } from '../src/lib/place.ts'

const phone: PlaceContext = { here: 'este teléfono', cloud: 'tu nube', has: (p) => p === '/M/kept.opus', streams: true }
const pocket: PlaceContext = { here: 'este teléfono', cloud: '', streams: true }
const web: PlaceContext = { here: '', cloud: 'tu nube', streams: true }
const song = (path: string, extra = {}) => ({ path, ...extra })

// with a server: the cloud's, the cloud's with a copy here, this phone's music, a music server's, not had
assert.equal(placeOf(song('/M/a.opus'), phone), 'cloud')
assert.equal(placeOf(song('/M/kept.opus'), phone), 'both')
assert.equal(placeOf(song('/storage/x.mp3', { device: 'abc' }), phone), 'here')
assert.equal(placeOf(song('Navidrome/x.mp3', { device: 'r:nd:1' }), phone), 'library')
assert.equal(placeOf(song('', { stream: { artist: 'a', title: 't', duration: 1 } }), phone), 'stream')
// without a server, what the app downloads stays on the phone
assert.equal(placeOf(song('pocket:12'), pocket), 'here')
assert.equal(placeOf(song('/M/a.opus'), pocket), 'here')
// an app that cannot listen to what it does not have
assert.equal(placeOf(song('', { stream: { artist: 'a', title: 't', duration: 1 } }), { ...web, streams: false }), 'none')
// the catalogue's songs
assert.equal(placeOfHit({ have: 'coming', file: null }, phone), 'coming')
assert.equal(placeOfHit({ have: null, file: null }, phone), 'stream')
assert.equal(placeOfHit({ have: 'done', file: { path: '/M/kept.opus', release_id: 1, title: '', artist: '', album: '', cover: null } }, phone), 'both')
// the words: the phone's icon on a phone, the computer's on a PC; where a download goes
assert.equal(placeWords('here', phone).icon, 'rp-i-phone')
assert.equal(placeWords('here', { ...pocket, here: 'este equipo' }).icon, 'rp-i-computer')
assert.match(placeWords('coming', phone).long, /tu nube/)
assert.match(placeWords('coming', pocket).long, /este teléfono/)
assert.deepEqual(placesIn(['stream', 'cloud', 'here', 'cloud']), ['here', 'cloud', 'stream'])
console.log('place: ok')
import { placeSummary } from '../src/lib/place.ts'
assert.equal(placeSummary(['cloud', 'cloud'], phone), 'Todo en tu nube')
assert.equal(placeSummary(['both'], phone), 'Todo en tu nube y en este teléfono')
assert.equal(placeSummary(['here', 'here'], pocket), 'Todo en este teléfono')
assert.equal(placeSummary(['stream'], phone), 'Nada descargado: suena desde YouTube Music')
assert.equal(placeSummary(['cloud', 'both', 'stream', 'stream'], phone), '2 en tu nube (1 también en este teléfono) · 2 sin descargar')
assert.equal(placeSummary([], phone), '')
console.log('place summary: ok')
