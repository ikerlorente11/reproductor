// node --experimental-strip-types test/player-local.test.ts
// A song to listen to (from YouTube Music) that one has: it plays from one's own copy, and the queue's others become theirs.
import assert from 'node:assert/strict'
import { play, player, setLocalizer, setOutput, setResolver, type AudioOutput, type OutputEvents } from '../src/lib/player.ts'
import type { Song } from '../src/lib/library.ts'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const loaded: string[] = []
const output: AudioOutput = {
  async load(items, index) { loaded.push(items[index].url) },
  preload() {}, async play() {}, pause() {}, seek() {}, setVolume() {}, clear() {},
  paused: false, currentTime: 0, loaded: true, listen(_: OutputEvents) {}
}
setOutput(() => output)
setResolver(async (song) => ({ url: song.stream ? `yt://${song.stream.title}` : `file://${song.path}` }))

const yt = (n: number): Song => ({ key: `yt:${n}`, path: '', title: `T${n}`, artist: 'A', album: '', cover: null, duration: 100, trackId: n,
                                   stream: { artist: 'A', title: `T${n}`, duration: 100, isrc: null } })
const asked: string[][] = []
// one has T1 and T3 (T2 only on YouTube Music)
setLocalizer(async (songs) => {
  asked.push(songs.map((s) => s.key))
  return songs.map((s) => (s.trackId === 1 || s.trackId === 3 ? { ...s, key: `/m/${s.title}`, path: `/m/${s.title}`, stream: undefined } : null))
})

play([yt(1), yt(2), yt(3)])
await wait(50)
// the first plays from one's own copy, in its place in the queue
assert.deepEqual(loaded, ['file:///m/T1'])
assert.equal(player.queue[0].key, '/m/T1')
await wait(600)
// the rest of the queue, asked once together: T3 is one's own, T2 stays to listen to
assert.deepEqual(player.queue.map((s) => s.key), ['/m/T1', 'yt:2', '/m/T3'])
assert.ok(asked.flat().filter((k) => k === 'yt:1').length === 1, `T1 asked once: ${JSON.stringify(asked)}`)

// a localizer that answers late: the song playing goes on from YouTube Music, and the queue is not set again and again
const late: Song[] = []
setLocalizer((songs) => new Promise((r) => setTimeout(() => r(songs.map((s) => (s.trackId === 8 ? (late.push(s), { ...s, key: '/m/T8', path: '/m/T8', stream: undefined }) : null))), 1600)))
play([yt(8), yt(9)])
await wait(1700)
assert.equal(loaded[loaded.length - 1], 'yt://T8')
let sets = 0
const stopWatch = (await import('vue')).watch(() => player.queue, () => { sets++ })
await wait(2500)
stopWatch()
assert.ok(sets === 0, `the queue was set ${sets} times`)

// a localizer that does not answer in time: it plays from YouTube Music, it does not wait for ever
setLocalizer(() => new Promise(() => {}))
play([yt(5)])
await wait(1700)
assert.equal(loaded[loaded.length - 1], 'yt://T5')
console.log('player-local: ok')
process.exit(0)
