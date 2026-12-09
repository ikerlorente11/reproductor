// node --experimental-strip-types test/diarysync.test.ts
// The listening diary shared among the user's devices: what this one records goes to the server (from the outbox), and
// a year is told with every device's, each play once; a song only another device has plays here from YouTube Music.
import assert from 'node:assert/strict'
import { diaryMemory, diaryOutbox, diarySent, diaryYear, logEvent, logListen, songOfDiary } from '../src/lib/diary.ts'
import { keyDown, keyUp, mergeYear, remoteYears, sendDiary, sharedYear, startDiary, stopDiary, toServer } from '../src/lib/diarysync.ts'
import type { Api, RemoteDiary } from '../src/lib/api.ts'
import type { Song } from '../src/lib/library.ts'

const at = (m: number, d: number) => new Date(2026, m - 1, d, 12).getTime()
const cloud = (n: number): Song => ({ key: `/Música/${n}.mp3`, path: `/Música/${n}.mp3`, title: `Canción ${n}`, artist: 'Nach', album: 'Disco', cover: null, duration: 200 })
const mineSong: Song = { key: 'dev:42', path: '', device: '42', title: 'Del móvil', artist: 'Rosalía', album: 'Motomami', cover: null, duration: 180 }

// ---- the keys: a song only this device has goes with the device; back here, as it was ----
assert.equal(keyUp('dev:42', 'tel'), 'dev:42@@tel')
assert.equal(keyUp('pocket:9', 'tel'), 'pocket:9@@tel')
assert.equal(keyUp('/Música/1.mp3', 'tel'), '/Música/1.mp3')
assert.equal(keyUp('dev:42@@tel', 'tel'), 'dev:42@@tel')
assert.equal(keyDown('dev:42@@tel', 'tel'), 'dev:42')
assert.equal(keyDown('dev:42@@tablet', 'tel'), 'dev:42@@tablet')

// ---- what is recorded waits in the outbox ----
await logListen(cloud(1), { at: at(3, 1), ms: 150000, from: 0, pos: 150, end: 'skip' })
await logListen(mineSong, { at: at(3, 2), ms: 180000, from: 0, pos: 180, end: 'end' })
await logListen(cloud(1), { at: at(3, 3), ms: 200000, from: 0, pos: 200, end: 'end' })
await logEvent('like', { song: mineSong, at: at(3, 4) })
let batch = await diaryOutbox()
assert.equal(batch.plays.length, 3)
assert.equal(batch.events.length, 1)
// each song once, as it is now (first and last of every play)
assert.deepEqual(batch.songs.map((s) => s.key), ['/Música/1.mp3', 'dev:42'])
assert.equal(batch.songs[0].last, at(3, 3))
const sent = toServer(batch, 'tel')
assert.deepEqual(sent.plays.map((p) => p.key), ['/Música/1.mp3', 'dev:42@@tel', '/Música/1.mp3'])
assert.equal(sent.plays[1].id, `${at(3, 2)}|dev:42@@tel`)
assert.deepEqual(sent.events.map((e) => [e.uid, e.key]), [['tel:1', 'dev:42@@tel']])
assert.ok(!('id' in sent.events[0]))
// a cover only this device serves does not travel
const covered = (cover: string) => toServer({ plays: [], events: [], songs: [{ ...batch.songs[0], cover }] }, 'tel').songs[0].cover
assert.equal(covered('http://127.0.0.1:48144/c/123?t=secreto'), null)
assert.equal(covered('http://localhost:5173/c/1'), null)
assert.equal(covered('media://localhost/cover/1'), null)
assert.equal(covered('https://e-cdns-images.dzcdn.net/images/cover/x/250x250.jpg'), 'https://e-cdns-images.dzcdn.net/images/cover/x/250x250.jpg')
assert.equal(covered('https://drive.pistation.dev/cover.jpg'), 'https://drive.pistation.dev/cover.jpg')
// a song never heard has no first time (JSON has no infinity)
assert.equal(toServer({ plays: [], events: [], songs: [{ ...batch.songs[0], first: Infinity }] }, 'tel').songs[0].first, null)
await diarySent(batch.keys.slice(0, 2))
assert.equal((await diaryOutbox()).keys.length, batch.keys.length - 2)

// ---- sending: to the server a batch at a time; what fails waits; after each write, a moment later ----
const got: any[] = []
let failing = 0
/** the most entries the server takes at once (more: 413, as a proxy that limits the size) */
let most = Infinity
const server = {
  async putDiary(body: any) {
    if (body.plays.length + body.events.length + body.songs.length > most) failing = 413
    if (failing) { const e: any = new Error('x'); const s = failing; if (s === 413) failing = 0; e.status = s; throw e }
    got.push(body); return { new: 1 }
  },
  async diaryYears() { return [2026, 2024] },
  async diary(): Promise<RemoteDiary> { return remote }
} as unknown as Api
let remote: RemoteDiary = { plays: [], events: [], songs: [] }
failing = 502
await startDiary(server, 'tel')
assert.equal(got.length, 0)
assert.ok(diaryMemory.outbox.length > 0)
failing = 0
await sendDiary()
assert.equal(got.length, 1)
assert.equal(diaryMemory.outbox.length, 0)
// what the server will never take does not stop the rest
await logEvent('search', { text: 'metal', at: at(3, 5) })
failing = 400
await sendDiary()
assert.equal(diaryMemory.outbox.length, 0)
failing = 0
// too big at once: in smaller batches, nothing let go
for (let i = 0; i < 6; i++) await logEvent('search', { text: `busca ${i}`, at: new Date(2025, 2, 6).getTime() + i })
most = 2
got.length = 0
await sendDiary()
assert.equal(diaryMemory.outbox.length, 0)
assert.deepEqual(got.flatMap((b) => b.events.map((e: any) => e.text)), ['busca 0', 'busca 1', 'busca 2', 'busca 3', 'busca 4', 'busca 5'])
most = Infinity
assert.deepEqual(await remoteYears(), [2026, 2024])

// ---- a year with every device's: what came back of this one, once; the others', joined ----
const local = await diaryYear(2026)
remote = {
  plays: [
    { ...sent.plays[1] },                                              // this phone's, back
    { id: `${at(4, 1)}|/Música/2.mp3`, at: at(4, 1), key: '/Música/2.mp3', ms: 200000, dur: 200, from: 0, pos: 200, end: 'end', src: 'cloud', dev: 'desktop' },
    { id: `${at(4, 2)}|dev:42@@tablet`, at: at(4, 2), key: 'dev:42@@tablet', ms: 100000, dur: 210, from: 0, pos: 100, end: 'skip', src: 'device', dev: 'tablet' }
  ],
  events: [
    { uid: 'tel:1', at: at(3, 4), kind: 'like', key: 'dev:42@@tel', dev: 'phone' },  // this phone's, back
    { uid: 'pc:7', at: at(4, 1), kind: 'search', text: 'rock', dev: 'desktop' }
  ],
  songs: [
    { key: '/Música/1.mp3', title: 'Canción 1', artist: 'Nach', album: 'Disco', cover: null, duration: 200, src: 'cloud', first: at(1, 5), last: at(4, 9), genre: 'Rap' },
    { key: '/Música/2.mp3', title: 'Canción 2', artist: 'Nach', album: 'Disco', cover: null, duration: 200, src: 'cloud', first: null, last: 0 },
    { key: 'dev:42@@tablet', title: 'De la tablet', artist: 'Bad Bunny', album: 'X', cover: null, duration: 210, src: 'device', device: '42', first: at(4, 2), last: at(4, 2) }
  ]
}
const year = mergeYear(local, remote, 'tel')
assert.deepEqual(year.plays.map((p) => [p.key, p.dev]), [
  ['/Música/1.mp3', 'web'], ['dev:42', 'web'], ['/Música/1.mp3', 'web'], ['/Música/2.mp3', 'desktop'], ['dev:42@@tablet', 'tablet']])
assert.deepEqual(year.events.map((e) => e.kind), ['like', 'search', 'search'])
// heard first on another device before; its genre, from there
assert.equal(year.songs.get('/Música/1.mp3')!.first, at(1, 5))
assert.equal(year.songs.get('/Música/1.mp3')!.last, at(4, 9))
assert.equal(year.songs.get('/Música/1.mp3')!.genre, 'Rap')
assert.equal(year.songs.get('/Música/2.mp3')!.first, Infinity)
// two songs numbered 42: this phone's, and the tablet's (which plays here from YouTube Music)
assert.equal(year.songs.get('dev:42')!.title, 'Del móvil')
const tablet = songOfDiary(year.songs.get('dev:42@@tablet')!)!
assert.equal(tablet.device, undefined)
assert.equal(tablet.path, '')
assert.deepEqual(tablet.stream, { artist: 'Bad Bunny', title: 'De la tablet', duration: 210, isrc: null })
// with a server, the year is told so; without one, as it was
assert.equal((await sharedYear(local)).plays.length, 5)
stopDiary()
assert.equal((await sharedYear(local)).plays.length, 3)
console.log('diarysync: ok')

// «Me gusta», the same on every device: of each song the last change wins
{
  const { mergeLikes } = await import('../src/lib/diarysync.ts')
  const yt = (n: number): Song => ({ key: `yt:${n}`, path: '', title: `T${n}`, artist: 'A', album: 'D', cover: null, duration: 200,
                                     stream: { artist: 'A', title: `T${n}`, duration: 200, isrc: null } })
  const told = (s: Song) => ({ ...s, src: 'stream', first: null, last: 0 })
  const local = [{ song: yt(1), at: 50 }, { song: yt(2), at: 40 }, { song: yt(3), at: 30 }, { song: mineSong, at: 20 }]
  const remote = [
    { key: 'yt:1', liked: true, at: 50, song: told(yt(1)) },          // the same
    { key: 'yt:2', liked: false, at: 45, song: null },                 // taken out on the computer after: out
    { key: 'yt:3', liked: false, at: 10, song: null },                 // taken out there before it was liked here: stays
    { key: 'yt:4', liked: true, at: 60, song: told(yt(4)) },          // liked on the computer: comes
    { key: 'yt:5', liked: true, at: 35, song: told(yt(5)) },          // liked there, taken out here after: does not come
    { key: 'dev:9@@pc', liked: true, at: 5, song: { ...told(yt(9)), key: 'dev:9@@pc', device: '9', path: '/x', stream: undefined } }
  ]
  const { likes, unsent } = mergeLikes(local, remote, 'tel', new Map([['yt:5', 36]]), 25)
  assert.deepEqual(likes.map((l) => l.song.key), ['yt:4', 'yt:1', 'yt:3', 'dev:42', 'dev:9@@pc'])
  // another device's song plays here from YouTube Music, not from that device
  const other = likes.find((l) => l.song.key === 'dev:9@@pc')!.song
  assert.equal(other.device, undefined)
  assert.deepEqual(other.stream, { artist: 'A', title: 'T9', duration: 200, isrc: null })
  // what the server does not know (this device's own song, `dev:42@@tel` there), told; what was liked just now waits for the diary
  assert.deepEqual(unsent.map((l) => l.song.key), ['dev:42'])
  assert.deepEqual(mergeLikes(local, [], 'tel', new Map(), 25).unsent.map((l) => l.song.key), ['dev:42'])
  // the server's keys of this device's songs are this device's own
  assert.deepEqual(mergeLikes([], [{ key: 'dev:42@@tel', liked: true, at: 5, song: { ...told(mineSong), key: 'dev:42@@tel' } }], 'tel').likes.map((l) => l.song.key), ['dev:42'])
  console.log('likes ok')
}
