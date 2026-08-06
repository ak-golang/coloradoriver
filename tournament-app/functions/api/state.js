import { isAdmin, jsonResponse } from "../_utils/auth.js";

// GET /api/state
// Mengembalikan seluruh state turnamen: hasil undian, pertandingan grup,
// semifinal, final, dan juara (jika sudah ada).
// Bisa diakses viewer maupun admin — tapi field skor hanya berarti kalau
// admin yang mengubahnya lewat endpoint lain (viewer read-only otomatis
// karena UI publik tidak menampilkan kontrol input).
export async function onRequestGet({ request, env }) {
  const admin = await isAdmin(request, env);

  const draws = await env.DB.prepare(
    "SELECT team_id, animal_name FROM draw_results ORDER BY team_id"
  ).all();

  const matches = await env.DB.prepare(
    "SELECT id, stage, group_letter, home_animal, away_animal, home_score, away_score FROM matches ORDER BY id"
  ).all();

  const knockout = await env.DB.prepare(
    "SELECT id, stage, home_animal, away_animal, home_score, away_score FROM knockout_matches ORDER BY id"
  ).all();

  const state = await env.DB.prepare(
    "SELECT champion_animal FROM tournament_state WHERE id = 1"
  ).first();

  return jsonResponse({
    admin,
    draws: draws.results,
    groupMatches: matches.results,
    knockoutMatches: knockout.results,
    championAnimal: state ? state.champion_animal : null,
  });
}
