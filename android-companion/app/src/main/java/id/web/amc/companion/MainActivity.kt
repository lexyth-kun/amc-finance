package id.web.amc.companion

import android.content.ClipboardManager
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.text.InputType
import android.text.format.DateUtils
import android.view.Gravity
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.SwitchCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import org.json.JSONObject

class MainActivity : AppCompatActivity() {
    private val ui by lazy { Ui(this) }
    private val store by lazy { Store(this) }
    private lateinit var content: LinearLayout
    private var testResult: Pair<Boolean, String>? = null
    private var busy = false
    private val onStoreChange = SharedPreferences.OnSharedPreferenceChangeListener { _, _ -> runOnUiThread(::render) }

    private val scanner = registerForActivityResult(ScanContract()) { result ->
        result.contents?.let(::applySetupText)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        content = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        val scroll = ScrollView(this).apply { addView(content, MATCH_PARENT, WRAP_CONTENT); isFillViewport = true; clipToPadding = false }
        ViewCompat.setOnApplyWindowInsetsListener(scroll) { v, insets ->
            val b = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime() or WindowInsetsCompat.Type.displayCutout())
            v.setPadding(b.left + ui.dp(16), b.top + ui.dp(12), b.right + ui.dp(16), b.bottom + ui.dp(24))
            WindowInsetsCompat.CONSUMED
        }
        setContentView(scroll)
        if (savedInstanceState == null) handleLink(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleLink(intent)
    }

    override fun onResume() {
        super.onResume()
        store.onChange(onStoreChange)
        render()
        if (store.config() != null) {
            Sync.io.execute { Sync.heartbeat(this) }
            Sync.flushSoon(this)
            Sync.rebindListener(this)
        }
    }

    override fun onPause() {
        store.offChange(onStoreChange)
        super.onPause()
    }

    /* ---------------- Menyambungkan ---------------- */

    private fun handleLink(intent: Intent?) {
        val data = intent?.takeIf { it.action == Intent.ACTION_VIEW }?.dataString ?: return
        intent.data = null
        applySetupText(data)
    }

    private fun applySetupText(text: String) {
        val c = SetupConfig.parse(text, BuildConfig.DEBUG)
        if (c == null) toast("Ini bukan QR konfigurasi AMC. Ambil dari halaman Auto-Catat Notifikasi di web.") else confirmConnect(c)
    }

    /** Tautan bisa dibuka dari aplikasi mana pun, jadi alamat server selalu diperlihatkan dulu. */
    private fun confirmConnect(c: SetupConfig) {
        AlertDialog.Builder(this)
            .setTitle("Sambungkan ke server ini?")
            .setMessage("${Uri.parse(c.url).host}\n\nNotifikasi dari aplikasi yang kamu aktifkan akan dikirim ke alamat ini. Lanjutkan hanya bila ini situs AMC milikmu.")
            .setPositiveButton("Sambungkan") { _, _ -> connect(c) }
            .setNegativeButton("Batal", null)
            .show()
    }

    private fun connect(c: SetupConfig) {
        val changed = store.config()?.deviceId != c.deviceId
        store.saveConfig(c)
        busy = true
        render()
        Sync.io.execute {
            if (changed) Outbox.get(this).wipe()
            val reply = Sync.heartbeat(this)
            Sync.startHeartbeat(this)
            runOnUiThread {
                busy = false
                render()
                toast(if (reply is Reply.Ok) "HP tersambung" else messageOf(reply))
            }
        }
    }

    private fun manualForm() {
        fun field(hintText: String, value: String = "", secret: Boolean = false) = EditText(this).apply {
            hint = hintText
            setText(value)
            isSingleLine = true
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS or
                if (secret) InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD else InputType.TYPE_TEXT_VARIATION_URI
        }
        val url = field("URL Server", store.config()?.url ?: "https://")
        val id = field("Device ID", store.config()?.deviceId ?: "")
        val secret = field("Secret", secret = true)
        val form = ui.column(url, id, secret).apply { setPadding(ui.dp(22), ui.dp(8), ui.dp(22), 0) }
        val dialog = AlertDialog.Builder(this).setTitle("Isi konfigurasi").setView(form)
            .setPositiveButton("Sambungkan", null)
            .setNeutralButton("Tempel", null)
            .setNegativeButton("Batal", null)
            .create()
        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val c = SetupConfig.of(url.text.toString(), id.text.toString(), secret.text.toString(), BuildConfig.DEBUG)
                if (c == null) toast("Periksa lagi. URL harus diawali https:// dan Secret disalin utuh.") else { dialog.dismiss(); connect(c) }
            }
            dialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener {
                val clip = getSystemService(ClipboardManager::class.java).primaryClip?.getItemAt(0)?.coerceToText(this)?.toString().orEmpty()
                val c = SetupConfig.parse(clip, BuildConfig.DEBUG)
                if (c == null) toast("Belum ada konfigurasi AMC di papan klip.") else { url.setText(c.url); id.setText(c.deviceId); secret.setText(c.secret) }
            }
        }
        dialog.show()
    }

    /* ---------------- Tampilan ---------------- */

    private fun render() = with(ui) {
        val config = store.config()
        val access = Sync.hasNotificationAccess(this@MainActivity)
        val unrestricted = getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)
        content.removeAllViews()

        content.addView(text("AMC Auto-Catat", 24f, bold = true))
        content.addView(text("Mencatat transaksi dari notifikasi bank dan e-wallet.", 14f, R.color.muted).margins(top = 2, bottom = 14))
        content.addView(statusCard(config, access))

        if (config == null || !access || !unrestricted) {
            content.addView(text("Siapkan HP", 17f, bold = true).margins(top = 22, bottom = 8))
            content.addView(
                card(
                    step(1, "Sambungkan ke akun", "Buka Auto-Catat Notifikasi di web, buat konfigurasi, lalu scan QR-nya.", config != null, "Scan QR", ::scan, "Isi manual", ::manualForm),
                    step(
                        2, "Izinkan Akses Notifikasi",
                        if (Build.VERSION.SDK_INT >= 33) "Bila tertulis \"Setelan dibatasi\", buka Info aplikasi › menu ⋮ › Izinkan setelan terbatas, lalu ulangi." else "Pilih AMC Auto-Catat di daftar, lalu aktifkan.",
                        access, "Buka izin", { open(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }, "Info aplikasi", ::openAppInfo,
                    ),
                    step(
                        3, "Matikan optimasi baterai", "Supaya tetap berjalan saat layar mati. Di Xiaomi, Oppo, Vivo, dan Realme, aktifkan juga Mulai otomatis.",
                        unrestricted, "Izinkan", { open(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName"))) }, null, null, last = true,
                    ),
                ),
            )
        }

        if (config != null) {
            renderApps()
            content.addView(text("Periksa sambungan", 17f, bold = true).margins(top = 22, bottom = 8))
            val result = testResult
            content.addView(
                card(
                    text("Mengirim contoh notifikasi ke server untuk dibaca. Tidak membuat transaksi.", 14f, R.color.muted),
                    button(if (busy) "Mengirim..." else "Kirim Tes") { if (!busy) sendTest() }.margins(top = 12),
                    *(if (result == null) emptyArray() else arrayOf(text(result.second, 14f, if (result.first) R.color.ok else R.color.bad, bold = true).margins(top = 12))),
                ),
            )
            content.addView(button("Ganti konfigurasi", primary = false, onClick = ::manualForm).margins(top = 22))
            content.addView(button("Putuskan HP ini", primary = false, onClick = ::confirmDisconnect).apply { setTextColor(color(R.color.bad)) }.margins(top = 8))
        }
        content.addView(text("Versi ${BuildConfig.VERSION_NAME}. Notifikasi berisi OTP, PIN, atau kode verifikasi tidak pernah disimpan maupun dikirim.", 12.5f, R.color.muted).margins(top = 18))
    }

    private fun statusCard(config: SetupConfig?, access: Boolean) = with(ui) {
        val err = store.error
        val (title, tone) = when {
            config == null -> "Belum tersambung" to R.color.muted
            !access -> "Perlu Akses Notifikasi" to R.color.warn
            err != null -> "Ada masalah" to R.color.bad
            store.lastOk > 0 -> "Aktif" to R.color.ok
            else -> "Menghubungkan..." to R.color.muted
        }
        val queued = Outbox.get(this@MainActivity).size()
        val lines = mutableListOf(text(title, 20f, tone, bold = true))
        if (config != null) {
            if (err != null) lines += text(err, 14f).margins(top = 4)
            lines += text("${store.label ?: "HP"} · ${Uri.parse(config.url).host}", 14f, R.color.muted).margins(top = 6)
            lines += text("Terakhir tersambung: ${ago(store.lastOk)}", 14f, R.color.muted).margins(top = 2)
            lines += text("Notifikasi terakhir terkirim: ${ago(store.lastSent)}", 14f, R.color.muted).margins(top = 2)
            if (queued > 0) lines += text("$queued notifikasi menunggu dikirim", 14f, R.color.warn, bold = true).margins(top = 6)
        }
        card(*lines.toTypedArray())
    }

    private fun step(
        n: Int, title: String, hint: String, done: Boolean, action: String, onAction: () -> Unit, second: String?, onSecond: (() -> Unit)?, last: Boolean = false,
    ) = with(ui) {
        val badge = text(if (done) "✓" else "$n", 14f, if (done) R.color.ok else R.color.accent, bold = true).apply {
            gravity = Gravity.CENTER
            background = shape(R.color.bg, 16, R.color.line)
            layoutParams = LinearLayout.LayoutParams(dp(32), dp(32))
        }
        val body = column(text(title, 16f, bold = true))
        if (!done) {
            body.addView(text(hint, 14f, R.color.muted).margins(top = 2))
            val buttons = row(button(action, onClick = onAction).apply { layoutParams = LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT) })
            if (second != null && onSecond != null) {
                buttons.addView(button(second, primary = false, onClick = onSecond).apply { layoutParams = LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT) }.margins(left = 8))
            }
            body.addView(buttons.margins(top = 10))
        }
        row(badge, body.weight().margins(left = 12)).apply {
            gravity = if (done) Gravity.CENTER_VERTICAL else Gravity.TOP
            margins(bottom = if (last) 0 else 16)
        }
    }

    private fun renderApps() = with(ui) {
        val providers = store.providers()
        content.addView(text("Aplikasi yang dibaca", 17f, bold = true).margins(top = 22, bottom = 2))
        content.addView(text("Notifikasi dari aplikasi lain tidak pernah dibuka.", 14f, R.color.muted).margins(bottom = 8))
        if (providers.isEmpty()) {
            content.addView(card(text("Daftar aplikasi muncul setelah HP tersambung ke server.", 14f, R.color.muted)))
            return@with
        }
        val (installed, missing) = providers.partition { p -> p.packages.any(::isInstalled) }
        val list = card().apply { setPadding(dp(16), dp(6), dp(10), dp(6)) }
        if (installed.isEmpty()) list.addView(text("Belum ada bank atau e-wallet dari daftar ini yang terpasang di HP.", 14f, R.color.muted).margins(top = 8, bottom = 8))
        installed.forEach { p ->
            val toggle = SwitchCompat(this@MainActivity).apply {
                isChecked = p.enabled
                contentDescription = "Baca notifikasi ${p.name}"
                minHeight = dp(48)
                setOnCheckedChangeListener { v, on ->
                    v.isEnabled = false
                    changeRule(JSONObject().put("provider_key", p.key).put("enabled", on))
                }
            }
            list.addView(row(text(p.name, 15.5f).weight(), toggle))
        }
        content.addView(list)
        if (installed.any { !it.enabled }) {
            content.addView(button("Aktifkan semua yang terpasang", primary = false) {
                changeRule(*installed.filter { !it.enabled }.map { JSONObject().put("provider_key", it.key).put("enabled", true) }.toTypedArray())
            }.margins(top = 8))
        }
        content.addView(button("Tambah aplikasi lain", primary = false, onClick = ::pickApp).margins(top = 8))
        if (missing.isNotEmpty()) {
            content.addView(text("Belum terpasang di HP ini: ${missing.joinToString { it.name }}.", 13f, R.color.muted).margins(top = 10))
        }
    }

    /* ---------------- Tindakan ---------------- */

    private fun scan() = scanner.launch(
        ScanOptions().setDesiredBarcodeFormats(ScanOptions.QR_CODE).setPrompt("Arahkan ke QR di halaman Auto-Catat Notifikasi").setBeepEnabled(false).setOrientationLocked(true),
    )

    private fun changeRule(vararg changes: JSONObject) {
        Sync.io.execute {
            val failed = changes.map { Sync.setRule(this, it) }.firstOrNull { it !is Reply.Ok }
            runOnUiThread {
                render()
                if (failed != null) toast(messageOf(failed))
            }
        }
    }

    private fun pickApp() {
        val known = store.providers().flatMap { it.packages }.toSet() + packageName
        val apps = packageManager.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
            .map { it.activityInfo.packageName to it.loadLabel(packageManager).toString() }
            .distinctBy { it.first }.filter { it.first !in known }.sortedBy { it.second.lowercase() }
        AlertDialog.Builder(this).setTitle("Pilih aplikasi")
            .setItems(apps.map { it.second }.toTypedArray()) { _, i ->
                val (pkg, name) = apps[i]
                AlertDialog.Builder(this).setTitle("Tambahkan $name?")
                    .setMessage("Semua notifikasi dari $name akan dikirim ke akun AMC-mu dan menunggu di Perlu Konfirmasi. Pilih hanya aplikasi keuangan.")
                    .setPositiveButton("Tambahkan") { _, _ -> changeRule(JSONObject().put("package_name", pkg).put("display_name", name).put("enabled", true)) }
                    .setNegativeButton("Batal", null).show()
            }
            .setNegativeButton("Batal", null).show()
    }

    private fun sendTest() {
        val config = store.config() ?: return
        busy = true
        testResult = null
        render()
        Sync.io.execute {
            val beat = Sync.heartbeat(this)
            val reply = if (beat !is Reply.Ok) beat else Api.post(
                config, "notification",
                JSONObject().put("package_name", "com.gojek.gopay").put("title", "Pembayaran berhasil").put("body", "Kamu membayar Rp1.000 ke Tes AMC")
                    .put("notif_key", "tes").put("posted_at", System.currentTimeMillis()).put("tz_offset_min", 420).put("dry_run", true).toString(),
            )
            runOnUiThread {
                busy = false
                testResult = if (reply is Reply.Ok) true to "Berhasil. Server membaca contoh sebagai pengeluaran Rp1.000." else false to messageOf(reply)
                render()
            }
        }
    }

    private fun confirmDisconnect() {
        AlertDialog.Builder(this).setTitle("Putuskan HP ini?")
            .setMessage("Notifikasi berhenti dicatat dan antrean di HP dihapus. Transaksi yang sudah tercatat tetap ada.")
            .setPositiveButton("Putuskan") { _, _ ->
                Sync.stop(this)
                store.clear()
                testResult = null
                Sync.io.execute { Outbox.get(this).wipe(); runOnUiThread(::render) }
            }
            .setNegativeButton("Batal", null).show()
    }

    private fun openAppInfo() = open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))

    private fun open(intent: Intent) {
        runCatching { startActivity(intent) }.onFailure { toast("Halaman ini tidak tersedia. Cari lewat Setelan HP.") }
    }

    private fun isInstalled(pkg: String) = runCatching { packageManager.getPackageInfo(pkg, 0) }.isSuccess

    private fun messageOf(r: Reply) = when (r) {
        is Reply.Ok -> "Berhasil"
        is Reply.Retry -> r.message
        is Reply.Denied -> r.message
        is Reply.Rejected -> r.message
    }

    private fun ago(at: Long): String =
        if (at <= 0) "belum pernah" else if (System.currentTimeMillis() - at < 60_000) "baru saja" else DateUtils.getRelativeTimeSpanString(at).toString()

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_LONG).show()
}
