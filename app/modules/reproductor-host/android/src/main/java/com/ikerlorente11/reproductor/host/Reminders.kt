package com.ikerlorente11.reproductor.host

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

/**
 * Notifications the page sets for a day and time (`/host/remind`): «Tu banda sonora 2026 ya está aquí», in December.
 * Kept in the preferences and set again when the phone starts (alarms do not survive it): the app need not be open.
 * Touching one opens the app with its `link` (`reproductor://…`), which App.tsx hands to the page.
 *
 * `{ id, at (ms since 1970), title, text, link }` sets one (the same `id` again: replaced); `DELETE ?id=` takes it away.
 * One whose time went by while the phone was off shows when it starts (up to a week late; older ones are dropped).
 */
object Reminders {
    private const val PREFS = "reproductor.reminders"
    private const val CHANNEL = "reproductor.avisos"
    private const val LATE = 7 * 86_400_000L
    private const val EXTRA_ID = "id"

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private fun kept(context: Context): JSONObject = try { JSONObject(prefs(context).getString("all", "{}")!!) } catch (_: Exception) { JSONObject() }
    private fun keep(context: Context, all: JSONObject) = prefs(context).edit().putString("all", all.toString()).apply()

    /** The notifications are allowed (Android 13 and on asks; App.tsx asks for it, the page says when). */
    fun allowed(context: Context): Boolean =
        (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) &&
            NotificationManagerCompat.from(context).areNotificationsEnabled()

    @Synchronized
    fun set(context: Context, body: JSONObject) {
        val id = body.optString("id").takeIf { it.isNotBlank() } ?: throw IllegalArgumentException("Falta el id del aviso")
        val at = body.optLong("at", 0)
        require(at > 0) { "Falta cuándo avisar" }
        require(body.optString("title").isNotBlank()) { "Falta el título del aviso" }
        val all = kept(context)
        all.put(id, JSONObject().put("id", id).put("at", at).put("title", body.optString("title")).put("text", body.optString("text"))
            .put("link", body.optString("link")))
        keep(context, all)
        schedule(context, id, at)
    }

    @Synchronized
    fun cancel(context: Context, id: String) {
        val all = kept(context)
        all.remove(id)
        keep(context, all)
        alarms(context).cancel(alarmIntent(context, id))
    }

    fun list(context: Context): JSONArray = JSONArray().also { out -> kept(context).let { all -> all.keys().forEach { out.put(all.getJSONObject(it)) } } }

    /** The phone started (or the app was updated): every alarm again; those past, shown now. */
    @Synchronized
    fun restore(context: Context) {
        val all = kept(context)
        for (id in all.keys().asSequence().toList()) schedule(context, id, all.getJSONObject(id).optLong("at"))
    }

    private fun alarms(context: Context) = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    private fun alarmIntent(context: Context, id: String): PendingIntent =
        PendingIntent.getBroadcast(context, id.hashCode(), Intent(context, ReminderReceiver::class.java).putExtra(EXTRA_ID, id),
                                   PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    private fun schedule(context: Context, id: String, at: Long) {
        if (at <= System.currentTimeMillis()) { show(context, id); return }
        // not exact (it needs no permission): a notification some minutes late is fine
        alarms(context).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, alarmIntent(context, id))
    }

    /** Shows it (once: it goes from those kept), unless its time went by long ago. */
    @Synchronized
    fun show(context: Context, id: String) {
        val all = kept(context)
        val r = all.optJSONObject(id) ?: return
        all.remove(id)
        keep(context, all)
        if (System.currentTimeMillis() - r.optLong("at") > LATE || !allowed(context)) return
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(CHANNEL) == null) {
            manager.createNotificationChannel(NotificationChannel(CHANNEL, "Avisos", NotificationManager.IMPORTANCE_DEFAULT)
                .apply { description = "Novedades de El Reproductor, como tu banda sonora del año" })
        }
        val open = context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
            r.optString("link").takeIf { it.isNotBlank() }?.let { action = Intent.ACTION_VIEW; data = Uri.parse(it) }
            addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.reproductor_widget_play)
            .setColor(0xFF1FB866.toInt())
            .setContentTitle(r.optString("title"))
            .setContentText(r.optString("text"))
            .setStyle(NotificationCompat.BigTextStyle().bigText(r.optString("text")))
            .setAutoCancel(true)
            .apply { if (open != null) setContentIntent(PendingIntent.getActivity(context, id.hashCode(), open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)) }
            .build()
        try { NotificationManagerCompat.from(context).notify(id.hashCode(), notification) } catch (_: SecurityException) {}
    }

    internal const val EXTRA = EXTRA_ID
}

/** An alarm of Reminders went off, or the phone started (or the app was updated): its alarms again. */
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> Reminders.restore(context)
            else -> intent.getStringExtra(Reminders.EXTRA)?.let { Reminders.show(context, it) }
        }
    }
}
