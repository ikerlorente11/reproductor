// node --experimental-strip-types test/player-moved.test.ts
// An output that goes through its window by itself (Android's) says which song it is on: the page follows it, also when
// the song became one's own copy in the queue after the output got its window (it says the key it was given).
import assert from 'node:assert/strict'
import { nowPlaying, play, player, setLocalizer, setOutput, setResolver, type AudioOutput, type OutputEvents, type OutputItem } from '../src/lib/player.ts'
import type { Song } from '../src/lib/library.ts'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
let on: OutputEvents | null = null
let has: OutputItem[] = []
let at = 0
const windows: string[][] = []
const output: AudioOutput = {
  continuous: true,
  async load(items, index) { has = items; at = index },
  // as Android's: a window whose current song is not the one sounding is left aside
  window(items, index) { windows.push(items.map((x) => x.key)); if (items[index]?.key === has[at]?.key) { has = items; at = index } },
  async play() {}, pause() {}, seek() {}, setVolume() {}, clear() {},
  paused: false, currentTime: 0, loaded: true, listen(events: OutputEvents) { on = events }
}
setOutput(() => output)
setResolver(async (song) => ({ url: song.stream ? `yt://${song.stream.title}` : `file://${song.path}` }))

const yt = (n: number): Song => ({ key: `yt:${n}`, path: '', title: `T${n}`, artist: 'A', album: '', cover: null, duration: 100, trackId: n,
                                   stream: { artist: 'A', title: `T${n}`, duration: 100, isrc: null } })
/** the output goes on to its next song by itself */
const goOn = () => { at++; on!.moved!(has[at].key) }

// nothing of one's own: it follows the output song by song
setLocalizer(async (songs) => songs.map(() => null))
play([yt(1), yt(2), yt(3)])
await wait(50)
assert.equal(nowPlaying.value?.title, 'T1')
goOn()
assert.equal(nowPlaying.value?.title, 'T2')

// one has T5 and T6, known a while after the output got its window; the output goes on to T5 before the window with
// the copy reaches it (that window, whose current song is no longer the one sounding, is left aside)
setLocalizer((songs) => new Promise((r) => setTimeout(() => r(songs.map((s) => (s.trackId === 5 || s.trackId === 6
  ? { ...s, key: `/m/${s.title}`, path: `/m/${s.title}`, stream: undefined } : null))), 100)))
play([yt(4), yt(5), yt(6)])
await wait(450)
assert.deepEqual(has.map((x) => x.key), ['yt:4', 'yt:5', 'yt:6'])
await wait(150)
assert.deepEqual(player.queue.map((s) => s.key), ['yt:4', '/m/T5', '/m/T6'])
goOn()
assert.equal(player.index, 1, 'the page follows the output to the song it has by its old key')
assert.equal(nowPlaying.value?.title, 'T5')
await wait(500)
goOn()
assert.equal(nowPlaying.value?.title, 'T6')
console.log('player-moved: ok')
process.exit(0)
