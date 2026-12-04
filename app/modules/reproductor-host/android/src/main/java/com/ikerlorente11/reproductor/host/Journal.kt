package com.ikerlorente11.reproductor.host

import android.content.Context
import android.content.SharedPreferences
import android.os.PowerManager
import android.os.SystemClock
import androidx.media3.common.C
import androidx.media3.common.Player
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * What the player played by itself, kept till the page takes it (the `journal` command): the page counts the songs
 * listened to (its history, and the listening diary for the year's summary: diary.ts), but it sleeps with the screen
 * off, and the widget plays with the app closed. Each song from when it starts sounding till it leaves: when, how long it
 * really sounded (pauses and loading aside), where it started and was left, how it ended (`end`: to its end; `skip`:
 * another one was chosen; `stop`: it was stopped, or the app was closed), where it sounded (`out`: the phone's speaker,
 * headphones, a Bluetooth device by its name) and whether the screen was off when it started (`dark`); and the sleep
 * timer stopping it (`slept`).
 *
 * One JSON a line in a file of the app, each with its number (`id`): the page says up to which one it took (`ack`) and
 * those go. The song sounding now is kept in the preferences every few seconds: if Android closes the app meanwhile, it
 * is told, next time, as stopped there. One for the whole app (the player is: Playback's companion), on the main thread.
 */
object Journal {
    private const val FILE = "listened.jsonl"
    /** entries kept at most, if the page never comes to take them */
    private const val MAX = 20_000
    /** entries the page gets at a time */
    private const val BATCH = 300

    private var prefs: SharedPreferences? = null
    private var power: PowerManager? = null
    /** where it sounds now (Playback says): `speaker`, `wired`, `bt:<name>` */
    @Volatile var output = ""
    private var file: File? = null
    private var nextId = 1L

    private class Open(
        val key: String, val title: String, val artist: String, val album: String, val durationMs: Long,
        val at: Long, val fromMs: Long, val speed: Float, val out: String, val dark: Boolean
    ) {
        var heardMs = 0L
        /** sounding since (elapsed realtime); -1: not now */
        var since = -1L
        var posMs = fromMs
        fun heard(now: Long = SystemClock.elapsedRealtime()) = heardMs + if (since >= 0) now - since else 0
    }
    private var open: Open? = null

    @Synchronized
    fun init(context: Context) {
        if (file != null) return
        val p = context.getSharedPreferences("reproductor.journal", Context.MODE_PRIVATE)
        prefs = p
        power = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        file = File(context.filesDir, FILE)
        nextId = p.getLong("next", 1)
        // the song that was sounding when the app was closed: it ended there
        p.getString("open", null)?.let { kept -> try { append(JSONObject(kept).put("end", "stop")) } catch (_: Exception) {} }
        p.edit().remove("open").apply()
    }

    /** The player sounds (again): the song it is on is the one heard now (another one before it ends as skipped). */
    @Synchronized
    fun playing(p: Player) {
        val item = p.currentMediaItem ?: return
        val now = SystemClock.elapsedRealtime()
        var o = open
        if (o != null && o.key != item.mediaId) { end("skip", false); o = null }
        if (o == null) {
            val meta = item.mediaMetadata
            o = Open(
                item.mediaId, meta.title?.toString() ?: "", meta.artist?.toString() ?: "", meta.albumTitle?.toString() ?: "",
                if (p.duration == C.TIME_UNSET) meta.durationMs ?: 0 else p.duration,
                System.currentTimeMillis(), p.currentPosition, p.playbackParameters.speed, output, power?.isInteractive == false
            )
            open = o
        }
        if (o.since < 0) o.since = now
        keep()
    }

    /** The player stopped sounding (paused, or loading): the time stops counting. */
    @Synchronized
    fun paused(p: Player) {
        val o = open ?: return
        if (o.since >= 0) { o.heardMs = o.heard(); o.since = -1 }
        if (p.currentMediaItem?.mediaId == o.key) o.posMs = p.currentPosition
        keep()
    }

    /** Every few seconds while it plays: where it is (and kept, in case the app is closed). */
    @Synchronized
    fun tick(p: Player) {
        val o = open ?: return
        if (p.currentMediaItem?.mediaId == o.key) o.posMs = p.currentPosition
        keep()
    }

    /** The player went to another song (or the same one again, repeating): the one heard ends, to its end if the
     *  player went on by itself. */
    @Synchronized
    fun moved(p: Player, key: String, reason: Int, sleeping: Boolean) {
        val o = open
        val byItself = reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO || reason == Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT
        if (o != null && (o.key != key || reason == Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT)) {
            if (byItself) o.posMs = o.durationMs
            end(if (byItself) "end" else "skip", sleeping)
        }
        if (p.isPlaying) playing(p)
    }

    /** The page loads `key`: the song heard ends as skipped, unless it is that one (asked again: it goes on). */
    @Synchronized
    fun loading(key: String?, sleeping: Boolean) {
        if (open != null && open?.key != key) end("skip", sleeping)
    }

    /** The song heard ends (`end`, `skip`, `stop`); `sleeping`: the sleep timer was on. */
    @Synchronized
    fun end(how: String, sleeping: Boolean) {
        val o = open ?: return
        open = null
        prefs?.edit()?.remove("open")?.apply()
        val entry = entryOf(o).put("end", how)
        if (sleeping) entry.put("sleep", true)
        append(entry)
    }

    /** The sleep timer stopped the player, on `key`. */
    @Synchronized
    fun slept(key: String?) {
        append(JSONObject().put("type", "slept").put("key", key ?: "").put("at", System.currentTimeMillis())
            .put("ms", 0).put("from", 0).put("pos", 0).put("end", "stop"))
    }

    /** The entries after `ack` (those up to it go: the page has them), a batch at a time. */
    @Synchronized
    fun take(ack: Long): JSONArray {
        val f = file ?: return JSONArray()
        val lines = try { if (f.exists()) f.readLines() else emptyList() } catch (_: Exception) { emptyList() }
        val kept = lines.filter { line -> line.isNotBlank() && idOf(line) > ack }
        if (kept.size != lines.size) write(f, kept)
        val out = JSONArray()
        for (line in kept.take(BATCH)) try { out.put(JSONObject(line)) } catch (_: Exception) {}
        return out
    }

    private fun entryOf(o: Open): JSONObject {
        val e = JSONObject().put("type", "play").put("key", o.key).put("title", o.title).put("artist", o.artist)
            .put("album", o.album).put("duration", o.durationMs / 1000.0).put("at", o.at).put("ms", o.heard())
            .put("from", o.fromMs / 1000.0).put("pos", o.posMs / 1000.0)
        if (o.speed != 1f) e.put("speed", o.speed.toDouble())
        if (o.out.isNotEmpty()) e.put("out", o.out)
        if (o.dark) e.put("dark", true)
        return e
    }

    /** The song heard now, kept as it would be told if the app were closed now. */
    private fun keep() {
        val o = open ?: return
        prefs?.edit()?.putString("open", entryOf(o).toString())?.apply()
    }

    private fun append(entry: JSONObject) {
        val f = file ?: return
        val id = nextId++
        prefs?.edit()?.putLong("next", nextId)?.apply()
        try {
            f.appendText(entry.put("id", id).toString() + "\n")
            // the page has not come for a long time: the oldest go
            if (id % 1000 == 0L) {
                val lines = f.readLines().filter { it.isNotBlank() }
                if (lines.size > MAX) write(f, lines.takeLast(MAX))
            }
        } catch (_: Exception) {}
    }

    private fun write(f: File, lines: List<String>) {
        try {
            val tmp = File(f.parentFile, "$FILE.tmp")
            tmp.writeText(if (lines.isEmpty()) "" else lines.joinToString("\n", postfix = "\n"))
            if (!tmp.renameTo(f)) { f.writeText(tmp.readText()); tmp.delete() }
        } catch (_: Exception) {}
    }

    private fun idOf(line: String): Long = try { JSONObject(line).optLong("id", 0) } catch (_: Exception) { 0 }
}
