# AMC — Financial Tracker PWA

Aplikasi pencatat keuangan, kartu kredit/debit, tagihan, cicilan, anggaran harian, portofolio investasi, dan kekayaan bersih (*Net Worth*) berbasis **Progressive Web App (PWA)** dengan privasi penuh (*offline-first*, tanpa login bank).

- **Tema Terang**: Putih bersih, Sky Blue Muda (`#e0f2fe`), & Sky Blue Gelap (`#075985` / `#0c4a6e`)
- **Tema Gelap**: Dark Navy-Black (`#04080e` / `#0d1621`) dengan aksen Sky Blue (`#38bdf8`)
- **Model Bisnis**: Gratis seluruh fitur Premium selama masa percobaan awal (**Early Access**), dan siap dialihkan ke model **Sekali Bayar Seumur Hidup (AMC Lifetime)** lewat satu konstanta di `src/lib/plan.ts`.

---

## Cara Deploy ke Cloudflare (Sangat Mudah)

Proyek ini sudah dilengkapi `.node-version` (`22`), `public/_redirects`, `public/_headers`, dan `wrangler.jsonc` sehingga mendukung **Cloudflare Pages** maupun **Cloudflare Workers (Static Assets)** tanpa konfigurasi tambahan.

### Opsi A — Deploy Otomatis dari GitHub ke Cloudflare Pages (Direkomendasikan)
1. Buka **Cloudflare Dashboard** → **Compute (Workers & Pages)** → klik **Create**.
2. Pilih tab **Pages** → **Import an existing Git repository** (atau hubungkan GitHub `lexyth-kun/amc-finance`).
3. Isi pengaturan *Build*:
   - **Project name**: `amc-finance`
   - **Production branch**: `main`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. Klik **Save and Deploy**. Setiap kali ada `git push` ke `main`, Cloudflare otomatis mem-build dan memperbarui website/PWA Anda.

### Opsi B — Deploy ke Cloudflare Workers (Static Assets)
1. Buka **Cloudflare Dashboard** → **Workers & Pages** → **Create** → **Import a repository**.
2. Pilih repositori `amc-finance`:
   - **Build command**: `npm run build`
   - **Deploy command**: `npx wrangler deploy`
3. `wrangler.jsonc` otomatis mengarahkan folder `./dist` dengan `not_found_handling: "single-page-application"`.

### Opsi C — Upload Langsung (`dist` ZIP) tanpa Git
Jika ingin langsung upload hasil build jadi:
1. Pilih **Cloudflare Pages** → **Use direct upload**.
2. Upload file `amc-finance-cloudflare-dist.zip` (tersedia di folder Google Drive **AMC_Financial_Tracker**) atau folder `dist/` hasil `npm run build`.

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
npm run dev      # Menjalankan server development
npm run build    # Build produksi + PWA Service Worker ke folder dist/
```
