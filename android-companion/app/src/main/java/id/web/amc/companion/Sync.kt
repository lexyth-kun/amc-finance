package id.web.amc.companion

import android.content.ComponentName
import android.content.Context
import android.os.BatteryManager
import android.service.notification.NotificationListenerService
import androidx.core.app.NotificationManagerCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

object Sync {
    /** Satu jalur untuk semua kerja jaringan & database, di luar thread tampilan. */
    val io = Executors.newSingleThreadExecutor()

    private val online = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    /** Kirim sekarang; bila gagal, WorkManager mencoba lagi dengan jeda yang terus membesar (30 dtk, 1 mnt, 2 mnt, …). */
    fun flushSoon(context: Context) {
        val app = context.applicationContext
        io.execute { if (!Outbox.get(app).flush(Store(app))) retryLater(app) }
    }

    fun retryLater(context: Context) {
        WorkManager.getInstance(context).enqueueUniqueWork(
            "flush", ExistingWorkPolicy.KEEP,
            OneTimeWorkRequestBuilder<FlushWorker>().setConstraints(online).setInitialDelay(30, TimeUnit.SECONDS)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS).build(),
        )
    }

    fun startHeartbeat(context: Context) {
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            "heartbeat", ExistingPeriodicWorkPolicy.UPDATE,
            PeriodicWorkRequestBuilder<HeartbeatWorker>(15, TimeUnit.MINUTES).setConstraints(online).build(),
        )
    }

    fun stop(context: Context) {
        WorkManager.getInstance(context).cancelAllWork()
    }

    /** Kabari server bahwa HP ini hidup, dan ambil daftar aplikasi yang diaktifkan. */
    fun heartbeat(context: Context): Reply {
        val store = Store(context)
        val config = store.config() ?: return Reply.Denied("HP belum disambungkan.")
        val battery = context.getSystemService(BatteryManager::class.java)
        val body = JSONObject()
            .put("battery_level", battery.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY))
            .put("charging", battery.isCharging)
            .put("app_version", BuildConfig.VERSION_NAME)
        val reply = Api.post(config, "heartbeat", body.toString())
        apply(store, reply)
        return reply
    }

    /** Nyalakan/matikan sebuah aplikasi, atau tambahkan aplikasi baru ke daftar. */
    fun setRule(context: Context, body: JSONObject): Reply {
        val store = Store(context)
        val config = store.config() ?: return Reply.Denied("HP belum disambungkan.")
        val reply = Api.post(config, "rule", body.toString())
        apply(store, reply)
        return reply
    }

    private fun apply(store: Store, reply: Reply) {
        when (reply) {
            is Reply.Ok -> {
                reply.json.optJSONArray("providers")?.let(store::saveProviders)
                if (reply.json.has("label")) store.label = reply.json.optString("label")
                store.lastOk = System.currentTimeMillis()
                store.error = null
            }
            is Reply.Retry -> store.error = reply.message
            is Reply.Denied -> store.error = reply.message
            is Reply.Rejected -> Unit
        }
    }

    fun hasNotificationAccess(context: Context): Boolean = context.packageName in NotificationManagerCompat.getEnabledListenerPackages(context)

    /** Beberapa HP memutus listener diam-diam; minta sistem menyambungkannya lagi. */
    fun rebindListener(context: Context) {
        if (hasNotificationAccess(context)) runCatching { NotificationListenerService.requestRebind(ComponentName(context, NotifListener::class.java)) }
    }
}

class FlushWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        if (Outbox.get(applicationContext).flush(Store(applicationContext))) Result.success() else Result.retry()
    }
}

class HeartbeatWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        Sync.rebindListener(applicationContext)
        val reply = Sync.heartbeat(applicationContext)
        if (reply is Reply.Ok && !Outbox.get(applicationContext).flush(Store(applicationContext))) Sync.retryLater(applicationContext)
        // Detak berikutnya tetap jalan 15 menit lagi apa pun hasilnya.
        Result.success()
    }
}
