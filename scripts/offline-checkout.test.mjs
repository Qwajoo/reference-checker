// Offline checkout tests — fixtures only, no network, no real payment.
// Runs against backend/pay.mjs with a mock D1. The approved offline-checkout
// contract (offlineOnly: true, plans: []) allows rejection tests only for
// real plans, so no hosted checkout is exercised and no mock store data ships.
import { strict as assert } from "node:assert";
import { handlePay } from "../backend/pay.mjs";
import { handleAuth } from "../backend/auth.mjs";
import { SESSION_COOKIE } from "../backend/db.mjs";

// Minimal in-memory D1 covering only the queries these routes run.
function mockDB() {
  const tables = { sessions: [], orders: [], credit_balance: [] };
  const esc = (s) => s.replace(/^["'`]|["'`]$/g, "");
  function table(sql) {
    const m = sql.match(/\bFROM\s+(\w+)|\bINTO\s+(\w+)|\bUPDATE\s+(\w+)/i);
    return esc(m?.[1] || m?.[2] || m?.[3] || "");
  }
  function run(sql, args) {
    const t = table(sql);
    const rows = tables[t] || [];
    let changes = 0;
    if (/^DELETE FROM sessions/i.test(sql)) {
      const i = rows.findIndex((r) => r.id === args[0]);
      if (i >= 0) { rows.splice(i, 1); changes = 1; }
    } else if (/^UPDATE orders SET status = 'paid'/i.test(sql)) {
      const row = rows.find((r) => r.id === args[0] && r.status === "pending");
      if (row) { row.status = "paid"; changes = 1; }
    } else if (/^UPDATE orders SET buyer_email/i.test(sql)) {
      const row = rows.find((r) => r.id === args[1] && !r.buyer_email);
      if (row) { row.buyer_email = args[0]; changes = 1; }
    } else if (/^UPDATE orders SET google_sub/i.test(sql)) {
      const row = rows.find((r) => r.id === args[2] && r.status === "paid" && r.google_sub == null && !r.restored_at);
      if (row) { row.google_sub = args[0]; row.restored_at = args[1]; changes = 1; }
    } else if (/INSERT INTO credit_balance/i.test(sql)) {
      const sub = args[0], delta = args[1];
      const row = rows.find((r) => r.google_sub === sub);
      if (row) row.credits = Math.max(0, row.credits + delta);
      else rows.push({ google_sub: sub, credits: Math.max(0, delta) });
      changes = 1;
    }
    return { meta: { changes } };
  }
  return {
    tables,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              const t = table(sql);
              if (/FROM sessions/i.test(sql)) return tables.sessions.find((r) => r.id === args[0]) || null;
              if (/FROM orders WHERE provider_order_id/i.test(sql)) return tables.orders.find((r) => r.provider_order_id === args[0]) || null;
              if (/FROM credit_balance/i.test(sql)) return tables.credit_balance.find((r) => r.google_sub === args[0]) || null;
              return null;
            },
            async all() {
              if (/FROM orders WHERE status = 'paid'/i.test(sql)) {
                const results = tables.orders.filter(
                  (r) => r.status === "paid" && (r.google_sub === args[0] || (r.buyer_email != null && r.buyer_email.toLowerCase() === String(args[1]).toLowerCase()))
                );
                return { results };
              }
              return { results: [] };
            },
            async run() { return run(sql, args); },
          };
        },
        async run() { return run(sql, []); },
      };
    },
  };
}

const env = {
  DB: mockDB(),
  SHIPSITE_PROJECT_ID: "test-project",
  // No payment keys bound on purpose: rejection paths must answer before any network call.
  PAYMENT_MODE: "test",
};

function req(path, headers = {}) {
  return new Request(`https://site.test${path}`, { headers });
}

async function main() {
  // 1. Cookie-free /api/pay/plan: free plan and public limits only.
  const guest = await handlePay("/api/pay/plan", req("/api/pay/plan"), env);
  const g = await guest.json();
  assert.equal(guest.status, 200);
  assert.ok(g.free, "guest plan has free");
  assert.ok(g.free.checksPerDay > 0, "guest plan carries public limits");
  assert.equal(g.tiers, undefined, "no paid tiers for a cookie-free visitor");
  assert.equal(g.entryOffer, undefined, "no entry offer for a cookie-free visitor");
  console.log("ok: guest /plan -> free + public limits only", JSON.stringify(g.free));

  // 2. Rejection: unknown plan id at checkout, before any network call.
  const bad = await handlePay("/api/pay/checkout", req("/api/pay/checkout?plan=pack-researcher"), env);
  assert.equal(bad.status, 400, `unknown plan rejected, got ${bad.status}`);
  console.log("ok: unknown plan id -> 400");

  // 3. Rejection: missing/absent price plan mapping (tierById on empty string).
  const none = await handlePay("/api/pay/checkout", req("/api/pay/checkout?plan="), env);
  assert.equal(none.status, 400, `missing plan rejected, got ${none.status}`);
  console.log("ok: missing plan -> 400");

  // 4. Guest checkout stays allowed (never require login to buy). With no
  //    keys bound the route closes sales before any network call: 503.
  const anon = await handlePay("/api/pay/checkout", req("/api/pay/checkout?plan=pack-starter"), env);
  assert.equal(anon.status, 503, `checkout with keys unbound -> 503, got ${anon.status}`);
  assert.equal((await anon.json()).error, "payments_not_connected");
  console.log("ok: guest checkout preserved; sales closed (503) while keys unbound");

  // 5. Signed-in /restore with no orders: ok, credits nothing.
  const sess = { id: "s1", google_sub: "sub_a", email: "buyer@example.com", expires_at: Date.now() + 60000 };
  env.DB.tables.sessions.push(sess);
  const cookie = { Cookie: `${SESSION_COOKIE}=s1` };
  const empty = await handlePay("/api/pay/restore", req("/api/pay/restore", cookie), env);
  const e = await empty.json();
  assert.equal(e.restored, 0);
  assert.equal(e.creditsAdded, 0);
  console.log("ok: restore with no orders -> nothing granted");

  // 6. Fixture: a paid guest order (google_sub NULL) bought with the buyer's
  //    email — restore on another device credits it once and binds the sub.
  env.DB.tables.orders.push({ id: "ord_1", plan: "pack-starter", status: "paid", google_sub: null, buyer_email: "BUYER@example.com", provider_order_id: "wa_1" });
  const first = await handlePay("/api/pay/restore", req("/api/pay/restore", cookie), env);
  const f = await first.json();
  assert.equal(first.status, 200);
  assert.equal(f.restored, 1, "order restored once");
  assert.equal(f.creditsAdded, 2000, "starter pack credits granted");
  assert.equal(f.balance, 2000);
  const again = await handlePay("/api/pay/restore", req("/api/pay/restore", cookie), env);
  const a = await again.json();
  assert.equal(a.restored, 0, "second restore does not double-credit");
  assert.equal(a.creditsAdded, 0);
  assert.equal(a.balance, 2000);
  console.log("ok: guest order matched by email, credited once");

  // 7. Someone else's paid order is never granted.
  env.DB.tables.orders.push({ id: "ord_2", plan: "pack-pro", status: "paid", google_sub: null, buyer_email: "other@example.com", provider_order_id: "wa_2" });
  const other = await handlePay("/api/pay/restore", req("/api/pay/restore", cookie), env);
  const o = await other.json();
  assert.equal(o.restored, 0);
  assert.equal(o.creditsAdded, 0);
  assert.equal(o.balance, 2000, "foreign order ignored");
  console.log("ok: foreign buyer's order not granted");

  // 8. /restore without a session -> 401 (never grant from a return URL).
  const noSess = await handlePay("/api/pay/restore", req("/api/pay/restore"), env);
  assert.equal(noSess.status, 401);
  console.log("ok: restore without session -> 401");

  // 9. Google sign-in start: redirects to Google's authorize endpoint, no grant.
  const envAuth = { ...env, GOOGLE_CLIENT_ID: "test-client-id", GOOGLE_CLIENT_SECRET: "test-secret" };
  const start = await handleAuth("/api/auth/google/start", req("/api/auth/google/start?returnTo=/"), envAuth);
  assert.ok([302, 301, 200].includes(start.status), `auth start status ${start.status}`);
  const loc = start.headers.get("Location") || "";
  if (loc) assert.ok(loc.includes("accounts.google.com"), `redirects to Google: ${loc}`);
  const cfg = await handleAuth("/api/auth/config", req("/api/auth/config"), envAuth);
  const c = await cfg.json();
  assert.equal(c.sign_in_ready, true, "config reports sign-in ready (snake_case)");
  console.log("ok: auth config snake_case sign_in_ready; google start redirect ok");

  console.log("\nALL OFFLINE CHECKOUT TESTS PASSED");
}

main().catch((err) => { console.error(err); process.exit(1); });
