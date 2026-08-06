import { isAdmin, jsonResponse } from "../_utils/auth.js";

// POST /api/knockout-score  { matchId: "semi-1" | "semi-2" | "final", homeScore, awayScore }
// Menyimpan skor semifinal/final. Jika kedua semifinal selesai (skor beda, tidak seri),
// otomatis mengisi final. Jika final selesai, otomatis menetapkan juara.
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

  const { matchId, homeScore, awayScore } = body || {};
  if (!["semi-1", "semi-2", "final"].includes(matchId)) {
    return jsonResponse({ ok: false, error: "matchId tidak valid" }, { status: 400 });
  }

  const hs = homeScore === null || homeScore === "" ? null : Math.max(0, parseInt(homeScore, 10));
  const as = awayScore === null || awayScore === "" ? null : Math.max(0, parseInt(awayScore, 10));

  if (hs !== null && as !== null && hs === as) {
    return jsonResponse(
      { ok: false, error: "Semifinal/Final tidak boleh seri — harus ada pemenang" },
      { status: 400 }
    );
  }

  const match = await env.DB.prepare(
    "SELECT id, home_animal, away_animal FROM knockout_matches WHERE id = ?"
  )
    .bind(matchId)
    .first();

  if (!match || !match.home_animal || !match.away_animal) {
    return jsonResponse({ ok: false, error: "Pertandingan belum siap (tim belum lengkap)" }, { status: 400 });
  }

  await env.DB.prepare(
    "UPDATE knockout_matches SET home_score = ?, away_score = ?, updated_at = datetime('now') WHERE id = ?"
  )
    .bind(hs, as, matchId)
    .run();

  if (matchId === "semi-1" || matchId === "semi-2") {
    await maybeFillFinal(env);
  } else if (matchId === "final" && hs !== null && as !== null) {
    const winner = hs > as ? match.home_animal : match.away_animal;
    await env.DB.prepare(
      "UPDATE tournament_state SET champion_animal = ?, champion_declared_at = datetime('now') WHERE id = 1"
    )
      .bind(winner)
      .run();
  }

  return jsonResponse({ ok: true });
}

async function maybeFillFinal(env) {
  const semis = await env.DB.prepare(
    "SELECT id, home_animal, away_animal, home_score, away_score FROM knockout_matches WHERE id IN ('semi-1','semi-2')"
  ).all();

  if (semis.results.length < 2) return;
  const [s1, s2] = semis.results;

  const s1Done = s1.home_score !== null && s1.away_score !== null && s1.home_score !== s1.away_score;
  const s2Done = s2.home_score !== null && s2.away_score !== null && s2.home_score !== s2.away_score;
  if (!s1Done || !s2Done) return;

  const winner1 = s1.home_score > s1.away_score ? s1.home_animal : s1.away_animal;
  const winner2 = s2.home_score > s2.away_score ? s2.home_animal : s2.away_animal;

  await env.DB.prepare(
    "UPDATE knockout_matches SET home_animal = ?, away_animal = ?, updated_at = datetime('now') WHERE id = 'final' AND home_animal IS NULL"
  )
    .bind(winner1, winner2)
    .run();
}
