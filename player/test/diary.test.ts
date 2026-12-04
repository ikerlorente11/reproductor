// node --experimental-strip-types test/diary.test.ts
// The listening diary: each play as it sounded (how long, how it ended, how it was playing), measured by the page or
// told by an output that keeps it itself (Android's, while the page sleeps); and the songs, merged.
import assert from 'node:assert/strict'
import { next, play, setOutput, setResolver, toggleShuffle, type AudioOutput, type OutputEvents } from '../src/lib/player.ts'
import { diaryMemory, diaryYear, listenOf, mergeSong, diarySong, sourceOf } from '../src/lib/diary.ts'
import { addToList, createList, mine, recordPlay } from '../src/lib/mine.ts'
import type { Song } from '../src/lib/library.ts'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const song = (n: number, extra: Partial<Song> = {}): Song =>
  ({ key: `/Música/${n}.mp3`, path: `/Música/${n}.mp3`, title: `Canción ${n}`, artist: 'Nach', album: 'Disco', cover: null, duration: 200, ...extra })

// ---- what a play and a song are ----
assert.equal(sourceOf(song(1)), 'cloud')
assert.equal(sourceOf(song(1, { device: 'abc' })), 'device')
assert.equal(sourceOf(song(1, { device: 'r:lib:9' })), 'remote')
assert.equal(sourceOf(song(1, { path: 'pocket:3' })), 'pocket')
assert.equal(sourceOf(song(1, { stream: { artist: 'A', title: 'T', duration: 1 } })), 'yt')
// a play of a second or less never sounded
assert.equal(listenOf(song(1), { at: 1, ms: 900, from: 0, pos: 1, end: 'skip' }), null)
const l = listenOf(song(1), { at: 5, ms: 61234.6, from: 0, pos: 61.23, end: 'skip', shuffle: false, rate: 1 })!
assert.deepEqual(l, { at: 5, ms: 61235, from: 0, pos: 61.2, end: 'skip', id: '5|/Música/1.mp3', key: '/Música/1.mp3', dur: 200, src: 'cloud', dev: 'web' })
// a song keeps the first and last time it was heard, and what it says now (what it does not say, as it was)
const merged = mergeSong(diarySong(song(1, { genre: 'Rap', year: 2008 }), 100), diarySong(song(1, { title: 'Nuevo' }), 50))
assert.equal(merged.first, 50)
assert.equal(merged.last, 100)
assert.equal(merged.title, 'Nuevo')
assert.equal(merged.genre, 'Rap')

// ---- the page measures what it plays (the browser's output) ----
let events: OutputEvents | null = null
const output: AudioOutput & { journals: boolean } = {
  journals: false,
  async load() {}, preload() {}, async play() {}, pause() {}, seek() {}, setVolume() {}, clear() {},
  paused: false, currentTime: 0, loaded: true, listen(e) { events = e }
}
setOutput(() => output)
setResolver(async (s) => ({ url: `file://${s.path}` }))

/** The song sounds from `from` to `to`, a second at a time. */
function sound(from: number, to: number) { for (let t = from; t <= to; t++) events!.time(t) }

play([song(1), song(2), song(3)], song(1), false)
await wait(20)
sound(0, 40)
// a jump while seeking does not count as heard
events!.time(150)
sound(151, 155)
next()
await wait(20)
const one = diaryMemory.plays.find((p) => p.key === '/Música/1.mp3')!
assert.ok(one, 'the first song is in the diary')
assert.equal(one.end, 'skip')
assert.ok(Math.abs(one.ms! - 45000) < 50, `heard ${one.ms} ms`)
assert.equal(one.pos, 155)
// heard 30 s: it counts in the history too
assert.equal(mine.history[0].song.key, '/Música/1.mp3')

// the second one, heard to its end: it ended
sound(0, 199)
events!.ended()
await wait(20)
const two = diaryMemory.plays.find((p) => p.key === '/Música/2.mp3')!
assert.equal(two.end, 'end')
// skipped in its last seconds: heard to its end too
toggleShuffle()
await wait(20)
sound(0, 195)
next()
await wait(20)
const three = diaryMemory.plays.find((p) => p.key === '/Música/3.mp3')
assert.equal(three?.end, 'end')
assert.equal(three?.shuffle, true)
// the songs are kept, with when they were first heard
assert.ok(diaryMemory.songs.get('/Música/2.mp3')!.first > 0)

// ---- an output that keeps what it plays (Android's): the page does not count it, the output tells it ----
output.journals = true
const before = diaryMemory.plays.length
play([song(7), song(8)], song(7), false)
await wait(20)
sound(0, 60)
await wait(20)
assert.equal(diaryMemory.plays.length, before, 'the page counts nothing itself')
const at = Date.now() - 3600_000
events!.listened!([
  { type: 'play', key: '/Música/7.mp3', at, ms: 200_000, from: 0, pos: 200, end: 'end' },
  // one the page no longer has: kept with what the output was given of it, but not in the history
  { type: 'play', key: '/Música/gone.mp3', at: at + 200_000, ms: 90_000, from: 0, pos: 90, end: 'skip', title: 'Se fue', artist: 'X', duration: 180 },
  { type: 'slept', key: '/Música/8.mp3', at: at + 300_000, ms: 0, from: 0, pos: 0, end: 'stop' }
])
await wait(20)
const seven = diaryMemory.plays.find((p) => p.key === '/Música/7.mp3')!
assert.equal(seven.at, at)
assert.equal(seven.ms, 200_000)
assert.equal(diaryMemory.songs.get('/Música/gone.mp3')?.title, 'Se fue')
assert.ok(diaryMemory.events.some((e) => e.kind === 'slept' && e.key === '/Música/8.mp3' && e.at === at + 300_000))
// told an hour late, it goes into the history in its place (after what was heard since)
const i7 = mine.history.findIndex((h) => h.song.key === '/Música/7.mp3')
assert.ok(i7 > 0 && mine.history[i7 - 1].at > at, 'in its place by time')
assert.ok(!mine.history.some((h) => h.song.key === '/Música/gone.mp3'))

// recordPlay keeps the history in order
recordPlay(song(9), null, 1)
assert.equal(mine.history[mine.history.length - 1].song.key, '/Música/9.mp3')

// ---- what else was done: a list made and filled, an artist kept and taken out (once each, not when nothing changes) ----
const list = createList('Para correr')
addToList(list.id, [song(1), song(2)])
addToList(list.id, [song(1)])
const { setSaved } = await import('../src/lib/saved.ts')
setSaved('artist', 27, true, { name: 'Nach' })
setSaved('artist', 27, true, { name: 'Nach' })
setSaved('artist', 27, false, { name: 'Nach' })
await wait(20)
const kinds = (k: string) => diaryMemory.events.filter((e) => e.kind === k).map(({ id: _, ...e }) => e)
assert.equal(kinds('list').at(-1)?.text, 'Para correr')
assert.equal(kinds('list-add').length, 1)
assert.deepEqual({ ...kinds('list-add')[0], at: 0 }, { at: 0, kind: 'list-add', item: `list:${list.id}`, text: 'Para correr', n: 2, dev: 'web' })
assert.deepEqual(kinds('save').map((e) => [e.item, e.text]), [['artist:27', 'Nach']])
assert.equal(kinds('unsave').length, 1)

// ---- a year of the diary ----
const year = await diaryYear(new Date().getFullYear())
assert.ok(year.plays.length >= 4)
assert.ok(year.plays.every((p, i) => !i || year.plays[i - 1].at <= p.at), 'in order')
console.log('diary: ok')
process.exit(0)
