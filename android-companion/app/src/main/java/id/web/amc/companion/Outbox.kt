package id.web.amc.companion

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

/** Antrean offline. Baris dihapus segera setelah server menerimanya. */
class Outbox private constructor(context: Context) : SQLiteOpenHelper(context.applicationContext, "outbox.db", null, 1) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE queue (id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL, created_at INTEGER NOT NULL)")
        // Sidik jari (hash) notifikasi yang sudah diproses, tanpa isi teksnya.
        db.execSQL("CREATE TABLE seen (hash TEXT PRIMARY KEY, at INTEGER NOT NULL)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

    /** Masukkan ke antrean; false bila notifikasi yang sama sudah pernah diproses. */
    fun add(hash: String, body: String): Boolean {
        val db = writableDatabase
        val now = System.currentTimeMillis()
        db.beginTransaction()
        try {
            val isNew = db.insertWithOnConflict(
                "seen", null, ContentValues().apply { put("hash", hash); put("at", now) }, SQLiteDatabase.CONFLICT_IGNORE,
            ) != -1L
            if (isNew) db.insertOrThrow("queue", null, ContentValues().apply { put("body", body); put("created_at", now) })
            db.setTransactionSuccessful()
            return isNew
        } finally {
            db.endTransaction()
        }
    }

    fun size(): Int = readableDatabase.rawQuery("SELECT COUNT(*) FROM queue", null).use { if (it.moveToFirst()) it.getInt(0) else 0 }

    private fun next(): Pair<Long, String>? =
        readableDatabase.rawQuery("SELECT id, body FROM queue ORDER BY id LIMIT 1", null).use { if (it.moveToFirst()) it.getLong(0) to it.getString(1) else null }

    private fun remove(id: Long) = writableDatabase.delete("queue", "id = ?", arrayOf(id.toString()))

    fun wipe() {
        writableDatabase.delete("queue", null, null)
        writableDatabase.delete("seen", null, null)
    }

    private fun purge() {
        val limit = (System.currentTimeMillis() - MAX_AGE_MS).toString()
        writableDatabase.delete("queue", "created_at < ?", arrayOf(limit))
        writableDatabase.delete("seen", "at < ?", arrayOf(limit))
    }

    /** Kirim antrean dari yang paling lama. True bila antrean sudah kosong. */
    @Synchronized
    fun flush(store: Store): Boolean {
        val config = store.config() ?: return true
        purge()
        while (true) {
            val (id, body) = next() ?: return true
            when (val r = Api.post(config, "notification", body)) {
                is Reply.Ok -> {
                    remove(id)
                    val now = System.currentTimeMillis()
                    store.lastOk = now
                    store.lastSent = now
                    store.error = null
                }
                is Reply.Rejected -> {
                    remove(id)
                    store.error = r.message
                }
                is Reply.Denied -> {
                    store.error = r.message
                    return false
                }
                is Reply.Retry -> {
                    store.error = r.message
                    return false
                }
            }
        }
    }

    companion object {
        private const val MAX_AGE_MS = 7L * 24 * 3600 * 1000

        @Volatile
        private var instance: Outbox? = null
        fun get(context: Context): Outbox = instance ?: synchronized(this) { instance ?: Outbox(context).also { instance = it } }
    }
}
