-- Skema database turnamen (Cloudflare D1 / SQLite)
-- Menyimpan seluruh state yang bisa berubah: hasil undian, jadwal, skor, status final.
-- Data anak (nama, rumah) TIDAK disimpan di sini — tetap di public/data/teams.json.

-- Hasil undian: memetakan team_id (0-5, sesuai teams.json) ke nama hewan
CREATE TABLE IF NOT EXISTS draw_results (
  team_id INTEGER PRIMARY KEY,      -- 0..5, index di teams.json
  animal_name TEXT NOT NULL,        -- HARIMAU / BADAK / RUSA / RANGKONG / ANOA / CENDRAWASIH
  drawn_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Pertandingan fase grup (round robin, 3 per grup)
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,              -- 'A-m0', 'A-m1', 'A-m2', 'B-m0', ...
  stage TEXT NOT NULL,              -- 'group'
  group_letter TEXT,                -- 'A' or 'B'
  home_animal TEXT NOT NULL,
  away_animal TEXT NOT NULL,
  home_score INTEGER,
  away_score INTEGER,
  updated_at TEXT
);

-- Semifinal (2 pertandingan) dan Final (1 pertandingan)
CREATE TABLE IF NOT EXISTS knockout_matches (
  id TEXT PRIMARY KEY,              -- 'semi-1', 'semi-2', 'final'
  stage TEXT NOT NULL,              -- 'semifinal' | 'final'
  home_animal TEXT,                 -- diisi otomatis begitu sumbernya siap
  away_animal TEXT,
  home_score INTEGER,
  away_score INTEGER,
  updated_at TEXT
);

-- Satu baris saja: status keseluruhan turnamen (misal juara akhir)
CREATE TABLE IF NOT EXISTS tournament_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  champion_animal TEXT,
  champion_declared_at TEXT
);

INSERT OR IGNORE INTO tournament_state (id, champion_animal) VALUES (1, NULL);
