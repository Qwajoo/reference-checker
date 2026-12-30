// POST /api/_site/events — the measurement sink for the page's event kit
// (lib/shipsite-events.ts). One row per event, no dedupe, no cleanup: a
// 90-day purge needs its own owner authorization and is never a side effect
// of an insert.
const ALLOWED_EVENTS = new Set([
  "task_start",
  "task_complete",
  "task_error",
  "export",
  "cta_click",
  "paywall_shown",
  "funnel_deadclicks",
  "first_paid_use",
  "allowance_exhausted",
  "page_view",
  // Browser-safe checkout status/error reports. Payment truth (purchase,
  // refund, checkout_started/completed/expired, payment_failed) stays below.
  "checkout_error",
  "login_required",
  "checkout_sign_in_required",
  "checkout_client_status",
]);

// Written only by the Worker's checkout / webhook code straight into D1 with
// an "evs_" id. A browser POSTing these is refused with 400 and stores nothing.
const SERVER_ONLY_EVENTS = new Set([
  "purchase",
  "refund",
  "paid_task",
  "checkout_started",
  "checkout_completed",
  "checkout_expired",
  "payment_failed",
]);
const EVENT_NAME_RE = /^[a-z][a-z0-9_]{1,39}$/;

const MAX_NAME = 64;
const MAX_PATH = 512;
const MAX_PROPS = 4096;
const MAX_SID = 64;

function eventId() {
  const hex = [...crypto.getRandomValues(new Uint8Array(8))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `evt_${hex}`;
}

const clean = (value, max) => {
  if (typeof value !== "string") return null;
  const trimmed = value.slice(0, max);
  return trimmed.length ? trimmed : null;
};

// Always 2xx: measurement must never surface an error to a visitor, even
// when no database is bound yet.
export function handleEvents(request, env) {
  return (async () => {
    try {
      if (!env.DB) return new Response(null, { status: 202 });
      // sendBeacon sends without a content type, so request.json() throws.
      // Read the raw body and parse it; 400 only when it is genuinely not JSON.
      let body;
      const raw = await request.text();
      try {
        body = JSON.parse(raw);
      } catch {
        return Response.json({ error: "bad_request" }, { status: 400 });
      }
      const name = clean(body?.name, MAX_NAME);
      if (
        !name ||
        !EVENT_NAME_RE.test(name) ||
        name === "trial_task" ||
        SERVER_ONLY_EVENTS.has(name) ||
        !ALLOWED_EVENTS.has(name)
      ) {
        return Response.json({ error: "bad_event" }, { status: 400 });
      }
      const path = clean(body?.path, MAX_PATH);
      const sid = clean(body?.sid, MAX_SID);
      let props = null;
      if (body?.props != null) {
        if (typeof body.props !== "object" || Array.isArray(body.props)) {
          return Response.json({ error: "bad_event" }, { status: 400 });
        }
        const serialized = JSON.stringify(body.props);
        if (serialized.length > MAX_PROPS) {
          return Response.json({ error: "bad_event" }, { status: 400 });
        }
        props = serialized;
      }
      await env.DB.prepare(
        "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)"
      )
        .bind(eventId(), name, path, props, new Date().toISOString(), sid)
        .run();
      return new Response(null, { status: 204 });
    } catch {
      return Response.json({ error: "bad_request" }, { status: 400 });
    }
  })();
}
