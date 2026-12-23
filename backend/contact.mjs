// POST /api/_site/contact: stores a visitor message in shipsite_contact_messages,
// rate-limited to 5 messages per IP per hour (backend-contract.md line 35).
import { json, clientIp, randomId } from "./db.mjs";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function text(v, max) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export async function handleContact(request, env) {
  if (request.method !== "POST") return json({ error: "not_found" }, 404);
  let body;
  try { body = await request.json(); } catch { return json({ error: "invalid_body" }, 400); }
  const name = text(body?.name, 200);
  const email = text(body?.email, 320);
  const message = text(body?.message, 8000);
  if (!EMAIL_RE.test(email)) return json({ error: "invalid_email" }, 400);
  if (!message) return json({ error: "invalid_message" }, 400);
  const ip = clientIp(request);
  if (env.DB) {
    const hourAgo = new Date(Date.now() - 3600000).toISOString();
    const recent = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM shipsite_contact_messages
       WHERE created_at > ? AND payload LIKE ?`
    ).bind(hourAgo, `%"ip":${JSON.stringify(ip)}%`).first();
    if (recent?.n >= 5) return json({ error: "rate_limited" }, 429);
    await env.DB.prepare(
      "INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)"
    ).bind(
      randomId("msg"), "/contact/",
      JSON.stringify({ name, email, message, ip }),
      new Date().toISOString()
    ).run();
  }
  return json({ ok: true });
}
