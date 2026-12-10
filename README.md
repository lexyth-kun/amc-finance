# AMC — Financial Tracker PWA

Aplikasi pencatat keuangan, kartu kredit/debit dunia, tagihan, cicilan, anggaran harian, portofolio investasi, dan kekayaan bersih (*Net Worth*) berbasis **Progressive Web App (PWA)** dengan **Database Per Akun & Sinkronisasi Otomatis**.

- **Palet Warna**: Putih bersih, Biru Muda (`#dff4ff`), Cyan (`#06b6d4` / `#22d3ee`), & Sky Blue (`#0ea5e9` / `#38bdf8`), dipadukan warna semantik asli **Hijau** (Surplus/Pemasukan), **Merah** (Tagihan/Pengeluaran/Utang), dan **Kuning** (Piutang/Peringatan).
- **Navbar Finansial & Ikon SVG + Animasi Manga/Comic Style**:
  - Bottom Navigation Bar bergaya aplikasi finansial (mobile 5-slot & desktop floating dock) dengan **tombol tengah Scan Struk** menonjol (`SvgScanReceipt`), pintasan **Chat Catat AI**, dan seluruh ikon menggunakan SVG kustom.
  - Efek animasi **Manga / Comic Style** di setiap tombol (tactile comic hard-shadow, hover sheen, squash-and-snap press, click impact burst SVG), **Toggle** (squash-stretch thumb + comic pop rays SVG + halftone track), panel modal, stempel konfirmasi, dan notifikasi toast.
- **Foto / Scan Struk Otomatis (`/scan`)**: Kamera live, unggah galeri, atau coba struk contoh dengan OCR asli di browser (`tesseract.js`), pre-processing kontras struk thermal, auto-deteksi merchant, rincian item, pajak/diskon, kategori & kartu, serta opsi simpan gabung atau pisah per item.
- **Chat Catat Transaksi (`/chat`)**: Ketik santai Bahasa Indonesia/Inggris (mendukung singkatan `28rb`, `1.5jt`, `gocap`, `ceban`, multi-transaksi dalam 1 pesan, dikte suara, tanya ringkasan bulan ini, hingga kirim foto struk di chat) + toggle Auto-Simpan & Batalkan.
- **64 Desain Kartu Asli Bank Dunia (`public/card-art/*.webp`)**: Menampilkan artwork kartu depan resmi original dari BCA (11 kartu), Mandiri (5 kartu), BNI (4 kartu), BRI (4 kartu), CIMB Niaga, Danamon Amex, UOB, Permata, Bank Mega, Jenius, Maybank, American Express (8 kartu), Chase, Citi, Apple Card, DBS, OCBC, HSBC, Standard Chartered, dan Revolut.
- **Database Per Akun & Sinkronisasi (`functions/api/[[route]].ts` & `src/lib/sync.ts`)**:
  - Registrasi & Login akun dengan password hashing `PBKDF2-SHA256`.
  - Penyimpanan database terisolasi per akun (`vaults`), sinkronisasi otomatis latar belakang + tombol **Sinkronkan Sekarang**, manajemen sesi perangkat aktif (`/settings/sessions`), dan berbagi database rumah tangga dengan **Kode Pasangan** (`/settings/partner`).
  - Mendukung **Cloudflare D1 SQLite (`env.DB`)**, **Cloudflare KV (`env.AMC_KV`)**, server pengembangan lokal (`.data/amc-accounts-db.json`), serta fallback **IndexedDB** terisolasi saat offline.
- **Model Bisnis**: Gratis seluruh fitur Premium selama masa percobaan awal (**Early Access**), dan siap dialihkan ke model **Sekali Bayar Seumur Hidup (AMC Lifetime)** lewat satu konstanta di `src/lib/plan.ts`.

---

## Mengaktifkan Database Cloud Lintas Perangkat (Cloudflare D1 Gratis)

Backend API Cloudflare Pages Functions sudah tersedia langsung di `functions/api/[[route]].ts` dan otomatis membuat tabel SQLite (`users`, `sessions`, `vaults`) saat pertama kali diakses.

1. Buka **Cloudflare Dashboard** → **Storage & Databases** → **D1 SQL Database** → klik **Create Database** → beri nama `amc-db`.
2. Salin `database_id` (UUID) yang muncul, lalu tambahkan 4 baris berikut ke `wrangler.toml`:
   ```toml
   [[d1_databases]]
   binding = "DB"
   database_name = "amc-db"
   database_id = "MASUKKAN-UUID-DATABASE-D1-ANDA"
   ```
3. Commit & push ke `main` — seluruh akun & sinkronisasi lintas HP/laptop langsung tersimpan di Cloudflare D1 SQLite Anda!

---

## Mengubah Mode Early Access ke Sekali Bayar Seumur Hidup (Lifetime)

Buka `src/lib/plan.ts`:
```ts
export const EARLY_ACCESS = true; // Ubah ke false saat masa percobaan gratis berakhir
export const LIFETIME_PRICE_IDR = 149_000; // Sesuaikan harga sekali bayar seumur hidup
```

---

## Menjalankan Secara Lokal

```bash
npm install
npm run dev      # Menjalankan server development + API database lokal (.data/amc-accounts-db.json)
npm run build    # Build produksi + PWA Service Worker ke folder dist/
```
