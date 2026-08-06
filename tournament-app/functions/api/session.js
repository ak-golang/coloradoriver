import { isAdmin, jsonResponse } from "../_utils/auth.js";

// GET /api/session -> { admin: true|false }
export async function onRequestGet({ request, env }) {
  const admin = await isAdmin(request, env);
  return jsonResponse({ admin });
}
