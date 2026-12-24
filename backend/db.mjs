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
