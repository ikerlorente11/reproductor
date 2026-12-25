/** YouTube Music (ytmusic.ts): which song is the one wanted, and a search led by it. */
import assert from 'node:assert/strict'
import { notOnYt, sameSong, setYtMusic, YtMusic } from '../src/lib/ytmusic.ts'

const same = (artist: string, title: string, duration: number, t: string, a: string, d: number) => sameSong({ artist, title, duration }, { title: t, artist: a, duration: d }) > 0
assert(same('KAROL G', 'BbY WOW', 226, 'BbY WOW', 'KAROL G, Judeline y rusowsky', 226))
assert(same('Tyler, The Creator', 'EARFQUAKE', 190, 'EARFQUAKE', 'Tyler, The Creator', 191))
assert(same('Queen', 'Bohemian Rhapsody - Remastered 2011', 354, 'Bohemian Rhapsody', 'Queen', 355))
assert(same('Rosalía', 'La Fama (feat. The Weeknd)', 188, 'LA FAMA', 'ROSALÍA y The Weeknd', 188))
// the same artist and as long, but another title: it used to play
assert(!same('KAROL G', 'BbY WOW', 226, 'Si Antes Te Hubiera Conocido', 'KAROL G', 226))
assert(!same('KAROL G', 'BbY WOW', 226, 'BbY WOW (Karaoke)', 'KAROL G', 226))
assert(!same('KAROL G', 'BbY WOW', 226, 'BbY WOW', 'Pasque', 226))
assert(!same('Oasis', 'Wonderwall', 258, 'Wonderwall (Live)', 'Oasis', 290))
assert(!same('Orquesta', 'Concierto – I. Allegro', 300, 'Concierto – II. Largo', 'Orquesta', 303))

// ---- a search: YouTube Music's songs, in its order, with Deezer's data; Deezer's own are not there ----
const col = (s: string) => ({ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: s }] } } })
const item = (video: string, title: string, meta: string, grey = false) => ({ musicResponsiveListItemRenderer: {
  playlistItemData: { videoId: video }, flexColumns: [col(title), col(meta)], ...(grey ? { musicItemRendererDisplayPolicy: 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT' } : {}) } })
let items: any[] = [item('v1', 'BbY WOW', 'KAROL G • DISCO • 3:46'), item('v2', 'Rara', 'Nadie • Rara • 2:00'), item('v3', 'Gris', 'KAROL G • DISCO • 3:00', true)]
let asked = 0
let down = false
const yt = new YtMusic(async () => { asked++; if (down) throw new Error('sin red'); return new Response(JSON.stringify({ contents: { tabbedSearchResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [{ musicShelfRenderer: { contents: items } }] } } } }] } } })) })
const hit = (id: number, title: string, artist: string, duration: number, have: any = null): any => ({ id, title, duration, artist_id: 1, artist_name: artist, album_id: 2, album_title: 'X', cover: null, have, file: null })
const list = await yt.searchTracks('bby wow', Promise.resolve([hit(9, 'Solo en Deezer', 'KAROL G', 200), hit(5, 'BbY WOW', 'KAROL G', 226)]), async () => [])
assert.deepEqual(list.map((t) => t.title), ['BbY WOW', 'Rara'])
assert.equal(list[0].id, 5)
assert(list[1].id < 0)
// found by the search: its video is known without asking again
asked = 0
assert.deepEqual(await yt.find({ artist: 'KAROL G', title: 'BbY WOW', duration: 226 }), ['v1'])
assert.equal(asked, 0)

// ---- what it does not have is not offered; what could not be asked is not «missing» ----
setYtMusic(yt)
const song = (title: string): any => ({ path: '', stream: { artist: 'KAROL G', title, duration: 200 } })
await yt.check([song('Solo en Deezer')])
assert(notOnYt(song('Solo en Deezer')))
down = true
await yt.check([song('Otra')])
assert(!notOnYt(song('Otra')))
// refused by Google (too many searches): no more by themselves for a while, and nothing taken as missing
let refused = 0
const limited = new YtMusic(async () => { refused++; return new Response('Sorry...', { status: 403 }) })
await limited.check([song('Una'), song('Dos'), song('Tres')])
assert.equal(refused, 1)
assert(!limited.isMissing(song('Una').stream))
await assert.rejects(limited.search('x'), /limitando/)
console.log('ytmusic: bien')
process.exit(0)
