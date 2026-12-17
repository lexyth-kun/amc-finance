package id.web.amc.companion

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.core.content.edit
import org.json.JSONArray
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

data class Provider(val key: String, val name: String, val packages: List<String>, val enabled: Boolean)

/** Pengaturan dan status terakhir. Secret dienkripsi dengan kunci Android Keystore milik HP ini. */
class Store(context: Context) {
    private val prefs: SharedPreferences = context.applicationContext.getSharedPreferences("amc", Context.MODE_PRIVATE)

    fun config(): SetupConfig? {
        val url = prefs.getString("url", null) ?: return null
        val id = prefs.getString("device", null) ?: return null
        val secret = prefs.getString("secret", null)?.let { runCatching { decrypt(it) }.getOrNull() } ?: return null
        return SetupConfig(url, id, secret)
    }

    fun saveConfig(c: SetupConfig) = prefs.edit {
        putString("url", c.url)
        putString("device", c.deviceId)
        putString("secret", encrypt(c.secret))
        remove("error")
        remove("lastOk")
        remove("providers")
        // Notifikasi dari sebelum HP disambungkan tidak ikut dicatat.
        putLong("readUpTo", System.currentTimeMillis())
    }

    fun clear() = prefs.edit { clear() }

    var label: String?
        get() = prefs.getString("label", null)
        set(v) = prefs.edit { putString("label", v) }

    /** Terakhir kali server menjawab dengan benar. */
    var lastOk: Long
        get() = prefs.getLong("lastOk", 0)
        set(v) = prefs.edit { putLong("lastOk", v) }

    /** Terakhir kali sebuah notifikasi diterima server. */
    var lastSent: Long
        get() = prefs.getLong("lastSent", 0)
        set(v) = prefs.edit { putLong("lastSent", v) }

    /** Waktu muncul notifikasi terakhir yang sudah dilihat listener. Titik mulai saat listener tersambung lagi. */
    var readUpTo: Long
        get() = prefs.getLong("readUpTo", Long.MAX_VALUE)
        set(v) = prefs.edit { putLong("readUpTo", v) }

    /** Masalah terakhir yang perlu diketahui pengguna; null bila lancar. */
    var error: String?
        get() = prefs.getString("error", null)
        set(v) = prefs.edit { putString("error", v) }

    fun providers(): List<Provider> = parseProviders(prefs.getString("providers", null))

    fun saveProviders(json: JSONArray) = prefs.edit { putString("providers", json.toString()) }

    /** Paket yang boleh dibaca. Semua notifikasi di luar daftar ini langsung dilewati. */
    fun enabledPackages(): Set<String> = providers().filter { it.enabled }.flatMap { it.packages }.toSet()

    fun onChange(listener: SharedPreferences.OnSharedPreferenceChangeListener) = prefs.registerOnSharedPreferenceChangeListener(listener)
    fun offChange(listener: SharedPreferences.OnSharedPreferenceChangeListener) = prefs.unregisterOnSharedPreferenceChangeListener(listener)

    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(
                KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build(),
            )
        }.generateKey()
    }

    private fun encrypt(text: String): String {
        val c = Cipher.getInstance(AES).apply { init(Cipher.ENCRYPT_MODE, key()) }
        return Base64.encodeToString(c.iv + c.doFinal(text.toByteArray()), Base64.NO_WRAP)
    }

    private fun decrypt(text: String): String {
        val raw = Base64.decode(text, Base64.NO_WRAP)
        val c = Cipher.getInstance(AES).apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, raw, 0, 12)) }
        return String(c.doFinal(raw, 12, raw.size - 12))
    }

    companion object {
        private const val ALIAS = "amc-secret"
        private const val AES = "AES/GCM/NoPadding"

        fun parseProviders(json: String?): List<Provider> {
            if (json == null) return emptyList()
            val arr = runCatching { JSONArray(json) }.getOrNull() ?: return emptyList()
            return (0 until arr.length()).map { arr.getJSONObject(it) }.map { o ->
                val p = o.getJSONArray("packages")
                Provider(o.getString("key"), o.getString("name"), (0 until p.length()).map { p.getString(it) }, o.getBoolean("enabled"))
            }
        }
    }
}
