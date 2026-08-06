# Panduan Deploy — Undian & Bagan Kompetisi Tim

Aplikasi ini terdiri dari:
- **Frontend** (`public/`) — halaman yang dilihat pengunjung & admin
- **Backend API** (`functions/api/`) — Cloudflare Pages Functions (serverless)
- **Database kecil** (`migrations/`) — Cloudflare D1 (SQLite gratis)
- **Data anak** (`public/data/teams.json`) — file terpisah, tidak pernah diubah oleh aplikasi

Dua role:
- **Admin** (login pakai 1 password) → bisa mengocok nama tim, mengisi skor, reset.
- **Viewer** (tanpa login) → hanya bisa melihat undian, klasemen, bagan, semifinal, final, dan animasi juara. Tidak ada kotak input skor yang muncul.

---

## 0. Persiapan

Yang perlu disiapkan sebelum mulai:
1. **Akun Cloudflare** (gratis) — daftar di https://dash.cloudflare.com/sign-up
2. **Node.js** terinstall di komputer (versi 18 ke atas) — cek dengan `node -v`
3. Folder project ini sudah diekstrak ke komputer Anda

Buka terminal / command prompt, masuk ke folder project:
```bash
cd undian-turnamen-tim
```

Install alat CLI Cloudflare (`wrangler`) — cukup sekali:
```bash
npm install
```

Login ke akun Cloudflare dari terminal (akan membuka browser untuk otorisasi):
```bash
npx wrangler login
```

---

## 1. Buat Database D1

D1 adalah database SQLite kecil dan gratis dari Cloudflare. Jalankan:

```bash
npx wrangler d1 create undian-turnamen-db
```

Setelah selesai, muncul output seperti ini:
```
[[d1_databases]]
binding = "DB"
database_name = "undian-turnamen-db"
database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

**Salin `database_id` tersebut**, lalu buka file `wrangler.toml` di project ini, ganti baris:
```toml
database_id = "GANTI_DENGAN_DATABASE_ID_ANDA"
```
dengan `database_id` asli yang baru saja Anda dapatkan.

---

## 2. Jalankan Migrasi Database (buat tabel)

Ini membuat tabel-tabel yang dibutuhkan (hasil undian, skor pertandingan, dll) di database yang baru dibuat.

Untuk database **remote** (yang akan dipakai saat live):
```bash
npx wrangler d1 migrations apply DB --remote
```

Ketik `y` bila diminta konfirmasi.

---

## 3. Buat Project Cloudflare Pages

```bash
npx wrangler pages project create undian-turnamen-tim
```

Ikuti instruksi (pilih production branch, misal `main`).

---

## 4. Set Password Admin & Session Secret (Rahasia)

**Jangan pernah menaruh password ini di file kode.** Simpan sebagai secret di Cloudflare:

```bash
npx wrangler pages secret put ADMIN_PASSWORD --project-name undian-turnamen-tim
```
Anda akan diminta mengetik password admin (misalnya `panitia17agustus`). Ini yang nanti dipakai panitia untuk login.

```bash
npx wrangler pages secret put SESSION_SECRET --project-name undian-turnamen-tim
```
Untuk ini, ketik teks acak yang panjang dan sulit ditebak (misalnya 40 karakter campuran huruf-angka). Ini dipakai untuk menandatangani sesi login, **bukan** password yang diketik siapa pun — cukup isi sekali dan simpan baik-baik, tidak perlu diingat.

Contoh membuat teks acak lewat terminal (opsional):
```bash
# Mac/Linux:
openssl rand -hex 32
```
Salin hasilnya sebagai SESSION_SECRET.

---

## 5. Hubungkan Database D1 ke Project Pages

Cloudflare Pages perlu tahu project ini memakai database yang tadi dibuat. Cara termudah adalah lewat Dashboard:

1. Buka https://dash.cloudflare.com
2. Pilih **Workers & Pages** → pilih project `undian-turnamen-tim`
3. Masuk ke tab **Settings** → **Functions** → **D1 database bindings**
4. Klik **Add binding**:
   - Variable name: `DB`
   - D1 database: pilih `undian-turnamen-db`
5. Simpan.

---

## 6. Deploy!

Dari terminal, di folder project:

```bash
npx wrangler pages deploy public --project-name undian-turnamen-tim
```

Setelah selesai, Anda akan mendapat URL seperti:
```
https://undian-turnamen-tim.pages.dev
```

Buka URL itu — aplikasi sudah live! Semua pengunjung yang membuka link ini otomatis jadi **viewer** (lihat saja). Panitia klik tombol **"Masuk sebagai Admin"** di pojok kanan atas dan masukkan password yang diset di Langkah 4.

---

## 7. (Opsional) Custom Domain

Kalau ingin pakai domain sendiri (misal `undian.namakomplek.com`), buka project di Dashboard → tab **Custom domains** → **Set up a custom domain**, ikuti instruksinya.

---

## Update Data Anak di Kemudian Hari

Kalau ada perubahan nama/rumah peserta, **tidak perlu mengubah kode aplikasi** — cukup edit:
```
public/data/teams.json
```
Lalu deploy ulang:
```bash
npx wrangler pages deploy public --project-name undian-turnamen-tim
```

Format `teams.json`:
```json
[
  {
    "id": 0,
    "anggota": [
      { "nama": "NAMA ANAK", "rumah": "D3/16" },
      ...
    ]
  },
  ...
]
```
Harus tetap ada 6 objek tim (id 0–5), masing-masing 6 anggota, karena logika undian & grup mengasumsikan 36 peserta / 6 tim.

---

## Mengulang Turnamen dari Awal

Login sebagai admin, klik tombol **"Ulangi dari Awal"** di bawah tombol kocok. Ini akan menghapus semua hasil undian, skor, dan status juara dari database — data anak di `teams.json` tidak terpengaruh.

---

## Menjalankan di Komputer Sendiri Dulu (Sebelum Deploy)

Kalau ingin mencoba dulu sebelum online:

```bash
npm install
npx wrangler d1 migrations apply DB --local
npm run dev
```

Buka `http://localhost:8788` di browser. Password admin untuk mode lokal ini ada di script `dev` pada `package.json` (`ganti-password-dev`) — ubah sesuai selera untuk testing.

---

## Ringkasan Arsitektur

| Bagian | Teknologi | Keterangan |
|---|---|---|
| Halaman web | HTML/CSS/JS statis | `public/index.html`, `public/css/style.css`, `public/js/app.js` |
| Data peserta | JSON statis | `public/data/teams.json` — terpisah, aman dari perubahan kode |
| API backend | Cloudflare Pages Functions | `functions/api/*.js` — serverless, jalan otomatis |
| Database | Cloudflare D1 (SQLite) | Menyimpan hasil undian, skor, status juara |
| Login admin | Cookie sesi ber-signature (HMAC) | Password disimpan sebagai secret, tidak pernah di kode |

Biaya: semua ini termasuk di **tier gratis Cloudflare** untuk skala pemakaian acara komunitas seperti ini (jauh di bawah limit gratis Pages, Functions, dan D1).
