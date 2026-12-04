package com.ikerlorente11.reproductor.host

import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.MediaStore
import android.util.Base64
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * What the page hands out of the app (the year's summary, its cards): files and text to another app through the
 * system's «Compartir» (`/host/share`), pictures and videos kept in the gallery (`/host/save`), and the phone
 * vibrating (`/host/vibrate`; the web view has no `navigator.vibrate`).
 *
 * A file comes as base64 (or a `data:` URL) with its name and type: `{ files: [{ data, name, mime }], text, title }`
 * (or one, as `data`, `name`, `mime`). Those shared are kept a while in the cache (the other app reads them later).
 */
class Sharing(private val context: Context) {
    private class Given(val bytes: ByteArray, val name: String, val mime: String)

    private fun filesOf(body: JSONObject): List<Given> {
        val list = body.optJSONArray("files") ?: JSONArray().also { if (body.has("data")) it.put(body) }
        return (0 until list.length()).map { i ->
            val o = list.getJSONObject(i)
            val data = o.optString("data")
            val mime = o.optString("mime").ifBlank { Regex("^data:([^;,]+)").find(data)?.groupValues?.get(1) ?: "image/png" }
            val bytes = Base64.decode(data.substringAfter("base64,", data), Base64.DEFAULT)
            Given(bytes, safeName(o.optString("name").ifBlank { "reproductor-${System.currentTimeMillis()}.${extensionOf(mime)}" }), mime)
        }
    }

    /** The system's «Compartir» with the files and the text given. */
    fun share(body: JSONObject) {
        val files = filesOf(body)
        val text = body.optString("text").takeIf { it.isNotBlank() }
        require(files.isNotEmpty() || text != null) { "No hay nada que compartir" }
        val dir = File(context.cacheDir, "shared").apply { mkdirs() }
        // those shared more than a day ago: the other app has had its time to read them
        dir.listFiles()?.forEach { if (System.currentTimeMillis() - it.lastModified() > 86_400_000) it.delete() }
        val uris = files.map { f ->
            val file = File(dir, f.name).apply { writeBytes(f.bytes) }
            FileProvider.getUriForFile(context, "${context.packageName}.reproductor.share", file)
        }
        val intent = when {
            uris.size > 1 -> Intent(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(uris))
            uris.size == 1 -> Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, uris[0])
            else -> Intent(Intent.ACTION_SEND)
        }
        intent.type = when {
            files.isEmpty() -> "text/plain"
            files.map { it.mime }.distinct().size == 1 -> files[0].mime
            else -> files.map { it.mime.substringBefore('/') }.distinct().singleOrNull()?.let { "$it/*" } ?: "*/*"
        }
        if (text != null) intent.putExtra(Intent.EXTRA_TEXT, text)
        if (uris.isNotEmpty()) {
            val clip = ClipData.newRawUri(files[0].name, uris[0])
            uris.drop(1).forEach { clip.addItem(ClipData.Item(it)) }
            intent.clipData = clip
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val chooser = Intent.createChooser(intent, body.optString("title").ifBlank { null })
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        context.startActivity(chooser)
    }

    /** Keeps the files given in the gallery (Pictures or Movies › El Reproductor); answers where. Android 10 and on (no
     *  permission is needed there; before, `features` does not say `save`). */
    fun save(body: JSONObject): JSONObject {
        check(canSave) { "Este Android no deja guardar en la galería desde la app" }
        val files = filesOf(body)
        require(files.isNotEmpty()) { "No hay nada que guardar" }
        val saved = JSONArray()
        for (f in files) {
            val video = f.mime.startsWith("video/")
            val collection = if (video) MediaStore.Video.Media.EXTERNAL_CONTENT_URI else MediaStore.Images.Media.EXTERNAL_CONTENT_URI
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, f.name)
                put(MediaStore.MediaColumns.MIME_TYPE, f.mime)
                put(MediaStore.MediaColumns.RELATIVE_PATH, "${if (video) Environment.DIRECTORY_MOVIES else Environment.DIRECTORY_PICTURES}/El Reproductor")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val uri: Uri = resolver.insert(collection, values) ?: throw IllegalStateException("No se pudo guardar ${f.name}")
            try {
                resolver.openOutputStream(uri)?.use { it.write(f.bytes) } ?: throw IllegalStateException("No se pudo guardar ${f.name}")
                resolver.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
            } catch (e: Exception) {
                resolver.delete(uri, null, null)
                throw e
            }
            saved.put(uri.toString())
        }
        return JSONObject().put("saved", saved)
    }

    /** Vibrates: `ms` once, or a `pattern` (off, on, off, on… in ms). */
    fun vibrate(body: JSONObject) {
        val vibrator = if (Build.VERSION.SDK_INT >= 31) (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
            else @Suppress("DEPRECATION") (context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator)
        if (!vibrator.hasVibrator()) return
        val pattern = body.optJSONArray("pattern")?.let { p -> LongArray(p.length()) { p.optLong(it).coerceIn(0, 5000) } }
        val ms = body.optLong("ms", 30).coerceIn(1, 5000)
        if (Build.VERSION.SDK_INT >= 26) {
            vibrator.vibrate(if (pattern != null && pattern.isNotEmpty()) VibrationEffect.createWaveform(pattern, -1)
                             else VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
        } else @Suppress("DEPRECATION") {
            if (pattern != null && pattern.isNotEmpty()) vibrator.vibrate(pattern, -1) else vibrator.vibrate(ms)
        }
    }

    companion object {
        val canSave get() = Build.VERSION.SDK_INT >= 29

        private fun safeName(name: String) = name.replace(Regex("[^A-Za-z0-9._ -]"), "_").take(80).ifBlank { "reproductor" }
        private fun extensionOf(mime: String) = when (mime) {
            "image/jpeg" -> "jpg"; "image/webp" -> "webp"; "image/gif" -> "gif"; "video/mp4" -> "mp4"; "video/webm" -> "webm"
            "text/plain" -> "txt"; else -> "png"
        }
    }
}

/** The app's own FileProvider (its own class: another library's in the manifest would clash with androidx's). */
class ShareProvider : FileProvider()
