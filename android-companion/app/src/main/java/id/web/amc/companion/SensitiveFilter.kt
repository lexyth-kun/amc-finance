package id.web.amc.companion

import java.text.Normalizer

/**
 * Penyaring pertama, di HP. Teks berisi OTP, PIN, CVV, atau kode verifikasi dibuang di sini:
 * tidak masuk antrean, tidak ditulis ke penyimpanan, dan tidak dikirim.
 * Polanya sama dengan `src/lib/notif/parser.ts` di server, yang memeriksa sekali lagi.
 */
object SensitiveFilter {
    private val words = Regex(
        """\b(o\.?t\.?p|pin|m-?pin|cvv2?|cvc2?|passcode|password|kata sandi|sandi|kode (?:verifikasi|rahasia|keamanan|otp|akses|masuk|login|aktivasi|konfirmasi|otorisasi|unik|referral otp)|(?:verification|security|access|login|auth\w*|one[- ]time) (?:code|pass\w*)|token (?:transaksi|keamanan|verifikasi)|verifikasi (?:kode|akun|identitas|login))\b""",
        RegexOption.IGNORE_CASE,
    )
    private val codeWithDigits = Regex(
        """\b(?:kode|code)\b(?!\s*(?:ref|trans|trx|booking|pesanan|bayar|pembayaran|qr|toko|merchant|unik transfer|cabang))[^.\d]{0,24}\b\d{4,8}\b""",
        RegexOption.IGNORE_CASE,
    )

    fun isSensitive(vararg parts: String?): Boolean {
        val text = parts.filterNotNull().joinToString(". ") { part ->
            Normalizer.normalize(part, Normalizer.Form.NFKC)
                .replace(Regex("[\u200B-\u200F\u2060\uFEFF]"), "")
                .replace(Regex("\\s+"), " ")
                .trim()
        }
        return words.containsMatchIn(text) || codeWithDigits.containsMatchIn(text)
    }
}
