// Shared helpers for Reference Checker's Worker backend: JSON responses,
// session cookie handling and small D1 utilities.

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

export const SESSION_COOKIE = "rc_session";

export function sessionCookie(value, maxAgeSeconds) {
  const attrs = [
    `${SESSION_COOKIE}=${value}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  return { "Set-Cookie": attrs.join("; ") };
}

export function clearCookie() {
  return { "Set-Cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` };
}

function cookies(request) {
  const out = {};
  const header = request.headers.get("Cookie");
  if (!header) return out;
  for (const part of header.split(";")) {
    const at = part.indexOf("=");
    if (at > 0) out[part.slice(0, at).trim()] = part.slice(at + 1).trim();
  }
  return out;
}

export function originOf(request) {
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

export async function getSession(request, env) {
  const id = cookies(request)[SESSION_COOKIE];
  if (!id || !env.DB) return null;
  const row = await env.DB.prepare(
    "SELECT id, google_sub, email, expires_at FROM sessions WHERE id = ?"
  )
    .bind(id)
    .first();
  if (!row) return null;
  if (row.expires_at && row.expires_at < Date.now()) {
    await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(id).run();
    return null;
  }
  return row;
}

export async function getCredits(env, googleSub) {
  if (!googleSub) return 0;
  const row = await env.DB.prepare(
    "SELECT credits FROM credit_balance WHERE google_sub = ?"
  )
    .bind(googleSub)
    .first();
  return row ? row.credits : 0;
}

export async function addCredits(env, googleSub, delta) {
  await env.DB.prepare(
    `INSERT INTO credit_balance (google_sub, credits, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (google_sub) DO UPDATE SET credits = MAX(0, credits + excluded.credits), updated_at = excluded.updated_at`
  )
    .bind(googleSub, delta, Date.now())
    .run();
  return getCredits(env, googleSub);
}

// Atomic idempotent grant: pending -> paid transition inside one statement,
// so a webhook retry and a return check cannot double-credit.
export async function grantOrderOnce(env, orderId, credits) {
  if (!orderId) return false;
  const result = await env.DB.prepare(
    "UPDATE orders SET status = 'paid' WHERE id = ? AND status = 'pending'"
  )
    .bind(orderId)
    .run();
  if (!result.meta?.changes) return false;
  const order = await env.DB.prepare("SELECT google_sub, plan FROM orders WHERE id = ?")
    .bind(orderId)
    .first();
  if (order?.google_sub) await addCredits(env, order.google_sub, credits);
  return true;
}

// Guest checkout: an opaque visitor id cookie binds a guest's order and credits
// until they sign in, when mergeGuestOnSignIn migrates both to the Google sub.
export const GUEST_COOKIE = "rco_guest";

export function guestCookie(value, maxAgeSeconds = 180 * 86400) {
  return {
    "Set-Cookie": `${GUEST_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`,
  };
}

export function readGuestId(request) {
  const m = request.headers.get("Cookie")?.match(new RegExp(`${GUEST_COOKIE}=([^;]+)`));
  return m && /^[0-9a-f_-]{8,64}$/.test(m[1]) ? m[1] : null;
}

export async function mergeGuestOnSignIn(env, request, googleSub) {
  const guestId = readGuestId(request);
  if (!env.DB || !guestId || !googleSub) return null;
  const guestKey = `guest:${guestId}`;
  const moved = await env.DB.prepare(
    "UPDATE orders SET google_sub = ? WHERE google_sub = ?"
  ).bind(googleSub, guestKey).run();
  const credits = await env.DB.prepare(
    "SELECT credits FROM credit_balance WHERE google_sub = ?"
  ).bind(guestKey).first();
  if (credits?.credits) {
    await addCredits(env, googleSub, credits.credits);
    await env.DB.prepare("DELETE FROM credit_balance WHERE google_sub = ?").bind(guestKey).run();
  }
  return {
    ordersMoved: moved.meta?.changes || 0,
    creditsMoved: credits?.credits || 0,
    clear: {
      "Set-Cookie": `${GUEST_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
    },
  };
}

export function clientIp(request) {
  return (
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

export function randomId(prefix) {
  return prefix + "_" + crypto.randomUUID().replace(/-/g, "");
}
