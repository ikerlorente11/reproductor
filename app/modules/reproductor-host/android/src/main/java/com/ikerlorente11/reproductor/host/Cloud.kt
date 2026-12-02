package com.ikerlorente11.reproductor.host

import android.util.Base64
import android.util.Log
import android.util.Xml
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject
import org.xmlpull.v1.XmlPullParser
import java.io.File
import java.io.IOException
import java.net.URLDecoder
import java.util.ArrayDeque
import java.util.concurrent.TimeUnit

/**
 * The cloud of a server of El Reproductor (its OpenCloud, by WebDAV with the app password), as the desktop's
 * cloud.rs: its folders listed for the pages, a song deleted, a song played (`/w/<path>`, by ranges: the player asks
 * for the pieces it needs) and songs kept on this device (copied into the app's music folder with the cloud's own
 * folders, played from there; see [Settings.musicDir]). The page tells it where the cloud is on connecting
 * (`PUT /host/cloud`), and it is kept encrypted (as the page's secrets): the widget plays the cloud's songs with the app
 * closed, before any page tells it again.
 */
class Cloud(private val settings: Settings, private val events: Events) {
    private class Conn(val webdav: String, val auth: String)

    @Volatile private var conn: Conn? = null
    @Volatile private var restored = false
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()
    private val copies = client.newBuilder().readTimeout(10, TimeUnit.MINUTES).build()

    fun set(body: JSONObject) {
        val webdav = body.optString("webdav").trim().trimEnd('/')
        val user = body.optString("user")
        val password = body.optString("password")
        val c = if (webdav.isEmpty() || user.isEmpty() || password.isEmpty()) null
            else Conn(webdav, "Basic " + Base64.encodeToString("$user:$password".toByteArray(Charsets.UTF_8), Base64.NO_WRAP))
        conn = c
        restored = true
        try {
            settings.saveHostSecret(KEPT, c?.let { JSONObject().put("webdav", it.webdav).put("auth", it.auth).toString() })
        } catch (e: Exception) { Log.w("reproductor", "no se pudo guardar la nube: ${e.message}") }
    }

    /** The cloud connected: told by the page, or kept from the last time. */
    private fun current(): Conn? {
        if (!restored) {
            restored = true
            conn = try {
                settings.hostSecret(KEPT)?.let { JSONObject(it) }?.let { Conn(it.getString("webdav"), it.getString("auth")) }
            } catch (_: Exception) { null }
        }
        return conn
    }

    private fun need(): Conn = current() ?: throw IllegalStateException("sin servidor conectado")

    private fun urlOf(c: Conn, path: String) = c.webdav + encodePath("/" + path.trimStart('/'))

    /** The folders and songs of a folder: `{ folders, files }` of `{ path, name, size }`; a 404 when it is not there. */
    fun list(dir: String): JSONObject {
        val c = need()
        val body = """<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/></d:prop></d:propfind>"""
        val request = Request.Builder().url(urlOf(c, dir.trimEnd('/') + "/")).header("Authorization", c.auth).header("Depth", "1")
            .method("PROPFIND", body.toRequestBody("application/xml".toMediaType())).build()
        val text = client.newCall(request).execute().use { res ->
            when {
                res.code == 404 -> throw NotFound()
                res.code == 401 -> throw IllegalStateException("la nube no acepta tu contraseña de aplicación")
                !res.isSuccessful -> throw IllegalStateException("la nube respondió ${res.code}")
            }
            res.body?.string() ?: ""
        }
        // the path part of the WebDAV root: the hrefs start with it
        val prefix = decode(c.webdav.split('/', limit = 4).getOrNull(3)?.let { "/$it" } ?: "")
        val base = "/" + dir.trim('/')
        val folders = JSONArray()
        val files = JSONArray()
        for ((href, folder, size) in parse(text).drop(1)) {
            val rel = href.removePrefix(prefix).trimEnd('/')
            val name = rel.substringAfterLast('/')
            if (name.isEmpty()) continue
            val entry = JSONObject().put("path", "${base.trimEnd('/')}/$name").put("name", name).put("size", size)
            if (folder) folders.put(entry) else files.put(entry)
        }
        return JSONObject().put("folders", folders).put("files", files)
    }

    fun remove(path: String) {
        val c = need()
        client.newCall(Request.Builder().url(urlOf(c, path)).header("Authorization", c.auth).delete().build()).execute().use { res ->
            if (res.code == 404) throw NotFound()
            if (!res.isSuccessful) throw IllegalStateException("la nube respondió ${res.code}")
        }
    }

    /** A song of the cloud as the player asks for it (`Range` passed on), or its copy on this device. */
    fun open(path: String, range: String?): Pair<File?, Response?> {
        local(path)?.takeIf { it.isFile }?.let { return it to null }
        val c = need()
        val request = Request.Builder().url(urlOf(c, path)).header("Authorization", c.auth)
        if (!range.isNullOrBlank()) request.header("Range", range)
        return null to client.newCall(request.build()).execute()
    }

    // ---- songs of the cloud kept on this device ----
    /** Where the copy of a cloud path (`/Música/...`) goes, or null if it is not under the music. */
    fun local(path: String): File? {
        val rest = path.trimStart('/')
        val inner = when {
            rest == MUSIC_ROOT -> ""
            rest.startsWith("$MUSIC_ROOT/") -> rest.removePrefix("$MUSIC_ROOT/")
            else -> return null
        }
        var out = settings.musicDir()
        for (part in inner.split('/').filter { it.isNotEmpty() }) {
            if (part == ".." || part == "." || part.contains('\\')) return null
            out = File(out, part)
        }
        return out
    }

    fun have(paths: JSONArray): JSONArray {
        val out = JSONArray()
        for (i in 0 until paths.length()) { val p = paths.optString(i); if (local(p)?.isFile == true) out.put(p) }
        return out
    }

    private val queue = ArrayDeque<String>()
    private var done = 0
    private var total = 0
    private var running = false
    /** the copy being made now (it finishes even if cancelled: one song) */
    private var copying: String? = null

    fun get(paths: JSONArray) {
        synchronized(queue) {
            for (i in 0 until paths.length()) {
                val p = paths.optString(i)
                if (p.isNotEmpty() && !queue.contains(p)) { queue.add(p); total++ }
            }
            if (running) return
            running = true
        }
        Thread({ copyQueue() }, "reproductor-copias").start()
    }

    private fun copyQueue() {
        while (true) {
            val path = synchronized(queue) {
                (queue.poll() ?: run { done = 0; total = 0; running = false; null }).also { copying = it }
            } ?: return
            val error = try { copyRetrying(path); null } catch (e: Throwable) { reason(e) }
            if (error != null) Log.w("reproductor", "copia sin conexión fallida: $path: $error")
            val (d, t) = synchronized(queue) { copying = null; done++; done to total }
            events.send("offline-progress", JSONObject().put("done", d).put("total", t)
                .put("path", if (error == null) path else JSONObject.NULL)
                .put("failed", if (error == null) JSONObject.NULL else path)
                .put("reason", error ?: JSONObject.NULL)
                .put("error", if (error == null) JSONObject.NULL else "No se pudo guardar «${path.substringAfterLast('/')}»: $error"))
        }
    }

    /** A cut of the network (the phone locked, a change of wifi) is tried again a couple of times before giving up. */
    private fun copyRetrying(path: String) {
        var wait = 2_000L
        for (attempt in 1..3) {
            try { copyOne(path); return } catch (e: IOException) {
                // the phone not letting the file be made is not a cut: it would fail the same
                if (attempt == 3 || e is java.io.FileNotFoundException) throw e
                Log.i("reproductor", "copia sin conexión: reintento $attempt de $path: ${e.message}")
                Thread.sleep(wait)
                wait *= 3
            }
        }
    }

    /** Why a copy failed, in words. */
    private fun reason(e: Throwable): String = when (e) {
        is NotFound -> "ya no está en la nube (se movió o se borró)"
        is java.net.UnknownHostException, is java.net.ConnectException, is java.net.SocketTimeoutException -> "sin conexión con la nube"
        is java.io.FileNotFoundException -> "el teléfono no deja crear el archivo (${e.message})"
        else -> e.message ?: e.javaClass.simpleName
    }

    private fun copyOne(path: String) {
        val target = local(path) ?: throw IllegalStateException("está fuera de la carpeta de música")
        if (target.isFile) return
        val c = need()
        copies.newCall(Request.Builder().url(urlOf(c, path)).header("Authorization", c.auth).build()).execute().use { res ->
            if (res.code == 404) throw NotFound()
            if (!res.isSuccessful) throw IllegalStateException("la nube respondió ${res.code}")
            val dir = target.parentFile ?: throw IllegalStateException("sin carpeta")
            if (!dir.isDirectory && !dir.mkdirs()) throw IllegalStateException("no se pudo crear la carpeta «${dir.name}»")
            // short and its own: the song's name plus «.part» could pass the 255 bytes a name may have
            val part = File(dir, ".copia-${Integer.toHexString(path.hashCode())}.part")
            try {
                part.outputStream().use { out -> res.body!!.byteStream().copyTo(out, 256 * 1024) }
            } catch (e: IOException) { part.delete(); throw e }
            if (!part.renameTo(target)) { part.delete(); throw IllegalStateException("no se pudo dejar en su sitio («${target.name}»)") }
        }
    }

    /** Takes these songs out of the queue of copies (none given: all of it); the one being copied now finishes. */
    fun cancel(paths: JSONArray) {
        val (d, t) = synchronized(queue) {
            if (paths.length() == 0) queue.clear()
            else { val gone = (0 until paths.length()).map { paths.optString(it) }.toSet(); queue.removeAll { it in gone } }
            total = done + queue.size + (if (copying != null) 1 else 0)
            done to total
        }
        events.send("offline-progress", JSONObject().put("done", d).put("total", t).put("path", JSONObject.NULL).put("error", JSONObject.NULL))
    }

    fun forget(paths: JSONArray) {
        // not copied again after: out of the queue first
        cancel(paths)
        val root = settings.musicDir()
        for (i in 0 until paths.length()) {
            val file = local(paths.optString(i)) ?: continue
            if (file.isFile) file.delete()
            // the folders left empty go, up to the ones right inside the music folder (Artistas stays)
            var dir = file.parentFile
            while (dir != null && dir != root && dir.parentFile != root) {
                val left = dir.listFiles() ?: break
                if (left.any { it.isDirectory || Library.mimeOf(it.name).startsWith("audio/") } || !dir.deleteRecursively()) break
                dir = dir.parentFile
            }
        }
    }

    /** A folder or a file that is not there (the page wants `status: 404`). */
    class NotFound : Exception("404")

    companion object {
        const val MUSIC_ROOT = "Música"
        /** the host secret that keeps the cloud connected */
        private const val KEPT = "cloud"

        fun encodePath(path: String): String = path.split('/').joinToString("/") { seg ->
            buildString { for (b in seg.toByteArray(Charsets.UTF_8)) { val ch = b.toInt().toChar(); if (ch.isLetterOrDigit() && b >= 0 || ch in "-_.~") append(ch) else append("%%%02X".format(b.toInt() and 0xff)) } }
        }

        fun decode(text: String): String = try { URLDecoder.decode(text.replace("+", "%2B"), "UTF-8") } catch (_: Exception) { text }

        /** The answers of a PROPFIND: each one's href (decoded), whether it is a folder, its size. */
        fun parse(xml: String): List<Triple<String, Boolean, Long>> {
            val out = mutableListOf<Triple<String, Boolean, Long>>()
            val p = Xml.newPullParser()
            p.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, true)
            p.setInput(xml.reader())
            var href = StringBuilder(); var folder = false; var size = 0L; var field = ""
            while (true) {
                when (p.next()) {
                    XmlPullParser.START_TAG -> {
                        field = p.name
                        if (p.name == "response") { href = StringBuilder(); folder = false; size = 0 }
                        if (p.name == "collection") folder = true
                    }
                    XmlPullParser.TEXT -> when (field) {
                        "href" -> href.append(p.text)
                        "getcontentlength" -> size = p.text.trim().toLongOrNull() ?: 0L
                    }
                    XmlPullParser.END_TAG -> {
                        if (p.name == "response") out.add(Triple(decode(href.toString().trim()), folder, size))
                        field = ""
                    }
                    XmlPullParser.END_DOCUMENT -> return out
                }
            }
        }
    }
}
