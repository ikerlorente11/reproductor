// node --experimental-strip-types test/yearstats.test.ts
// «Tu banda sonora»: what a year of the diary tells, and only the cards with something to tell (nothing at 0).
import assert from 'node:assert/strict'
import { mainArtist, collection, habits, personality, places, yearSlides, yearSummary, withGenres } from '../src/lib/yearstats.ts'
import { demoYear } from '../src/lib/yeardemo.ts'
import type { DiarySong, DiaryYear, Listen } from '../src/lib/diary.ts'

const song = (n: number, artist = 'Nach', extra: Partial<DiarySong> = {}): DiarySong =>
  ({ key: `/m/${n}.mp3`, title: `Canción ${n}`, artist, album: `Disco ${artist}`, cover: null, duration: 200, src: 'cloud', first: 0, last: 0, ...extra })
const at = (m: number, d: number, h = 12, min = 0) => new Date(2026, m, d, h, min).getTime()
const play = (key: string, when: number, ms: number | null = 200_000, extra: Partial<Listen> = {}): Listen =>
  ({ id: `${when}|${key}`, at: when, key, ms, dur: 200, from: 0, pos: 0, end: 'end', src: 'cloud', dev: 'phone', ...extra })

assert.equal(mainArtist('Travis Birds • Benjamín Prado'), 'Travis Birds')
assert.equal(mainArtist('Nach feat. Rels B'), 'Nach')

// ---- a small year, by hand ----
const songs = new Map([song(1), song(2), song(3, 'Rozalén'), song(4, 'Porta, Rozalén', { genre: 'Rap/Hip Hop' })].map((s) => [s.key, s]))
const plays: Listen[] = [
  play('/m/1.mp3', at(0, 1, 0, 10)),                               // the first of the year, past midnight
  play('/m/1.mp3', at(0, 2)), play('/m/1.mp3', at(0, 2, 13)), play('/m/1.mp3', at(0, 2, 14)),
  play('/m/2.mp3', at(0, 3), 5_000, { end: 'skip' }),              // 5 s: it sounded, but it does not count
  play('/m/3.mp3', at(5, 20), 180_000, { out: 'bt:Coche', dark: true }),
  play('/m/4.mp3', at(5, 20, 12, 4), 200_000, { out: 'wired', shuffle: true }),
  play('/m/4.mp3', at(5, 21), null)                                 // from the history before the diary: its length
]
const year: DiaryYear = { year: 2026, plays, songs, events: [
  { at: at(1, 1), kind: 'search', text: 'Nach', dev: 'phone' }, { at: at(1, 2), kind: 'search', text: 'nach ', dev: 'phone' },
  { at: at(1, 3), kind: 'like', key: '/m/1.mp3', dev: 'phone' }
] }
const s = yearSummary(year)
assert.equal(s.ms, 200_000 * 4 + 5_000 + 180_000 + 200_000 + 200_000)
assert.equal(s.plays, 7)
assert.equal(s.topSongs[0].song.key, '/m/1.mp3')
assert.equal(s.topSongs[0].plays, 4)
assert.equal(s.topArtists[0].name, 'Nach')
assert.equal(s.topArtists[0].songs, 2)
assert.equal(s.artists, 3, 'Nach, Rozalén, Porta (its first artist)')
assert.equal(s.first?.song.key, '/m/1.mp3')
assert.equal(s.days, 5)
assert.deepEqual(s.streak, { days: 3, from: '2026-01-01', to: '2026-01-03' })
assert.equal(s.topDay?.day, '2026-01-02')
assert.equal(s.obsession?.plays, 3)
assert.equal(s.nightMs, 200_000)
assert.equal(s.full, 6)
assert.equal(s.skipped, 1)
assert.deepEqual(s.outputs.bt, [{ name: 'Coche', ms: 180_000 }])
assert.equal(s.topSearches[0].n, 2, 'the same search, written differently')
assert.deepEqual(s.genres, [{ name: 'Rap/Hip Hop', share: 1 }])
assert.equal(s.discoveries, null, 'without the year before, nothing is told as discovered')

// only what was so: no speaker, no sleep timer, no offline, no devices…
const slides = yearSlides(s)
for (const id of ['sleep', 'devices', 'collection'] as const) assert.ok(id !== 'collection' ? !slides.includes(id) : true)
assert.ok(slides.includes('collection'), 'one like')
assert.deepEqual(collection(s).map((t) => t.key), ['likes'])
assert.deepEqual(places(s).map((t) => t.key), ['wired', 'bt:Coche', 'dark'])
assert.ok(!habits(s).some((t) => t.key === 'radio' || t.key === 'speed'))
assert.ok(!slides.includes('genres'), 'one genre is not a card')
assert.equal(slides[0], 'intro')
assert.equal(slides[slides.length - 1], 'final')
// nothing listened: no story
assert.deepEqual(yearSlides(yearSummary({ year: 2026, plays: [], songs: new Map(), events: [] })), [])

// Deezer's genres, weighed by time
const g = await withGenres(s, async (x) => (x.artist === 'Nach' ? ['Rap/Hip Hop'] : x.key === '/m/3.mp3' ? ['Pop', 'Folk'] : []))
assert.equal(g.genres[0].name, 'Rap/Hip Hop')
assert.ok(g.genres.some((x) => x.name === 'Pop'))

// ---- a made-up year: every card ----
const pool = Array.from({ length: 80 }, (_, i) => ({ key: `/p/${i}.mp3`, path: `/p/${i}.mp3`, title: `T${i}`, artist: `Artista ${i % 12}`,
  album: `A${i % 20}`, cover: null, duration: 180 + i }))
const demo = demoYear(2025, pool, new Date(2026, 0, 1).getTime())
assert.deepEqual(demoYear(2025, pool, new Date(2026, 0, 1).getTime()).plays.length, demo.plays.length, 'the same every time')
const d = yearSummary(demo, { knownBefore: true })
assert.ok(d.ms > 300 * 3_600_000, `a year of music (${Math.round(d.ms / 3_600_000)} h)`)
assert.ok(d.months[7] < d.months[6], 'a week away in August')
const all = yearSlides(d)
for (const id of ['minutes', 'days', 'months', 'topDay', 'clock', 'topArtist', 'artists', 'topSong', 'songs', 'album', 'discoveries',
  'obsession', 'first', 'marathon', 'habits', 'where', 'sleep', 'curious', 'collection', 'devices', 'personality'] as const) assert.ok(all.includes(id), id)
assert.ok(personality(d).title)
console.log(`yearstats: ok (${all.length} tarjetas, ${Math.round(d.ms / 3_600_000)} h, ${personality(d).title})`)
