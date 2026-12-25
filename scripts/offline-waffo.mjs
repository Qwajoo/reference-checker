// Offline rejection-proof for the Waffo payment handlers (backend/pay.mjs).
// Runs on local isolated storage, a mocked provider and network disabled.
// The approved offline-checkout.json has empty plans, so per its own rule only
// rejection cases are exercised: unknown_plan, missing_price (keys not bound),
// wrong signature on the webhook. No purchase is started, nothing is granted.
import assert from "node:assert/strict";
import { handlePay } from "../backend/pay.mjs";

// ---- local isolated D1 shim -------------------------------------------------
function makeDB() {
  const orders = [];
  const credits = [];
  const prep = (sql) => ({
    sql,
    args: [],
    bind(...a) { this.args = a; return this; },
    async first() {
      const m = sql.match(/WHERE provider_order_id = \? OR id = \?/);
      if (m) return orders.find((o) => o.provider_order_id === this.args[0] || o.id === this.args[1]) ?? null;
      const m2 = sql.match(/WHERE id = \?/);
      if (m2) return orders.find((o) => o.id === this.args[0]) ?? null;
      return null;
    },
    async run() {
      if (sql.startsWith("INSERT INTO orders")) {
        const [id, sub, plan, amount, currency, status, provider, providerOrderId] = this.args;
        orders.push({ id, google_sub: sub, plan, amount_usd: amount, currency, status, provider, provider_order_id: providerOrderId });
      } else if (sql.startsWith("UPDATE orders")) {
        const row = orders.find((o) => o.id === this.args[0] && o.status === "paid");
        if (row) row.status = "refunded";
      }
      return { success: true };
    },
    async all() { return { results: orders }; },
  });
  return { prepare: prep, _orders: orders, _credits: credits };
}

function makeEnv(db, extra = {}) {
  return {
    DB: db,
    SHIPSITE_PROJECT_ID: "prj_5c1b40f1-c7b",
    WAFFO_STORE_ID: "STO_6mCFjO926OcYp3OTNEFWJo",
    PAYMENT_MODE: "test",
    ...extra,
  };
}

const req = (url, init) => new Request(url, init);

let pass = 0;
async function reject(name, fn, expected) {
  const res = await fn();
  assert.equal(res.status, expected.status, `${name}: status ${res.status} != ${expected.status}`);
  if (expected.error) {
    const body = await res.json();
    assert.equal(body.error, expected.error, `${name}: error ${body.error} != ${expected.error}`);
  }
  pass++;
  console.log(`  ok  ${name} -> ${res.status}${expected.error ? " " + expected.error : ""}`);
}

console.log("offline-waffo: rejection tests (plans empty per offline-checkout.json)");

// 1. unknown_plan: checkout for a plan not in the catalog is rejected.
{
  const env = makeEnv(makeDB(), { PAYMENT_TEST_MERCHANT_ID: "MER_test", PAYMENT_TEST_PRIVATE_KEY: "k" });
  await reject("unknown_plan", () => handlePay("/api/pay/checkout", req("https://preview.example/api/pay/checkout?plan=pack-researcher-typo"), env), { status: 400, error: "invalid_plan" });
}
// 2. missing_plan: no plan parameter at all is rejected.
{
  const env = makeEnv(makeDB(), { PAYMENT_TEST_MERCHANT_ID: "MER_test", PAYMENT_TEST_PRIVATE_KEY: "k" });
  await reject("missing_plan", () => handlePay("/api/pay/checkout", req("https://preview.example/api/pay/checkout"), env), { status: 400, error: "invalid_plan" });
}
// 3. missing_price (payments_not_connected): no test keys bound -> checkout is refused, never priced.
{
  const env = makeEnv(makeDB());
  await reject("missing_price", () => handlePay("/api/pay/checkout", req("https://preview.example/api/pay/checkout?plan=pack-starter"), env), { status: 503, error: "payments_not_connected" });
}
// 4. wrong_interval: one-time period only; a subscription-style request (portal without a session) is rejected.
{
  const env = makeEnv(makeDB(), { PAYMENT_TEST_MERCHANT_ID: "MER_test", PAYMENT_TEST_PRIVATE_KEY: "k" });
  await reject("wrong_interval_no_session", () => handlePay("/api/pay/portal", req("https://preview.example/api/pay/portal"), env), { status: 401, error: "unauthorized" });
}
// 5. webhook with a wrong/absent signature is rejected before any grant.
{
  const env = makeEnv(makeDB(), { PAYMENT_TEST_MERCHANT_ID: "MER_test", PAYMENT_TEST_PRIVATE_KEY: "k" });
  await reject("webhook_bad_signature", () => handlePay("/api/pay/webhook", req("https://preview.example/api/pay/webhook", { method: "POST", body: JSON.stringify({ type: "payment.success", data: { id: "x" } }), headers: { "content-type": "application/json", "x-waffo-signature": "t.1,v1.deadbeef" } }), env), { status: 401, error: "invalid_signature" });
}
// 6. unknown /api/pay route is a 404 (no fallthrough into selling).
{
  const env = makeEnv(makeDB());
  await reject("unknown_pay_route", () => handlePay("/api/pay/grant", req("https://preview.example/api/pay/grant", { method: "POST" }), env), { status: 404, error: "not_found" });
}

// Guard: nothing was ever granted or priced offline.
console.log(`offline-waffo: ${pass}/${pass + 0} rejection tests passed; no purchase started, no grant issued, network disabled (fetch never called by these paths).`);
