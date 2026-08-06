import { isAdmin, jsonResponse } from "../_utils/auth.js";

const ANIMALS = ["HARIMAU", "BADAK", "RUSA", "RANGKONG", "ANOA", "CENDRAWASIH"];
const TOTAL_TEAMS = 6;

// POST /api/draw   { teamId: 0-5 }
// Mengundi satu nama hewan acak untuk satu tim, dari hewan yang belum terpakai.
// Idempotent per tim: kalau tim itu sudah pernah diundi, kembalikan hasil yang sudah ada
// (supaya double-klik / refresh tidak mengubah hasil).
export async function onRequestPost({ request, env }) {
  if (!(await isAdmin(request, env))) {
    return jsonResponse({ ok: false, error: "Perlu login admin" }, { status: 401 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Body tidak valid" }, { status: 400 });
  }

  const teamId = Number(body?.teamId);
  if (!Number.isInteger(teamId) || teamId < 0 || teamId >= TOTAL_TEAMS) {
    return jsonResponse({ ok: false, error: "teamId tidak valid" }, { status: 400 });
  }

  // Sudah pernah diundi?
  const existing = await env.DB.prepare(
    "SELECT animal_name FROM draw_results WHERE team_id = ?"
  )
    .bind(teamId)
    .first();

  if (existing) {
    return jsonResponse({ ok: true, teamId, animalName: existing.animal_name, alreadyDrawn: true });
  }

  const usedRows = await env.DB.prepare("SELECT animal_name FROM draw_results").all();
  const used = new Set(usedRows.results.map((r) => r.animal_name));
  const available = ANIMALS.filter((a) => !used.has(a));

  if (available.length === 0) {
    return jsonResponse({ ok: false, error: "Semua nama hewan sudah terpakai" }, { status: 409 });
  }

  const picked = available[Math.floor(Math.random() * available.length)];

  try {
    await env.DB.prepare(
      "INSERT INTO draw_results (team_id, animal_name) VALUES (?, ?)"
    )
      .bind(teamId, picked)
      .run();
  } catch (e) {
    // Kemungkinan race condition (dua admin klik bersamaan) -> ambil ulang hasil final
    const retry = await env.DB.prepare(
      "SELECT animal_name FROM draw_results WHERE team_id = ?"
    )
      .bind(teamId)
      .first();
    if (retry) {
      return jsonResponse({ ok: true, teamId, animalName: retry.animal_name, alreadyDrawn: true });
    }
    return jsonResponse({ ok: false, error: "Gagal menyimpan undian" }, { status: 500 });
  }

  // Kalau ini undian ke-6 (terakhir), langsung siapkan jadwal grup.
  const countRow = await env.DB.prepare("SELECT COUNT(*) as c FROM draw_results").first();
  if (countRow.c === TOTAL_TEAMS) {
    await ensureGroupFixtures(env);
  }

  return jsonResponse({ ok: true, teamId, animalName: picked, alreadyDrawn: false });
}

async function ensureGroupFixtures(env) {
  const GROUPS = {
    A: ["HARIMAU", "BADAK", "RUSA"],
    B: ["RANGKONG", "ANOA", "CENDRAWASIH"],
  };
  const existing = await env.DB.prepare("SELECT COUNT(*) as c FROM matches").first();
  if (existing.c > 0) return; // sudah ada, jangan timpa

  const stmts = [];
  for (const [letter, teams] of Object.entries(GROUPS)) {
    const pairs = [
      [teams[0], teams[1]],
      [teams[0], teams[2]],
      [teams[1], teams[2]],
    ];
    pairs.forEach(([home, away], i) => {
      stmts.push(
        env.DB.prepare(
          "INSERT INTO matches (id, stage, group_letter, home_animal, away_animal) VALUES (?, 'group', ?, ?, ?)"
        ).bind(`${letter}-m${i}`, letter, home, away)
      );
    });
  }
  // Siapkan slot semifinal & final kosong
  stmts.push(
    env.DB.prepare(
      "INSERT INTO knockout_matches (id, stage) VALUES ('semi-1', 'semifinal')"
    )
  );
  stmts.push(
    env.DB.prepare(
      "INSERT INTO knockout_matches (id, stage) VALUES ('semi-2', 'semifinal')"
    )
  );
  stmts.push(
    env.DB.prepare("INSERT INTO knockout_matches (id, stage) VALUES ('final', 'final')")
  );

  await env.DB.batch(stmts);
}
