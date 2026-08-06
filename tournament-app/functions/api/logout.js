import { buildClearCookie, isSecureRequest, jsonResponse } from "../_utils/auth.js";

// POST /api/logout
export async function onRequestPost({ request }) {
  return jsonResponse(
    { ok: true },
    { headers: { "Set-Cookie": buildClearCookie(isSecureRequest(request)) } }
  );
}
