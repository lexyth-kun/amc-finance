package id.web.amc.companion

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CompanionTest {
    private val secret = "0123456789abcdef".repeat(4)

    @Test fun `OTP dan PIN ditolak di HP`() {
        listOf(
            "Kode OTP kamu 123456. Jangan berikan ke siapa pun.",
            "JANGAN BERIKAN PIN ANDA kepada siapa pun",
            "Kode verifikasi: 8841",
            "Kode kamu 482913",
            "Your verification code is 991823",
            "O\u200BTP Anda 112233",
            "CVV kartu kamu berubah",
        ).forEach { assertTrue(it, SensitiveFilter.isSensitive("Bank", it)) }
    }

    @Test fun `notifikasi transaksi biasa lolos`() {
        listOf(
            "Kamu membayar Rp35.000 ke Warung Sederhana",
            "Transfer Rp100.000 ke GOPAY berhasil. Kode transaksi 88231122",
            "Saldo GoPay bertambah Rp100.000 dari BCA",
            "Belanja di PINKY SHOP Rp50.000 berhasil",
        ).forEach { assertFalse(it, SensitiveFilter.isSensitive("Bank", it)) }
    }

    @Test fun `tanda tangan sama dengan server`() {
        // Dibandingkan dengan: createHmac('sha256', 'rahasia').update('1700000000000.{"a":1}')
        assertEquals("ce11c258e3d1291947d63b9d4bec90902fe4504cace5c13c039474d01fa8f401", Crypto.sign(1700000000000, "{\"a\":1}", "rahasia"))
    }

    @Test fun `konfigurasi QR dibaca dan alamat mencurigakan ditolak`() {
        val ok = SetupConfig.parse("amc-companion://setup?url=https%3A%2F%2Futuh.amc.web.id&id=hp-ab12cd34ef56&secret=$secret", false)
        assertEquals(SetupConfig("https://utuh.amc.web.id", "hp-ab12cd34ef56", secret), ok)
        assertNull(SetupConfig.parse("https://utuh.amc.web.id", false))
        assertNull(SetupConfig.of("http://utuh.amc.web.id", "hp-ab12", secret, false))
        assertNull(SetupConfig.of("https://utuh.amc.web.id@jahat.example", "hp-ab12", secret, false))
        assertNull(SetupConfig.of("https://utuh.amc.web.id/jalur", "hp-ab12", secret, false))
        assertNull(SetupConfig.of("https://utuh.amc.web.id", "hp-ab12", "pendek", false))
        assertNotNull(SetupConfig.of("https://utuh.amc.web.id/", "hp-ab12", secret, false))
    }

    @Test fun `jawaban server dipilah dengan benar`() {
        assertTrue(Api.classify(200, "{\"ok\":true}") is Reply.Ok)
        assertTrue(Api.classify(200, "<html>Login Wi-Fi</html>") is Reply.Retry)
        assertTrue(Api.classify(302, "") is Reply.Retry)
        assertTrue(Api.classify(503, "") is Reply.Retry)
        assertTrue(Api.classify(429, "{\"error\":\"x\",\"code\":\"RATE_LIMITED\"}") is Reply.Retry)
        assertTrue(Api.classify(401, "{\"error\":\"x\",\"code\":\"BAD_SIGNATURE\"}") is Reply.Denied)
        assertTrue(Api.classify(401, "{\"error\":\"x\",\"code\":\"STALE_TIMESTAMP\"}") is Reply.Retry)
        assertTrue(Api.classify(400, "{\"error\":\"x\",\"code\":\"EMPTY\"}") is Reply.Rejected)
    }
}
