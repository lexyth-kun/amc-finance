package id.web.amc.companion

import java.security.MessageDigest
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

object Crypto {
    /** HMAC-SHA256(timestamp + "." + rawBody, secret), heksadesimal huruf kecil. */
    fun sign(timestampMs: Long, rawBody: String, secret: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(secret.toByteArray(Charsets.UTF_8), "HmacSHA256"))
        return hex(mac.doFinal("$timestampMs.$rawBody".toByteArray(Charsets.UTF_8)))
    }

    fun sha256(text: String): String = hex(MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8)))

    private fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }
}
