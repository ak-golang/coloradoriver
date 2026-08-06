# Undian & Bagan Kompetisi Tim — Ekspedisi 36 Peserta

Aplikasi web untuk:
1. Mengundi nama tim (6 tim × 6 anak) menjadi nama hewan: Harimau, Badak, Rusa, Rangkong, Anoa, Cendrawasih — dengan animasi kocok yang mendebarkan.
2. Membentuk bagan kompetisi 2 grup (Grup A: Harimau/Badak/Rusa, Grup B: Rangkong/Anoa/Cendrawasih) dengan jadwal round-robin dan klasemen otomatis.
3. Semifinal otomatis terisi: **Juara A vs Runner-up B**, **Juara B vs Runner-up A**.
4. Final otomatis terisi dari pemenang kedua semifinal, dengan animasi **CHAMPIONS** + confetti saat skor final lengkap.

**2 Role:**
- 🔓 **Admin** — login pakai 1 password panitia, bisa mengocok undian & mengisi semua skor.
- 👁️ **Viewer** — tanpa login, bisa lihat semuanya (undian, klasemen, bagan, hasil akhir) tapi tidak ada kontrol input skor yang muncul.

**Update otomatis (tanpa refresh manual):** Halaman viewer memeriksa perubahan ke server setiap 3 detik. Begitu admin mengocok nama tim atau mengisi skor, semua orang yang sedang membuka halaman (viewer maupun admin lain) langsung melihat perubahannya sendiri — termasuk animasi CHAMPIONS yang otomatis muncul di layar viewer begitu skor final selesai diisi. Polling berhenti otomatis saat tab browser disembunyikan (hemat kuota), dan tidak akan mengganggu admin yang sedang mengetik angka di kotak skor.

**Cara deploy:** lihat [`DEPLOY.md`](./DEPLOY.md) — panduan lengkap langkah demi langkah ke Cloudflare Pages (gratis).

## Struktur Project

```
undian-turnamen-tim/
├── public/                    # Frontend (yang dilihat browser)
│   ├── index.html
│   ├── css/style.css
│   ├── js/app.js
│   └── data/teams.json        # ← Data anak, edit di sini saja, TIDAK pernah di HTML
├── functions/                 # Backend API (Cloudflare Pages Functions)
│   ├── _utils/auth.js         # Login admin berbasis cookie signed (HMAC)
│   └── api/
│       ├── login.js
│       ├── logout.js
│       ├── session.js
│       ├── state.js           # GET seluruh state turnamen
│       ├── draw.js            # POST undian nama tim (admin)
│       ├── match-score.js     # POST skor pertandingan grup (admin)
│       ├── knockout-score.js  # POST skor semifinal/final (admin)
│       └── reset.js           # POST reset semua data (admin)
├── migrations/0001_init.sql   # Skema database D1 (SQLite)
├── wrangler.toml              # Konfigurasi Cloudflare
├── package.json
└── DEPLOY.md                  # Panduan deploy lengkap
```

## Mengubah Data Anak

Edit `public/data/teams.json` saja — format:
```json
[
  { "id": 0, "anggota": [ { "nama": "...", "rumah": "..." }, ... ] },
  ...
]
```
6 tim (id 0–5), masing-masing 6 anggota. Tidak perlu sentuh file lain.
