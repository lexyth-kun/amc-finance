package id.web.amc.companion

import java.net.URI
import java.net.URLDecoder

/** Konfigurasi dari halaman Auto-Catat Notifikasi di web. */
data class SetupConfig(val url: String, val deviceId: String, val secret: String) {
    companion object {
        /** Membaca `amc-companion://setup?url=…&id=…&secret=…`; null bila bukan konfigurasi yang sah. */
        fun parse(text: String, allowHttp: Boolean): SetupConfig? {
            val raw = text.trim()
            if (!raw.startsWith("amc-companion://setup?")) return null
            val query = raw.substringAfter('?').split('&').mapNotNull {
                val i = it.indexOf('=')
                if (i <= 0) null else it.substring(0, i) to runCatching { URLDecoder.decode(it.substring(i + 1), "UTF-8") }.getOrDefault("")
            }.toMap()
            return of(query["url"].orEmpty(), query["id"].orEmpty(), query["secret"].orEmpty(), allowHttp)
        }

        fun of(url: String, deviceId: String, secret: String, allowHttp: Boolean): SetupConfig? {
            val uri = runCatching { URI(url.trim().trimEnd('/')) }.getOrNull() ?: return null
            val schemeOk = uri.scheme == "https" || (allowHttp && uri.scheme == "http")
            // Hanya alamat dasar: tanpa user:pass@, jalur, atau query yang bisa mengalihkan kiriman.
            if (!schemeOk || uri.host.isNullOrBlank() || uri.userInfo != null || !uri.path.isNullOrEmpty() || uri.query != null) return null
            val id = deviceId.trim()
            val key = secret.trim()
            if (!Regex("[A-Za-z0-9_-]{4,64}").matches(id) || key.length < 32) return null
            return SetupConfig(uri.toString(), id, key)
        }
    }
}
