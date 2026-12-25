package com.ikerlorente11.reproductor.host

import android.util.Log
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.InputStream
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * YouTube Music: a song one does not have, played straight from it, without downloading it nor any server (the same as
 * the desktop's src-tauri/src/yt.rs). `/host/yt/q?artist=…&title=…&d=<seconds>`: found on YouTube Music (its «songs»),
 * its audio's address asked for (YouTube's own API, as yt-dlp's visionOS client does, with a visitor's data and cookies
 * taken once from a video's page) and the audio relayed by pieces. ExoPlayer plays it from here, so it goes on with the
 * screen off; the page measures it from here too (its loudness, its silences).
 *
 * What is found is kept while the app runs: each song's video and its audio's address (until a little before it
 * expires). So a song sounds at once, the page has the songs it shows prepared beforehand (`prepare`): found, their
 * address asked for and their first piece fetched and kept (YouTube is slow to give a song's first bytes the first time).
 */
class Yt(private val client: OkHttpClient) {
    private class Session(val visitor: String, val cookies: String, val made: Long)
    private class Audio(val url: String, val until: Long, val size: Long, val mime: String, /** the visit it was asked with */ val by: Session) {
        /** when YouTube last gave its last bytes from this address (0: not asked yet) */
        @Volatile var checked = 0L
    }
    /** a song's first piece, fetched beforehand (ExoPlayer starts with it and asks for the rest right after) */
    private class First(val bytes: ByteArray, val total: Long)
    /** what the page gets: the piece of the audio, and how to answer it */
    class Piece(val status: Int, val mime: String, val stream: InputStream, val length: Long, val contentRange: String?)

    @Volatile private var session: Session? = null
    /** «artist\ntitle\nisrc» → its videos, the best first (none: not found) */
    private val found = ConcurrentHashMap<String, List<String>>()
    private val audio = ConcurrentHashMap<String, Audio>()
    /** each prepared song's first piece, the oldest first (only the last FIRST_KEPT are kept) */
    private val first = object : LinkedHashMap<String, First>() {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, First>?) = size > FIRST_KEPT
    }
    private val preparing: MutableSet<String> = ConcurrentHashMap.newKeySet()
    private val pool = Executors.newFixedThreadPool(PREPARING_AT_ONCE)

    /** The visitor's data and cookies of a first visit (once an hour, or when YouTube asks again). `refused`: the one that
     *  no longer serves; another one only if it is still the one kept (a good one another song found meanwhile stays).
     *
     *  Not every visit is good: with about four in ten, YouTube gives the start of every song (its first MB or so) and
     *  refuses the rest (403), always. Kept for its hour, such a visit stopped every song at 15 s. So an address is good
     *  only once its end arrived (`whole`), and if it is refused another visit is made, until one is good. */
    @Synchronized
    private fun session(refused: Session?): Session {
        session?.takeIf { it !== refused && System.currentTimeMillis() - it.made < SESSION_MS }?.let { return it }
        val t = System.currentTimeMillis()
        client.newCall(Request.Builder().url(FIRST_VISIT).header("User-Agent", VISION_UA).header("Accept-Language", "es-ES,es;q=0.9").build()).execute().use { res ->
            val cookies = res.headers("Set-Cookie").joinToString("; ") { it.substringBefore(';') }
            val html = res.body?.string() ?: ""
            val visitor = html.substringAfter("\"VISITOR_DATA\":\"", "").substringBefore('"')
            if (visitor.isEmpty()) throw IllegalStateException("YouTube no dio datos de visitante")
            Log.i(TAG, "yt: visita ${System.currentTimeMillis() - t} ms")
            return Session(visitor, cookies, System.currentTimeMillis()).also { session = it }
        }
    }

    private fun post(url: String, body: JSONObject, headers: Map<String, String> = emptyMap()): JSONObject {
        val request = Request.Builder().url(url).post(body.toString().toRequestBody(JSON))
        headers.forEach { (k, v) -> request.header(k, v) }
        client.newCall(request.build()).execute().use { res ->
            if (res.code == 403 || res.code == 429) throw IllegalStateException("YouTube está limitando las peticiones desde tu red")
            if (!res.isSuccessful) throw IllegalStateException("YouTube respondió ${res.code}")
            return JSONObject(res.body?.string() ?: "{}")
        }
    }

    private fun text(o: JSONObject?): String {
        val runs = o?.optJSONArray("runs") ?: return ""
        return (0 until runs.length()).joinToString("") { runs.optJSONObject(it)?.optString("text") ?: "" }
    }
    private fun seconds(s: String) = s.split(':').fold(0L) { acc, p -> acc * 60 + (p.trim().toLongOrNull() ?: 0) }

    private class Hit(val id: String, val title: String, val meta: String, val length: Long)

    /** YouTube Music's first songs for a search: their video, title, «Artist • Album • 3:25» and length. */
    private fun songsFor(query: String): List<Hit> {
        val data = post("https://music.youtube.com/youtubei/v1/search?prettyPrint=false", JSONObject()
            .put("context", JSONObject().put("client", JSONObject().put("clientName", "WEB_REMIX").put("clientVersion", "1.20251119.01.00").put("hl", "es").put("gl", "ES")))
            .put("query", query).put("params", SONGS_ONLY))
        // not a search's answer: not «nothing found»
        if (!data.has("contents")) throw IllegalStateException("YouTube Music no respondió a la búsqueda")
        val hits = mutableListOf<Hit>()
        val shelves = data.optJSONObject("contents")?.optJSONObject("tabbedSearchResultsRenderer")?.optJSONArray("tabs")?.optJSONObject(0)
            ?.optJSONObject("tabRenderer")?.optJSONObject("content")?.optJSONObject("sectionListRenderer")?.optJSONArray("contents") ?: JSONArray()
        for (i in 0 until shelves.length()) {
            val items = shelves.optJSONObject(i)?.optJSONObject("musicShelfRenderer")?.optJSONArray("contents") ?: continue
            for (j in 0 until items.length()) {
                val r = items.optJSONObject(j)?.optJSONObject("musicResponsiveListItemRenderer") ?: continue
                val id = r.optJSONObject("playlistItemData")?.optString("videoId")?.takeIf { it.isNotEmpty() } ?: continue
                val cols = r.optJSONArray("flexColumns") ?: JSONArray()
                val col = { k: Int -> text(cols.optJSONObject(k)?.optJSONObject("musicResponsiveListItemFlexColumnRenderer")?.optJSONObject("text")) }
                val meta = col(1)
                hits.add(Hit(id, col(0), meta, seconds(meta.substringAfterLast(" • "))))
            }
        }
        return hits
    }

    /** The song's videos, the best first: those the page already found (`given`), else looked for here (the page may sleep
     *  while a list plays on): only what is that very song (Same.kt), rather than another one of the same artist. */
    fun search(artist: String, title: String, duration: Long, isrc: String = "", given: List<String> = emptyList()): List<String> {
        if (given.isNotEmpty()) return given
        val key = "$artist\n$title\n$isrc"
        found[key]?.let { return it.ifEmpty { throw NotFound() } }
        val t = System.currentTimeMillis()
        fun best(hits: List<Hit>, byCode: Boolean = false) = hits.map { it to Same.score(artist, title, duration, it.title, it.meta.substringBefore(" • "), it.length, byCode) }
            .filter { it.second > 0 }.sortedByDescending { it.second }.take(3).map { it.first.id }
        var videos = best(songsFor("$artist $title"))
        if (videos.isEmpty() && isrc.isNotEmpty()) videos = best(songsFor(isrc), true)
        Log.i(TAG, "yt: buscar «$artist – $title» ${System.currentTimeMillis() - t} ms → ${videos.joinToString().ifEmpty { "nada" }}")
        found[key] = videos
        return videos.ifEmpty { throw NotFound() }
    }

    /** The video's audio (opus, the best; `m4a`: AAC in MP4, to keep it as a file): its address, kept until a little
     *  before it expires. `refused`: the one YouTube refused: another one, asked for with another visit. */
    private fun audioOf(video: String, m4a: Boolean = false, refused: Audio? = null): Audio {
        val key = if (m4a) "$video/m4a" else video
        if (refused != null) audio.remove(key, refused)
        audio[key]?.takeIf { System.currentTimeMillis() < it.until }?.let { return it }
        var bad = refused?.by
        for (retry in listOf(false, true)) {
            val s = session(bad)
            val t = System.currentTimeMillis()
            val data = post("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", JSONObject()
                .put("context", JSONObject().put("client", JSONObject().put("clientName", "VISIONOS").put("clientVersion", "1.02").put("deviceMake", "Apple")
                    .put("deviceModel", "RealityDevice17,1").put("userAgent", VISION_UA).put("osName", "visionOS").put("osVersion", "26.5.23O471")
                    .put("hl", "es").put("gl", "ES").put("visitorData", s.visitor)))
                .put("videoId", video).put("contentCheckOk", true).put("racyCheckOk", true),
                mapOf("User-Agent" to VISION_UA, "X-YouTube-Client-Name" to "101", "X-YouTube-Client-Version" to "1.02",
                      "X-Goog-Visitor-Id" to s.visitor, "Cookie" to s.cookies))
            val playability = data.optJSONObject("playabilityStatus")
            val status = playability?.optString("status") ?: ""
            if (status != "OK") {
                Log.i(TAG, "yt: audio $video ${System.currentTimeMillis() - t} ms: $status ${playability?.optString("reason")}")
                // asked to sign in (a visit too old, or seen as a bot): once more with a new visit
                if (status == "LOGIN_REQUIRED" && !retry) { bad = s; continue }
                val why = "YouTube no la da: ${playability?.optString("reason")?.ifEmpty { status } ?: status}"
                // this video, not the visit nor the connection: taken down, not in this country…
                if (status == "ERROR" || status == "UNPLAYABLE") throw Gone(why)
                throw IllegalStateException(why)
            }
            val sd = data.optJSONObject("streamingData") ?: throw IllegalStateException("YouTube no dio su audio")
            val formats = sd.optJSONArray("adaptiveFormats") ?: JSONArray()
            val audios = (0 until formats.length()).mapNotNull { formats.optJSONObject(it) }
                .filter { it.optString("mimeType").startsWith(if (m4a) "audio/mp4" else "audio/") && it.has("url") }
                .sortedWith(compareBy({ !m4a && !it.optString("mimeType").contains("opus") }, { -it.optLong("bitrate") }))
            val f = audios.firstOrNull() ?: throw IllegalStateException("YouTube no dio su audio")
            val expires = sd.optString("expiresInSeconds").toLongOrNull() ?: 3600
            Log.i(TAG, "yt: audio $video ${System.currentTimeMillis() - t} ms (itag ${f.optInt("itag")}, ${f.optLong("bitrate") / 1000} kbps)")
            return Audio(f.getString("url"), System.currentTimeMillis() + (expires - 600) * 1000, f.optString("contentLength").toLongOrNull() ?: 0,
                         f.optString("mimeType").substringBefore(';').ifEmpty { "audio/webm" }, s).also { audio[key] = it }
        }
        throw IllegalStateException("YouTube no la da")
    }

    private fun fetch(url: String, from: Long, to: Long): Response =
        client.newCall(Request.Builder().url(url).header("User-Agent", VISION_UA).header("Range", "bytes=$from-$to").build()).execute()

    /** The video's address, sure to give the song to its end: its last bytes are asked for; refused, with another visit
     *  (see `session`), as many as it takes to find a good one. */
    private fun whole(video: String): Audio {
        var refused: Audio? = null
        var why = ""
        for (n in 1..VISITS) {
            val a = audioOf(video, refused = refused)
            if (a.size <= 0) throw IllegalStateException("YouTube no dice cuánto ocupa")
            if (System.currentTimeMillis() - a.checked < CHECKED_MS) return a
            fetch(a.url, a.size - 1, a.size - 1).use { res ->
                if (res.code == 206) { a.checked = System.currentTimeMillis(); return a }
                why = "el audio de YouTube respondió ${res.code}"
            }
            Log.i(TAG, "yt: el final de $video no llega ($why): otra visita ($n)")
            refused = a
        }
        refused?.let { audio.remove(video, it) }
        throw IllegalStateException(why)
    }

    /** The first of a song's videos that YouTube gives whole, and its address. Fails with why the best one did not. */
    fun ready(videos: List<String>): String {
        var first: Exception? = null
        for (v in videos) {
            try { whole(v); return v } catch (e: Exception) {
                // the connection, not the video: the others would fail too
                if (e is java.io.IOException) throw e
                if (first == null || first is Gone) first = e
            }
        }
        throw first ?: NotFound()
    }

    /** The song's audio from where it is asked for (`range`: the player's Range header) to its end, in one go: its pieces
     *  are fetched one after another as they are read (Whole). */
    fun piece(artist: String, title: String, duration: Long, isrc: String, given: List<String>, range: String?): Piece {
        val video = ready(search(artist, title, duration, isrc, given))
        val total = whole(video).size
        val r = ByteRange.parse(range ?: "bytes=0-", total)
        if (r != null && r.isEmpty()) return Piece(416, "text/plain", ByteArrayInputStream(ByteArray(0)), 0, "bytes */$total")
        val from = r?.first ?: 0
        val to = r?.last ?: (total - 1)
        return Piece(206, audioOf(video).mime, Whole(video, total, from, to), to - from + 1, "bytes $from-$to/$total")
    }

    /** A song's bytes `at`…`last`: its prepared start, then piece after piece. One that stops halfway (the network, an
     *  address that no longer serves) goes on from the same byte, with another address: the player does not notice. */
    private inner class Whole(private val video: String, private val total: Long, private var at: Long, private val last: Long) : InputStream() {
        private var res: Response? = null
        private var body: InputStream? = null
        /** the first byte after the piece open now */
        private var end = 0L
        private var failed = 0
        /** the address that refused its last piece */
        private var refused: Audio? = null

        override fun read(): Int { val b = ByteArray(1); return if (read(b, 0, 1) < 0) -1 else b[0].toInt() and 0xff }
        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (len == 0) return 0
            while (at <= last) {
                try {
                    val n = (body ?: open()).read(b, off, minOf(len.toLong(), last - at + 1).toInt())
                    if (n > 0) { at += n; failed = 0; return n }
                    val short = at < end
                    close()
                    if (short) throw java.io.IOException("se cortó")
                } catch (e: Exception) {
                    close()
                    if (++failed > TRIES) { Log.w(TAG, "yt: $video se queda en $at de $total", e); throw java.io.IOException("YouTube dejó de dar la canción: ${e.message}", e) }
                    Log.i(TAG, "yt: $video, otra vez desde $at (${e.message})")
                    try { Thread.sleep(failed * 500L) } catch (_: InterruptedException) { throw java.io.InterruptedIOException() }
                }
            }
            return -1
        }
        private fun open(): InputStream {
            val start = synchronized(first) { first[video] }
            if (start != null && start.total == total && at < start.bytes.size) {
                end = start.bytes.size.toLong()
                return ByteArrayInputStream(start.bytes, at.toInt(), (end - at).toInt()).also { body = it }
            }
            val a = audioOf(video, refused = refused)
            if (a.size != total) throw IllegalStateException("otra versión del audio")
            end = minOf(last, at + PIECE - 1) + 1
            val got = fetch(a.url, at, end - 1)
            if (got.code != 206) { got.close(); refused = a; throw IllegalStateException("el audio de YouTube respondió ${got.code}") }
            res = got
            return got.body!!.byteStream().also { body = it }
        }
        override fun close() { try { body?.close() } catch (_: Exception) {}; res?.close(); body = null; res = null }
    }

    /** The video's whole audio (AAC in MP4) into `to`, piece after piece (Dl: downloading to the phone). */
    fun download(video: String, to: File) {
        var start = 0L
        var total = -1L
        var tries = VISITS
        var refused: Audio? = null
        to.outputStream().use { out ->
            while (total < 0 || start < total) {
                val from = audioOf(video, true, refused)
                val url = from.url
                val res = client.newCall(Request.Builder().url(url).header("User-Agent", VISION_UA).header("Range", "bytes=$start-${start + PIECE - 1}").build()).execute()
                res.use {
                    if (!res.isSuccessful) {
                        // its visit is not a good one: another
                        refused = from
                        if (--tries > 0) return@use
                        throw IllegalStateException("el audio respondió ${res.code}")
                    }
                    total = res.header("Content-Range")?.substringAfterLast('/')?.toLongOrNull() ?: (start + (res.body?.contentLength() ?: 0))
                    val n = res.body!!.byteStream().copyTo(out)
                    if (n <= 0L) throw IllegalStateException("el audio llegó vacío")
                    start += n
                }
            }
        }
    }

    /** Prepares the songs the page shows (`[{artist, title, d}]`, the first ones first), a few at once. */
    fun prepare(songs: JSONArray) {
        for (i in 0 until minOf(songs.length(), 30)) {
            val o = songs.optJSONObject(i) ?: continue
            val artist = o.optString("artist")
            val title = o.optString("title")
            val key = "$artist\n$title"
            if (!preparing.add(key)) continue
            pool.execute {
                try {
                    val given = o.optString("v").split(',').filter { it.isNotEmpty() }
                    val video = ready(search(artist, title, o.optDouble("d", 0.0).toLong(), o.optString("isrc"), given))
                    if (synchronized(first) { first.containsKey(video) }) return@execute
                    val a = whole(video)
                    val t = System.currentTimeMillis()
                    fetch(a.url, 0, minOf(FIRST_PIECE, a.size) - 1).use { res ->
                        // an error's text is not the song's start
                        if (res.code != 206) throw IllegalStateException("el audio respondió ${res.code}")
                        val bytes = res.body!!.bytes()
                        synchronized(first) { first[video] = First(bytes, a.size) }
                        Log.i(TAG, "yt: preparada $video (${bytes.size / 1024} KB en ${System.currentTimeMillis() - t} ms)")
                    }
                } catch (e: Exception) {
                    Log.i(TAG, "yt: no se pudo preparar «$artist – $title»: ${e.message}")
                } finally {
                    preparing.remove(key)
                }
            }
        }
    }

    class NotFound : Exception("no está en YouTube Music")
    /** the video is there no more, or not for this country */
    class Gone(why: String) : Exception(why)

    companion object {
        private const val TAG = "reproductor"
        /** YouTube's visionOS client (yt-dlp's `visionos`): it gives the audio's address without a JS player nor a PO token */
        private const val VISION_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"
        private const val FIRST_VISIT = "https://www.youtube.com/watch?v=KUZ7jG7BKE8"
        /** YouTube Music's search, only songs */
        private const val SONGS_ONLY = "EgWKAQIIAWoKEAkQBRAKEAMQBA=="
        private const val SESSION_MS = 3_600_000L
        /** an address whose end arrived this long ago is not asked again before playing it */
        private const val CHECKED_MS = 120_000L
        /** times in a row a song's next bytes are asked for before giving up */
        private const val TRIES = 6
        /** visits made in a row to find a good one */
        private const val VISITS = 8
        private const val PIECE = 4L shl 20
        private const val FIRST_PIECE = 256L shl 10
        private const val FIRST_KEPT = 60
        private const val PREPARING_AT_ONCE = 3
        private val JSON = "application/json".toMediaType()
    }
}
