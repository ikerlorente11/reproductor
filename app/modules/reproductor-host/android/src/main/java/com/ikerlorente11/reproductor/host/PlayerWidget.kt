package com.ikerlorente11.reproductor.host

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import androidx.media3.common.C
import androidx.media3.common.Player
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * The player on the home screen: what plays (its cover, its title and artist) and its buttons, without opening the
 * app. It can be made any size, and follows it (from the size the launcher says, on every resize):
 * - narrow: the cover and play/pause;
 * - wider: the song on the left half and previous/play/next on the right half, at the bottom the progress bar between
 *   the second it is at and how long the song is, over the cover; the buttons and the text grow with the widget
 *   (Android 12 on; before, they keep a middle size).
 * The buttons go to the player (Playback.control): with the app closed, ▶ starts the local server and plays on from
 * where it was left. Touching the cover or the song opens the app.
 */
class PlayerWidget : AppWidgetProvider() {
    // (a receiver's callbacks run on the main thread, where the player is read)
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = render(context, manager, ids)

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
        render(context, manager, intArrayOf(id))

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION) return super.onReceive(context, intent)
        val what = intent.getStringExtra(EXTRA) ?: return
        val app = context.applicationContext
        val pending = goAsync()
        // off the main thread: starting the server opens a socket (the player's own work is posted to the main thread)
        Thread {
            try { Host.ensure(app).playback.control(what) } catch (e: Exception) { Log.w("reproductor", "widget: ${e.message}") }
            finally { refresh(app); pending.finish() }
        }.start()
    }

    /** What the widget shows: the song playing (or the last one kept, with the app closed) and whether it plays. */
    private class Now(val title: String, val artist: String, val cover: String?, val playing: Boolean, val any: Boolean,
                      /** how much of the song was heard, in thousandths; where it is and how long it is (ms; 0: not known) */
                      val progress: Int, val positionMs: Long, val durationMs: Long)

    companion object {
        private const val ACTION = "com.ikerlorente11.reproductor.host.WIDGET"
        private const val EXTRA = "do"
        private const val COVER_PX = 360
        /** dp from which the song and its buttons go side by side, and the height from which, narrower, one over the other */
        private const val WIDE_FROM = 250
        private const val TALL_FROM = 140
        /** the buttons' row, in play buttons: play, two of ¾ and two gaps of ⅕ */
        private const val BUTTONS = 1f + 2 * 0.75f + 2 * 0.2f

        private val main = Handler(Looper.getMainLooper())

        /** Shows the player as it is now on every widget there is (on the main thread: the player is read there only). */
        fun refresh(context: Context) {
            if (Looper.myLooper() != Looper.getMainLooper()) { main.post { refresh(context) }; return }
            val manager = AppWidgetManager.getInstance(context)
            val ids = try { manager.getAppWidgetIds(ComponentName(context, PlayerWidget::class.java)) } catch (_: Exception) { return }
            if (ids.isNotEmpty()) render(context, manager, ids)
        }

        private fun durationOf(p: Player): Long = p.duration.takeIf { it != C.TIME_UNSET && it > 0 } ?: 0
        private fun progressOf(position: Long, duration: Long): Int =
            if (duration <= 0) 0 else (position * 1000 / duration).toInt().coerceIn(0, 1000)

        /** 3:07, or 1:02:45 from an hour. */
        private fun clock(ms: Long): String {
            val s = maxOf(0, ms) / 1000
            return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s / 60 % 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
        }

        /** The second it is at and how long the song is, beside the progress bar (not known: nothing). */
        private fun times(v: RemoteViews, positionMs: Long, durationMs: Long) {
            v.setTextViewText(R.id.rw_time, if (durationMs > 0) clock(minOf(positionMs, durationMs)) else "")
            v.setTextViewText(R.id.rw_total, if (durationMs > 0) clock(durationMs) else "")
        }

        /** Moves the progress bar and the time only (every second while it plays): the rest, with its cover, is not sent
         *  again. */
        fun progress(context: Context) {
            val p = Playback.player ?: return
            val manager = AppWidgetManager.getInstance(context)
            val ids = try { manager.getAppWidgetIds(ComponentName(context, PlayerWidget::class.java)) } catch (_: Exception) { return }
            if (ids.isEmpty()) return
            val position = p.currentPosition
            val duration = durationOf(p)
            for (id in ids) {
                val layout = layoutFor(manager.getAppWidgetOptions(id))
                val v = RemoteViews(context.packageName, layout)
                v.setProgressBar(R.id.rw_progress, 1000, progressOf(position, duration), false)
                if (layout != R.layout.reproductor_widget_small) times(v, position, duration)
                try { manager.partiallyUpdateAppWidget(id, v) } catch (_: Exception) {}
            }
        }

        private fun render(context: Context, manager: AppWidgetManager, ids: IntArray) {
            val now = now(context)
            val cover = Covers.get(context, now.cover)
            for (id in ids) {
                val options = manager.getAppWidgetOptions(id)
                val layout = layoutFor(options)
                val views = build(context, layout, now, cover)
                when (layout) {
                    R.layout.reproductor_widget_wide -> fit(context, views, options)
                    R.layout.reproductor_widget_tall -> fitTall(context, views, options)
                }
                try { manager.updateAppWidget(id, views) } catch (e: Exception) { Log.w("reproductor", "widget: ${e.message}") }
            }
        }

        /** The layout for the size the launcher gives (dp; the portrait width and height), told again on every resize.
         *  Chosen here, not with Android 12's layouts by size: some launchers (MIUI's) do not pick among them.
         *  Side by side, the song and its buttons need some 250 dp (four cells, or three): narrower (two cells, ~170 dp)
         *  the buttons go under the song if the height lets them, and if not it is the cover and play. */
        private fun layoutFor(options: Bundle): Int {
            val w = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250)
            val h = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 110)
            return when {
                w >= WIDE_FROM -> R.layout.reproductor_widget_wide
                w >= 150 && h >= TALL_FROM -> R.layout.reproductor_widget_tall
                else -> R.layout.reproductor_widget_small
            }
        }

        /**
         * The wide layout sized to the widget: the buttons as big as the right half and the height let them (the play
         * button between 32 and 76 dp, the others ¾ of it), the title and artist with the height.
         */
        private fun fit(context: Context, v: RemoteViews, options: Bundle) {
            val w = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250).toFloat()
            val h = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 110).toFloat()
            val content = h - 45f                  // the paddings (10 + 12) and the time's row with its margin (~15 + 8)
            val half = (w - 32f) / 2f              // the side paddings (16 + 16)
            val play = minOf(content, half / BUTTONS).coerceIn(32f, 76f)
            val title = (content * 0.18f).coerceIn(13f, 22f)
            v.setTextViewTextSize(R.id.rw_title, TypedValue.COMPLEX_UNIT_SP, title)
            v.setTextViewTextSize(R.id.rw_artist, TypedValue.COMPLEX_UNIT_SP, title * 0.8f)
            timeSize(v, title)
            buttons(context, v, play)
        }

        /**
         * The tall layout sized to the widget: the title (up to two lines) and artist with the width, and the buttons as
         * big as the whole width and the height left under the text let them.
         */
        private fun fitTall(context: Context, v: RemoteViews, options: Bundle) {
            val w = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 170).toFloat()
            val h = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 170).toFloat()
            val content = h - 53f                  // the paddings (14 + 12) and the time's row with its margin (~15 + 12)
            val title = (w * 0.095f).coerceIn(13f, 20f)
            val text = title * 1.35f * 2 + title * 0.8f * 1.35f + 2f   // two lines of title and one of artist
            val play = minOf((w - 28f) / BUTTONS, content - text - 6f).coerceIn(32f, 72f)
            v.setTextViewTextSize(R.id.rw_title, TypedValue.COMPLEX_UNIT_SP, title)
            v.setTextViewTextSize(R.id.rw_artist, TypedValue.COMPLEX_UNIT_SP, title * 0.8f)
            timeSize(v, title)
            buttons(context, v, play)
        }

        /** The time beside the bar, smaller than the artist. */
        private fun timeSize(v: RemoteViews, title: Float) {
            val size = (title * 0.7f).coerceIn(10f, 14f)
            v.setTextViewTextSize(R.id.rw_time, TypedValue.COMPLEX_UNIT_SP, size)
            v.setTextViewTextSize(R.id.rw_total, TypedValue.COMPLEX_UNIT_SP, size)
        }

        /** Play as big as given, the others ¾ of it, with gaps of ⅕ of play (Android 12 and on: sizes set from here). */
        private fun buttons(context: Context, v: RemoteViews, play: Float) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
            val side = play * 0.75f
            val px = context.resources.displayMetrics.density
            for ((id, size) in listOf(R.id.rw_play to play, R.id.rw_prev to side, R.id.rw_next to side)) {
                v.setViewLayoutWidth(id, size, TypedValue.COMPLEX_UNIT_DIP)
                v.setViewLayoutHeight(id, size, TypedValue.COMPLEX_UNIT_DIP)
                val pad = (size * (if (id == R.id.rw_play) 0.26f else 0.22f) * px).toInt()
                v.setViewPadding(id, pad, pad, pad, pad)
            }
            v.setViewLayoutMargin(R.id.rw_play, RemoteViews.MARGIN_START, play * 0.2f, TypedValue.COMPLEX_UNIT_DIP)
            v.setViewLayoutMargin(R.id.rw_play, RemoteViews.MARGIN_END, play * 0.2f, TypedValue.COMPLEX_UNIT_DIP)
        }

        private fun now(context: Context): Now {
            val p = Playback.player?.takeIf { it.mediaItemCount > 0 }
            val item = p?.currentMediaItem
            if (p != null && item != null) {
                val meta = item.mediaMetadata
                val playing = p.playWhenReady && p.playbackState != Player.STATE_ENDED
                val duration = durationOf(p).takeIf { it > 0 } ?: meta.durationMs ?: 0
                return Now(meta.title?.toString() ?: "", meta.artist?.toString() ?: "", meta.artworkUri?.takeIf { it != Playback.NO_COVER }?.toString(), playing, true,
                           progressOf(p.currentPosition, duration), p.currentPosition, duration)
            }
            val kept = context.getSharedPreferences("reproductor.playback", Context.MODE_PRIVATE)
            val title = kept.getString("title", null)
            val duration = kept.getLong("duration", 0)
            val position = kept.getLong("ms", 0)
            return Now(title ?: "", kept.getString("artist", null) ?: "", kept.getString("cover", null), false,
                       !title.isNullOrEmpty() && Playback.hasKeptWindow(context),
                       progressOf(position, duration), position, duration)
        }

        private fun build(context: Context, layout: Int, now: Now, cover: Bitmap?): RemoteViews {
            val v = RemoteViews(context.packageName, layout)
            if (cover != null) {
                v.setImageViewBitmap(R.id.rw_cover, cover)
                v.setViewVisibility(R.id.rw_cover, View.VISIBLE)
                v.setViewVisibility(R.id.rw_cover_none, View.GONE)
            } else {
                v.setViewVisibility(R.id.rw_cover, View.INVISIBLE)
                // with the song's name, the card is plain; at its smallest, the app's note
                v.setViewVisibility(R.id.rw_cover_none, if (layout == R.layout.reproductor_widget_small) View.VISIBLE else View.GONE)
            }
            v.setProgressBar(R.id.rw_progress, 1000, now.progress, false)
            v.setImageViewResource(R.id.rw_play, if (now.playing) R.drawable.reproductor_widget_pause else R.drawable.reproductor_widget_play)
            v.setContentDescription(R.id.rw_play, context.getString(if (now.playing) R.string.reproductor_widget_pause else R.string.reproductor_widget_play))
            v.setOnClickPendingIntent(R.id.rw_play, control(context, "toggle"))
            v.setOnClickPendingIntent(R.id.rw_root, open(context))
            if (layout != R.layout.reproductor_widget_small) {
                v.setTextViewText(R.id.rw_title, now.title.ifEmpty { context.getString(R.string.reproductor_widget_label) })
                v.setTextViewText(R.id.rw_artist, when {
                    !now.any -> context.getString(R.string.reproductor_widget_empty)
                    now.artist.isNotEmpty() -> now.artist
                    else -> ""
                })
                v.setOnClickPendingIntent(R.id.rw_prev, control(context, "prev"))
                v.setOnClickPendingIntent(R.id.rw_next, control(context, "next"))
                times(v, now.positionMs, if (now.any) now.durationMs else 0)
            }
            if (layout != R.layout.reproductor_widget_small) v.setOnClickPendingIntent(R.id.rw_open, open(context))
            return v
        }

        private fun control(context: Context, what: String): PendingIntent {
            val intent = Intent(context, PlayerWidget::class.java).setAction(ACTION).putExtra(EXTRA, what)
            return PendingIntent.getBroadcast(context, what.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }

        private fun open(context: Context): PendingIntent? {
            val intent = context.packageManager.getLaunchIntentForPackage(context.packageName)?.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
                ?: return null
            return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }
    }

    /**
     * The cover the widget shows, kept in a file: with the app closed its URL (the local server's, with an old token)
     * no longer answers, but the file does. A new one is fetched in the background, and the widget shown again.
     */
    private object Covers {
        private val client = OkHttpClient.Builder().connectTimeout(8, TimeUnit.SECONDS).readTimeout(15, TimeUnit.SECONDS).build()
        @Volatile private var url: String? = null
        @Volatile private var bitmap: Bitmap? = null
        @Volatile private var fetching: String? = null

        fun get(context: Context, cover: String?): Bitmap? {
            if (cover.isNullOrEmpty()) return null
            if (cover == url) return bitmap
            val file = File(context.filesDir, "widget-cover")
            val prefs = context.getSharedPreferences("reproductor.widget", Context.MODE_PRIVATE)
            if (prefs.getString("cover", null) == cover && file.exists()) {
                BitmapFactory.decodeFile(file.path)?.let { url = cover; bitmap = it; return it }
            }
            if (fetching != cover) {
                fetching = cover
                val app = context.applicationContext
                Thread {
                    try {
                        // the local server's, kept with the token it had: with the one it has now
                        val from = Host.running()?.let { Playback.rebase(cover, "http://127.0.0.1:${it.listeningPort}", it.token) } ?: cover
                        val bytes = client.newCall(Request.Builder().url(from).build()).execute().use { if (it.isSuccessful) it.body?.bytes() else null }
                        val scaled = bytes?.let { scaled(it) }
                        if (scaled != null && fetching == cover) {
                            file.outputStream().use { scaled.compress(Bitmap.CompressFormat.JPEG, 88, it) }
                            prefs.edit().putString("cover", cover).apply()
                            url = cover
                            bitmap = scaled
                            refresh(app)
                        }
                    } catch (e: Exception) { Log.w("reproductor", "widget: portada: ${e.message}") }
                    finally { if (fetching == cover) fetching = null }
                }.start()
            }
            return null
        }

        /** No bigger than COVER_PX a side: the widget's pictures travel to the launcher, which limits their size. */
        private fun scaled(bytes: ByteArray): Bitmap? {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
            var sample = 1
            while (bounds.outWidth / (sample * 2) >= COVER_PX && bounds.outHeight / (sample * 2) >= COVER_PX) sample *= 2
            val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample }) ?: return null
            val side = maxOf(decoded.width, decoded.height)
            if (side <= COVER_PX) return decoded
            val k = COVER_PX.toFloat() / side
            return Bitmap.createScaledBitmap(decoded, (decoded.width * k).toInt(), (decoded.height * k).toInt(), true)
        }
    }
}
