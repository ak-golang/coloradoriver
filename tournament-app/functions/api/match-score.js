import { isAdmin, jsonResponse } from "../_utils/auth.js";

// POST /api/match-score   { matchId: "A-m0", homeScore: 3, awayScore: 1 }
// Menyimpan skor pertandingan fase grup, lalu menghitung ulang klasemen.
// Jika kedua pertandingan di kedua grup sudah lengkap, otomatis mengisi semifinal.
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
  if (typeof matchId !== "string") {
    return jsonResponse({ ok: false, error: "matchId wajib diisi" }, { status: 400 });
  }

  const hs = homeScore === null || homeScore === "" ? null : Math.max(0, parseInt(homeScore, 10));
  const as = awayScore === null || awayScore === "" ? null : Math.max(0, parseInt(awayScore, 10));

  const match = await env.DB.prepare(
    "SELECT id, group_letter, home_animal, away_animal FROM matches WHERE id = ?"
  )
    .bind(matchId)
    .first();

  if (!match) {
    return jsonResponse({ ok: false, error: "Pertandingan tidak ditemukan" }, { status: 404 });
  }

  await env.DB.prepare(
    "UPDATE matches SET home_score = ?, away_score = ?, updated_at = datetime('now') WHERE id = ?"
  )
    .bind(hs, as, matchId)
    .run();

  await maybeFillSemifinals(env);

  return jsonResponse({ ok: true });
}

async function computeStandings(env, groupLetter) {
  const rows = await env.DB.prepare(
    "SELECT home_animal, away_animal, home_score, away_score FROM matches WHERE group_letter = ?"
  )
    .bind(groupLetter)
    .all();

  const teamsSet = new Set();
  rows.results.forEach((r) => {
    teamsSet.add(r.home_animal);
    teamsSet.add(r.away_animal);
  });

  const stats = {};
  teamsSet.forEach((t) => {
    stats[t] = { animal: t, played: 0, win: 0, draw: 0, lose: 0, gf: 0, ga: 0, gd: 0, pts: 0 };
  });

  let allPlayed = rows.results.length > 0;

  rows.results.forEach((r) => {
    if (r.home_score === null || r.away_score === null) {
      allPlayed = false;
      return;
    }
    const h = stats[r.home_animal];
    const a = stats[r.away_animal];
    h.played++;
    a.played++;
    h.gf += r.home_score;
    h.ga += r.away_score;
    a.gf += r.away_score;
    a.ga += r.home_score;
    if (r.home_score > r.away_score) {
      h.win++;
      h.pts += 3;
      a.lose++;
    } else if (r.home_score < r.away_score) {
      a.win++;
      a.pts += 3;
      h.lose++;
    } else {
      h.draw++;
      a.draw++;
      h.pts += 1;
      a.pts += 1;
    }
  });

  Object.values(stats).forEach((s) => (s.gd = s.gf - s.ga));

  const ranked = Object.values(stats).sort(
    (x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf || x.animal.localeCompare(y.animal)
  );

  return { ranked, allPlayed };
}

async function maybeFillSemifinals(env) {
  const { ranked: standA, allPlayed: aPlayed } = await computeStandings(env, "A");
  const { ranked: standB, allPlayed: bPlayed } = await computeStandings(env, "B");

  if (!aPlayed || !bPlayed || standA.length < 3 || standB.length < 3) return;

  const [a1, a2] = standA;
  const [b1, b2] = standB;

  await env.DB.batch([
    env.DB.prepare(
      "UPDATE knockout_matches SET home_animal = ?, away_animal = ?, updated_at = datetime('now') WHERE id = 'semi-1' AND home_animal IS NULL"
    ).bind(a1.animal, b2.animal),
    env.DB.prepare(
      "UPDATE knockout_matches SET home_animal = ?, away_animal = ?, updated_at = datetime('now') WHERE id = 'semi-2' AND home_animal IS NULL"
    ).bind(b1.animal, a2.animal),
  ]);
}
