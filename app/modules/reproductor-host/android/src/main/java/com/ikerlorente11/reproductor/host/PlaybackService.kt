package com.ikerlorente11.reproductor.host

import android.app.PendingIntent
import android.content.Intent
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService

/**
 * Shows the app's player to the system (see Playback): the notification with its buttons, the lock screen, the
 * headphones' and Bluetooth buttons. Media3 makes it a foreground service while the music plays, so Android keeps
 * the app alive with the screen off. Swiping the app away while paused stops it; while it plays, the music goes on.
 */
@androidx.annotation.OptIn(markerClass = [androidx.media3.common.util.UnstableApi::class])
class PlaybackService : MediaSessionService() {
    private var session: MediaSession? = null

    override fun onCreate() {
        super.onCreate()
        val player = Playback.player ?: run { stopSelf(); return }
        // Android 12 on does not let an app in the background become a foreground service unless the person just did
        // something with it (a widget's or a headphone's button do count): Media3 would throw, closing the app; it
        // plays on without its notification instead (it gets it once the app comes to the front)
        setListener(object : Listener {
            override fun onForegroundServiceStartNotAllowedException() {
                android.util.Log.w("reproductor", "Android no deja mostrar la notificación desde segundo plano: sigue sin ella")
            }
        })
        val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
            PendingIntent.getActivity(this, 0, it.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }
        session = MediaSession.Builder(this, player)
            .setBitmapLoader(Playback.artwork(this))
            .also { b -> open?.let { b.setSessionActivity(it) } }
            .build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = session

    override fun onTaskRemoved(rootIntent: Intent?) {
        val player = session?.player
        if (player == null || !player.playWhenReady || player.mediaItemCount == 0) {
            stopSelf()
        }
    }

    override fun onDestroy() {
        session?.release()
        session = null
        Playback.drop()
        super.onDestroy()
    }
}
