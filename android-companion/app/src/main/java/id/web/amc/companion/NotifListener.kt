package id.web.amc.companion

import android.app.Notification
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject
import java.util.TimeZone

/** Dipanggil sistem setiap ada notifikasi (bukan polling). Hanya aplikasi yang diaktifkan pengguna yang dibaca. */
class NotifListener : NotificationListenerService() {
    override fun onListenerConnected() {
        // Notifikasi yang muncul saat listener sempat terputus. Yang sudah pernah diproses dilewati lewat sidik jari.
        val since = Store(this).readUpTo
        runCatching { activeNotifications }.getOrNull()?.filter { it.postTime > since }?.sortedBy { it.postTime }?.forEach(::onNotificationPosted)
        Sync.flushSoon(this)
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val store = Store(this)
        if (store.config() == null) return
        handle(sbn, store)
        if (sbn.postTime > store.readUpTo) store.readUpTo = sbn.postTime
    }

    private fun handle(sbn: StatusBarNotification, store: Store) {
        if (sbn.packageName !in store.enabledPackages()) return
        val n = sbn.notification
        if (shouldSkip(n)) return
        val title = n.extras.text(Notification.EXTRA_TITLE)
        val body = bodyOf(n)
        if (title.isEmpty() && body.isEmpty()) return
        if (SensitiveFilter.isSensitive(title, body)) return

        val payload = JSONObject()
            .put("package_name", sbn.packageName)
            .put("title", title.take(300))
            .put("body", body.take(4000))
            .put("notif_key", sbn.key.take(300))
            .put("posted_at", sbn.postTime)
            .put("tz_offset_min", TimeZone.getDefault().getOffset(sbn.postTime) / 60_000)
            .toString()
        // `when` tidak berubah saat aplikasi sekadar memperbarui notifikasi yang sama.
        val moment = if (n.`when` > 0) n.`when` else sbn.postTime
        val hash = Crypto.sha256("${sbn.key}\n$moment\n$title\n$body")
        val app = applicationContext
        Sync.io.execute {
            val box = Outbox.get(app)
            if (box.add(hash, payload) && !box.flush(Store(app))) Sync.retryLater(app)
        }
    }

    companion object {
        /** Ringkasan grup, notifikasi menetap, dan bilah progres bukan bukti transaksi. */
        fun shouldSkip(n: Notification): Boolean {
            val flags = n.flags
            return flags and Notification.FLAG_GROUP_SUMMARY != 0 ||
                flags and Notification.FLAG_ONGOING_EVENT != 0 ||
                flags and Notification.FLAG_FOREGROUND_SERVICE != 0 ||
                n.category == Notification.CATEGORY_PROGRESS ||
                n.category == Notification.CATEGORY_TRANSPORT ||
                n.extras.getInt(Notification.EXTRA_PROGRESS_MAX, 0) > 0 ||
                n.extras.getBoolean(Notification.EXTRA_PROGRESS_INDETERMINATE, false)
        }

        private fun Bundle.text(key: String): String = getCharSequence(key)?.toString()?.trim().orEmpty()

        /** Teks terlengkap yang tersedia: versi panjang, baris terakhir kotak masuk, atau teks biasa. */
        fun bodyOf(n: Notification): String {
            val big = n.extras.text(Notification.EXTRA_BIG_TEXT)
            val short = n.extras.text(Notification.EXTRA_TEXT)
            if (big.isNotEmpty()) return if (short.isEmpty() || big.contains(short)) big else "$short\n$big"
            if (short.isNotEmpty()) return short
            return n.extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.lastOrNull()?.toString()?.trim().orEmpty()
        }
    }
}
