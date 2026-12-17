# AMC Auto-Catat (aplikasi pendamping Android)

Membaca notifikasi bank & e-wallet yang kamu aktifkan, lalu mengirimnya (ditandatangani HMAC-SHA256) ke
`/api/v1/ingest/notification`. Notifikasi berisi OTP, PIN, CVV, atau kode verifikasi dibuang di HP.

- Event-driven (`NotificationListenerService.onNotificationPosted`), bukan polling.
- Ringkasan grup, notifikasi menetap, dan bilah progres dilewati.
- Antrean offline SQLite; gagal kirim dicoba ulang oleh WorkManager dengan jeda eksponensial.
- Detak (baterai, versi) tiap 15 menit ke `/api/v1/ingest/heartbeat`, sekaligus mengambil daftar aplikasi aktif.

## Build

```
./gradlew testDebugUnitTest lintDebug assembleRelease
```

GitHub Actions (`.github/workflows/build-android-companion.yml`) menjalankan perintah yang sama di setiap push
dan mengunggah APK sebagai artifact. Supaya APK baru bisa dipasang menimpa yang lama, isi secret
`ANDROID_KEYSTORE_BASE64` dan `ANDROID_KEYSTORE_PASSWORD` (alias kunci `amc`); tanpa itu APK ditandatangani kunci debug.
