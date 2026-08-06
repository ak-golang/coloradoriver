import { isAdmin, jsonResponse } from "../_utils/auth.js";

// POST /api/reset  -> menghapus semua hasil undian, pertandingan, dan juara.
export async function onRequestPost({ request, env }) {
  if (!(await isAdmin(request, env))) {
    return jsonResponse({ ok: false, error: "Perlu login admin" }, { status: 401 });
  }

  await env.DB.batch([
    env.DB.prepare("DELETE FROM draw_results"),
    env.DB.prepare("DELETE FROM matches"),
    env.DB.prepare("DELETE FROM knockout_matches"),
    env.DB.prepare(
      "UPDATE tournament_state SET champion_animal = NULL, champion_declared_at = NULL WHERE id = 1"
    ),
  ]);

  return jsonResponse({ ok: true });
}
