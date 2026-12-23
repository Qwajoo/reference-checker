// POST /api/_site/events — the layout kit's funnel-event ingestion. Accepts a
// single { name, path, props, sid } per call; sid may be empty in aggregate
// mode. Public ingestion never accepts platform-reserved task records.
import { json, randomId } from "./db.mjs";

const NAME_RE = /^[a-z][a-z0-9_.]{0,63}$/;
const RESERVED = new Set(["trial_task"]);

export async function handleEvents(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!env.DB) return json({ error: "no_db" }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad_json" }, 400); }
  const name = typeof body?.name === "string" ? body.name : "";
  if (!NAME_RE.test(name) || RESERVED.has(name)) return json({ error: "bad_name" }, 400);
  const path = typeof body?.path === "string" ? body.path.slice(0, 300) : null;
  let props = null;
  if (body?.props && typeof body.props === "object") {
    try { props = JSON.stringify(body.props).slice(0, 2000); } catch { props = null; }
  }
  const sid = typeof body?.sid === "string" && body.sid ? body.sid.slice(0, 64) : null;
  await env.DB.prepare(
    "INSERT INTO shipsite_events (name, path, props, sid, created_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(name, path, props, sid, Date.now()).run();
  return json({ ok: true, id: randomId("ev") });
}
