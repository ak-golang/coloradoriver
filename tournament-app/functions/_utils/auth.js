// Utility autentikasi admin sederhana berbasis signed cookie (HMAC-SHA256).
// Tidak perlu tabel sesi terpisah di DB — token berisi expiry & ditandatangani
// dengan SESSION_SECRET, sehingga cukup diverifikasi ulang setiap request.

const COOKIE_NAME = "admin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 jam

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacSign(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return toHex(sig);
}

/** Membuat token sesi: "<expiryEpoch>.<signature>" */
export async function createSessionToken(secret) {
  const expiry = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = String(expiry);
  const sig = await hmacSign(secret, payload);
  return `${payload}.${sig}`;
}

/** Memverifikasi token sesi dari cookie. Mengembalikan true/false. */
export async function verifySessionToken(secret, token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return false;
  const [payload, sig] = token.split(".");
  const expiry = parseInt(payload, 10);
  if (!expiry || Number.isNaN(expiry)) return false;
  if (Math.floor(Date.now() / 1000) > expiry) return false; // kedaluwarsa
  const expectedSig = await hmacSign(secret, payload);
  return timingSafeEqual(sig, expectedSig);
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

export function buildSessionCookie(token, secure = true) {
  const secureFlag = secure ? " Secure;" : "";
  return `${COOKIE_NAME}=${token}; HttpOnly;${secureFlag} SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function buildClearCookie(secure = true) {
  const secureFlag = secure ? " Secure;" : "";
  return `${COOKIE_NAME}=; HttpOnly;${secureFlag} SameSite=Strict; Path=/; Max-Age=0`;
}

/** Menentukan apakah request datang lewat HTTPS (produksi) atau HTTP (local dev). */
export function isSecureRequest(request) {
  return new URL(request.url).protocol === "https:";
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  cookieHeader.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx === -1) return;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = val;
  });
  return out;
}

/** Mengecek apakah request punya sesi admin valid. */
export async function isAdmin(request, env) {
  const cookies = parseCookies(request.headers.get("Cookie"));
  const token = cookies[COOKIE_NAME];
  if (!token) return false;
  return verifySessionToken(env.SESSION_SECRET, token);
}

export function jsonResponse(data, init = {}) {
  return new Response(JSON.stringify(data), {
    ...init,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...(init.headers || {}),
    },
  });
}
