import { createSessionToken, buildSessionCookie, isSecureRequest, jsonResponse } from "../_utils/auth.js";

// POST /api/login  { password: "..." }
export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Body tidak valid" }, { status: 400 });
  }

  const { password } = body || {};
  if (!password || typeof password !== "string") {
    return jsonResponse({ ok: false, error: "Password wajib diisi" }, { status: 400 });
  }

  if (!env.ADMIN_PASSWORD) {
    return jsonResponse(
      { ok: false, error: "ADMIN_PASSWORD belum diset di server" },
      { status: 500 }
    );
  }

  if (password !== env.ADMIN_PASSWORD) {
    // Sengaja tanpa detail lebih lanjut, dan tanpa rate-limit counting di response
    // (mencegah user-enumeration / timing hints berlebihan).
    return jsonResponse({ ok: false, error: "Password salah" }, { status: 401 });
  }

  const token = await createSessionToken(env.SESSION_SECRET);
  return jsonResponse(
    { ok: true },
    { headers: { "Set-Cookie": buildSessionCookie(token, isSecureRequest(request)) } }
  );
}
