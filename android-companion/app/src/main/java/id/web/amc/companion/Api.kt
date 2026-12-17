package id.web.amc.companion

import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

sealed interface Reply {
    data class Ok(val json: JSONObject) : Reply

    /** Layak dicoba lagi nanti: tidak ada internet, server sibuk, atau jam HP belum tepat. */
    data class Retry(val message: String) : Reply

    /** Perangkat ditolak: Secret sudah diganti atau HP dijeda dari web. Antrean tetap disimpan. */
    data class Denied(val message: String) : Reply

    /** Kiriman ini sendiri tidak bisa diterima; mengulang tidak akan membantu. */
    data class Rejected(val message: String) : Reply
}

object Api {
    fun post(config: SetupConfig, path: String, body: String): Reply {
        val ts = System.currentTimeMillis()
        val conn = try {
            URL("${config.url}/api/v1/ingest/$path").openConnection() as HttpURLConnection
        } catch (e: IOException) {
            return Reply.Retry("Alamat server tidak bisa dibuka.")
        }
        return try {
            conn.requestMethod = "POST"
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 15_000
            conn.readTimeout = 15_000
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            conn.setRequestProperty("X-AMC-Device-Id", config.deviceId)
            conn.setRequestProperty("X-AMC-Timestamp", ts.toString())
            conn.setRequestProperty("X-AMC-Signature", Crypto.sign(ts, body, config.secret))
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val status = conn.responseCode
            val text = (if (status < 400) conn.inputStream else conn.errorStream)?.use { it.readBytes().toString(Charsets.UTF_8) }.orEmpty()
            classify(status, text)
        } catch (e: IOException) {
            Reply.Retry("Tidak ada koneksi ke server. Dikirim ulang otomatis saat tersambung.")
        } finally {
            conn.disconnect()
        }
    }

    fun classify(status: Int, text: String): Reply {
        val json = runCatching { JSONObject(text) }.getOrNull()
        val message = json?.optString("error").orEmpty()
        val code = json?.optString("code").orEmpty()
        return when {
            status in 200..299 && json?.optBoolean("ok") == true -> Reply.Ok(json)
            code == "STALE_TIMESTAMP" -> Reply.Retry(message)
            status == 401 || status == 403 -> Reply.Denied(message.ifEmpty { "Server menolak HP ini." })
            status == 429 || status >= 500 -> Reply.Retry(message.ifEmpty { "Server sedang sibuk. Dicoba lagi otomatis." })
            // Bukan jawaban API (portal Wi-Fi, halaman HTML): jangan buang antrean.
            json == null -> Reply.Retry("Jawaban server tidak dikenali. Dicoba lagi otomatis.")
            else -> Reply.Rejected(message.ifEmpty { "Kiriman ditolak server." })
        }
    }
}
