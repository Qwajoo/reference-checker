// Payments for Reference Checker on Waffo (one-time credit packs, USD, never expire).
// Thin client over Waffo's signed REST/GraphQL API (same signature scheme the
// store script uses: RSA-SHA256 over POST\n<path>\n<timestamp>\n<sha256(body)>).
// Runs in the Workers runtime with Web Crypto only (no node:crypto).
import { json, getSession, getCredits, addCredits, grantOrderOnce, randomId, originOf } from "./db.mjs";

export const TIERS = [
  { id: "pack-starter", name: "Starter Pack", credits: 2000, price: 9.99 },
  { id: "pack-standard", name: "Researcher Pack", credits: 8000, price: 19.99, recommended: true },
  { id: "pack-pro", name: "Pro Pack", credits: 40000, price: 49.99 },
];

const WAFFO_BASE = "https://api.waffo.ai";

// Funnel event sink (exp-measure-funnel-20261225). Never throws: a failed
// event write must not break checkout, return or webhook handling.
async function writeFunnelEvent(env, name, path, props) {
  try {
    const hex = Array.from(crypto.getRandomValues(new Uint8Array(8)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    await env.DB.prepare(
      "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)"
    )
      .bind(`evs_${hex}`, name, path, props ? JSON.stringify(props) : null, new Date().toISOString(), null)
      .run();
  } catch (e) {
    console.error("funnel event write failed", name, e?.message || e);
  }
}

async function purchaseEventExists(env, orderId) {
  try {
    const row = await env.DB.prepare(
      "SELECT id FROM shipsite_events WHERE name = 'purchase' AND props LIKE ? LIMIT 1"
    )
      .bind(`%"order_id":"${orderId}"%`)
      .first();
    return Boolean(row);
  } catch {
    return false;
  }
}

// purchase (+ first_paid_use on the buyer's first paid grant), deduped by
// order_id so webhook retries never double-count.
export async function writePurchaseFunnel(env, row, tier) {
  if (!row || !tier) return;
  try {
    if (!(await purchaseEventExists(env, row.id))) {
      await writeFunnelEvent(env, "purchase", "/pricing/", {
        plan: tier.id,
        plan_id: tier.id,
        order_id: row.id,
        amount_usd: tier.price,
        provider: "waffo",
      });
    }
    const firstPaid = row.google_sub
      ? !(await env.DB.prepare(
          "SELECT id FROM orders WHERE google_sub = ? AND status = 'paid' AND id != ? LIMIT 1"
        )
          .bind(row.google_sub, row.id)
          .first())
      : false;
    if (firstPaid) {
      await writeFunnelEvent(env, "first_paid_use", "/pricing/", {
        plan_id: tier.id,
        order_id: row.id,
      });
    }
  } catch (e) {
    console.error("funnel purchase write failed", e?.message || e);
  }
}

function pemToBuffer(pem) {
  const body = pem.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
  const raw = atob(body);
  const buf = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
  return buf.buffer;
}

async function signRequest(method, path, timestamp, bodyString, privateKeyPem) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(bodyString));
  const digestB64 = btoa(String.fromCharCode(...new Uint8Array(digest)));
  const message = `${method}\n${path}\n${timestamp}\n${digestB64}`;
  const key = await crypto.subtle.importKey(
    "pkcs8", pemToBuffer(privateKeyPem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(message));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

function payEnvKeys(env) {
  if (env.SHIPSITE_ENVIRONMENT === "production") {
    return { merchant: env.PAYMENT_MERCHANT_ID, key: env.PAYMENT_PRIVATE_KEY };
  }
  return {
    merchant: env.PAYMENT_TEST_MERCHANT_ID || env.PAYMENT_MERCHANT_ID,
    key: env.PAYMENT_TEST_PRIVATE_KEY || env.PAYMENT_PRIVATE_KEY,
  };
}

function payKeysBound(env) {
  const k = payEnvKeys(env);
  return Boolean(k.merchant && k.key);
}

async function waffoPost(env, path, body, idempotencyKey) {
  const { merchant, key } = payEnvKeys(env);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const bodyString = JSON.stringify(body);
  const signature = await signRequest("POST", path, timestamp, bodyString, key);
  const headers = {
    "Content-Type": "application/json",
    "x-merchant-id": merchant,
    "x-timestamp": timestamp,
    "x-signature": signature,
  };
  if (idempotencyKey) headers["x-idempotency-key"] = idempotencyKey;
  const res = await fetch(WAFFO_BASE + path, { method: "POST", headers, body: bodyString });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function waffoGraphQL(env, query, variables) {
  const { merchant, key } = payEnvKeys(env);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const bodyString = JSON.stringify({ query, variables: variables ?? {} });
  const signature = await signRequest("POST", "/v1/graphql", timestamp, bodyString, key);
  const res = await fetch(WAFFO_BASE + "/v1/graphql", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-merchant-id": merchant,
      "x-timestamp": timestamp,
      "x-signature": signature,
    },
    body: bodyString,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function tierById(id) {
  return TIERS.find((t) => t.id === id) || null;
}

// Waffo product id per tier, from wrangler.toml vars; the tier's canonical id,
// with the stored product id, decides which product checkout charges with.
function productIdFor(env, tier) {
  return (
    env[`WAFFO_PRODUCT_${tier.id.toUpperCase().replace(/-/g, "_")}`] ||
    ""
  );
}

// Waffo webhook payload signature: the X-Waffo-Signature header carries
// "t.<timestamp>,v1.<base64 sig>" — RSA-SHA256 over "<timestamp>.<body>" with
// Waffo's environment public key.
const WAFFO_TEST_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxnmRY6yMMA3lVqmAU6ZG
b1sjL/+r/z6E+ZjkXaDAKiqOhk9rpazni0bNsGXwmftTPk9jy2wn+j6JHODD/WH/
SCnSfvKkLIjy4Hk7BuCgB174C0ydan7J+KgXLkOwgCAxxB68t2tezldwo74ZpXgn
F49opzMvQ9prEwIAWOE+kV9iK6gx/AckSMtHIHpUesoPDkldpmFHlB2qpf1vsFTZ
5kD6DmGl+2GIVK01aChy2lk8pLv0yUMu18v44sLkO5M44TkGPJD9qG09wrvVG2wp
OTVCn1n5P8P+HRLcgzbUB3OlZVfdFurn6EZwtyL4ZD9kdkQ4EZE/9inKcp3c1h4
xwIDAQAB
-----END PUBLIC KEY-----`;

const WAFFO_PROD_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAz+xApdTIb4ua+DgZKQ54
iBsD82ybyhGCLRETONW4Jgbb3A8DUM1LqBk6r/CmTOCHqLalTQHNigvP3R5zkDNX
iRJz6gA4MJ/+8K0+mnEE2RISQzN+Qu65TNd6svb+INm/kMaftY4uIXr6y6kchtTJ
dwnQhcKdAL2v7h7IFnkVelQsKxDdb2PqX8xX/qwd01iXvMcpCCaXovUwZsxH2QN5
ZKBTseJivbhUeyJCco4fdUyxOMHe2ybCVhyvim2uxAl1nkvL5L8RCWMCAV55LLo0
9OhmLahz/DYNu13YLVP6dvIT09ZFBYU6Owj1NxdinTynlJCFS9VYwBgmftosSE1U
dwIDAQAB
-----END PUBLIC KEY-----`;

async function verifyWebhookSignature(env, bodyString, headerValue) {
  if (!headerValue) return false;
  // X-Waffo-Signature is "t.<timestamp>,v1.<base64>" — segments are
    // dot-prefixed (an equals sign inside the base64 payload is not a separator).
    const seg = headerValue.split(",").map((s) => s.trim());
    const timestamp = (seg.find((s) => s.startsWith("t.")) || "").slice(2);
    const sig = (seg.find((s) => s.startsWith("v1.")) || "").slice(3);
  const tsNum = Number(timestamp);
  // The timestamp may arrive in seconds or milliseconds; normalise to ms
  // before the freshness window, so a valid Unix-seconds stamp is not rejected.
  const tsMs = tsNum > 1e12 ? tsNum : tsNum * 1000;
  if (!/^[0-9]+$/.test(timestamp) || Math.abs(Date.now() - tsMs) > 45 * 60 * 1000) return false;
  if (!timestamp || !sig) return false;
  try {
  // WAFFO_WEBHOOK_PUBLIC_KEY_OVERRIDE exists only for the offline fixture proof
  // (scripts + .cache tests sign with a generated keypair); production and the
  // preview never set it, so they always verify with Waffo's own environment key.
  const pem = env.WAFFO_WEBHOOK_PUBLIC_KEY_OVERRIDE || (env.PAYMENT_MODE === "production" ? WAFFO_PROD_PUBLIC_KEY : WAFFO_TEST_PUBLIC_KEY);
  const message = `${timestamp}.${bodyString}`;
  const key = await crypto.subtle.importKey(
    "spki", pemToBuffer(pem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
  );
  const sigBytes = Uint8Array.from(atob(sig), (c) => c.charCodeAt(0));
  return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sigBytes, new TextEncoder().encode(message));
  } catch {
  // Malformed signature or unusable key is an invalid signature, never a crash.
  return false;
  }
}

function cleanTag(value, re) {
  return typeof value === "string" && re.test(value) ? value : undefined;
}

export async function handlePay(pathname, request, env) {
  const sub = pathname.slice("/api/pay".length) || "/";

  // Plan catalog: what each tier buys, straight from the pricing contract.
  if (sub === "/plan" && request.method === "GET") {
    const project = env.SHIPSITE_PROJECT_ID || "";
    const keysBound = Boolean((env.PAYMENT_TEST_MERCHANT_ID || env.PAYMENT_MERCHANT_ID) && (env.PAYMENT_TEST_PRIVATE_KEY || env.PAYMENT_PRIVATE_KEY));
    // A cookie-free visitor sees only the free plan and the public limits.
    // Buyer identity and private grants (entry offer, paid tiers) need a
    // verified session.
    const session = await getSession(request, env);
    if (!session) {
      return json({
        provider: "waffo",
        keysBound,
        mode: env.PAYMENT_MODE === "production" ? "live" : "test",
        project,
        currency: "USD",
        period: "one-time",
        free: { checksPerDay: 3, refsPerCheck: 25, credits: 0 },
      });
    }
    return json({
      provider: "waffo",
      keysBound,
      mode: env.PAYMENT_MODE === "production" ? "live" : "test",
      project,
      currency: "USD",
      period: "one-time",
      free: { checksPerDay: 3, refsPerCheck: 25, credits: 0 },
      entryOffer: { id: "pack-starter", tierId: "pack-starter", button: "Get 2,000 credits — $9.99", terms: "One-time payment. Credits never expire.", href: "/api/pay/checkout?plan=pack-starter" },
      tiers: TIERS.map((t) => ({
        id: t.id,
        name: t.name,
        credits: t.credits,
        price: t.price,
        recommended: Boolean(t.recommended),
        checkout: `/api/pay/checkout?plan=${t.id}`,
      })),
    });
  }

  if (sub === "/status" && request.method === "GET") {
    const prod = env.SHIPSITE_ENVIRONMENT === "production";
    const keysBound = payKeysBound(env);
    const products = {};
    for (const t of TIERS) {
      const id = productIdFor(env, t);
      if (id) products[t.id] = id;
    }
    return json({ provider: "waffo", keysBound, mode: prod ? "live" : "test", project: env.SHIPSITE_PROJECT_ID || "", products, store: env.WAFFO_STORE_ID });
  }

  // Checkout: creates a Waffo one-time order and redirects to its hosted page.
  if (sub === "/checkout" && request.method === "GET") {
    const url = new URL(request.url);
    const tier = tierById(url.searchParams.get("plan") || "");
    if (!tier) return json({ error: "invalid_plan" }, 400);
    const keysBound = payKeysBound(env);
    if (!keysBound) return json({ error: "payments_not_connected" }, 503);

    const session = await getSession(request, env);
    // Funnel tags from the page's checkout links, kept only when short and plain.
    const shipsiteRef = cleanTag(url.searchParams.get("sfr"), /^[0-9a-f]{16}$/);
    const shipsiteOffer = cleanTag(url.searchParams.get("offer"), /^[a-z0-9][a-z0-9_.-]{0,39}$/);
    const shipsiteMoment = cleanTag(url.searchParams.get("moment"), /^(wait|limit|result|export|return|page)$/);

    const origin = originOf(request);
    const orderId = randomId("rco");
    const successUrl = `${origin}/api/pay/return?order=${encodeURIComponent(orderId)}`;
    const metadata = {
      shipsite_project_id: env.SHIPSITE_PROJECT_ID || "",
      shipsite_plan: tier.id,
      shipsite_tier_id: tier.id,
      shipsite_order_id: orderId,
    };
    if (shipsiteRef) metadata.shipsite_ref = shipsiteRef;
    if (shipsiteOffer) metadata.shipsite_offer = shipsiteOffer;
    if (shipsiteMoment) metadata.shipsite_moment = shipsiteMoment;

    // When the tier has no Waffo product binding, create the session with the
    // tier's own amount instead of sending an empty productId.
    const productId = productIdFor(env, tier);
    const createBody = {
      storeId: env.WAFFO_STORE_ID,
      currency: "USD",
      successUrl,
      metadata,
      orderMerchantExternalId: orderId,
      expiresInSeconds: 1800,
    };
    if (productId) {
      createBody.productId = productId;
    } else {
      createBody.priceInfo = { amount: tier.price, currency: "USD" };
    }
    const create = await waffoPost(env, "/v1/actions/checkout/create-session", createBody, orderId);
    // Waffo returns { data: { sessionId, checkoutUrl, expiresAt } }.
    if (!create.ok || !create.data?.data?.checkoutUrl) {
      // Full provider detail goes to server logs only; the visitor gets a
      // friendly redirect back to the pricing page.
      console.error("waffo checkout create failed", JSON.stringify(create.data || {}));
      return Response.redirect(`${origin}/pricing/?checkout=error`, 302);
    }
    const waffo = create.data.data;
    await env.DB.prepare(
      "INSERT INTO orders (id, google_sub, buyer_email, plan, amount_usd, currency, status, provider, provider_order_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
      .bind(
        orderId,
        session?.google_sub ?? null,
        session?.email ?? null,
        tier.id,
        tier.price,
        "USD",
        "pending",
        "waffo",
        waffo.sessionId || null,
        Date.now()
      )
      .run();
    await writeFunnelEvent(env, "checkout_started", "/pricing/", {
      plan: tier.id,
      plan_id: tier.id,
      offer_id: shipsiteOffer || "",
      amount_usd: tier.price,
      order_id: orderId,
      provider: "waffo",
      moment: shipsiteMoment || null,
      offer: shipsiteOffer || null,
      sfr: shipsiteRef || null,
      path: "/pricing/",
    });
    return Response.redirect(waffo.checkoutUrl, 302);
  }

  // Return from Waffo: retrieve the original checkout server-side before granting.
  if (sub === "/return" && request.method === "GET") {
    const url = new URL(request.url);
    const sessionId = url.searchParams.get("session") || url.searchParams.get("checkout_session") || url.searchParams.get("order") || "";
    const origin = originOf(request);
    if (!sessionId) return Response.redirect(`${origin}/?payment=missing`, 302);
    const row = await env.DB.prepare("SELECT * FROM orders WHERE id = ? OR provider_order_id = ? LIMIT 1").bind(sessionId, sessionId).first();
    if (!row) return Response.redirect(`${origin}/?payment=unknown`, 302);
    if (row.status === "paid") return Response.redirect(`${origin}/?payment=done&credits=1`, 302);
    // Ask Waffo for the order's current status before granting anything.
    const q = await waffoGraphQL(
      env,
      `query ($s: String!, $ext: String!) { onetimeOrders(storeId: $s, limit: 5, filter: { orderMerchantExternalId: { eq: $ext } }) { id status } }`,
      { s: env.WAFFO_STORE_ID, ext: row.id }
    );
    const order = (q.data?.data?.onetimeOrders || [])[0];
    const status = String(order?.status || "").toLowerCase();
    if (status !== "paid" && status !== "completed" && status !== "succeeded") {
      return Response.redirect(`${origin}/?payment=pending`, 302);
    }
    const tier = tierById(row.plan);
    const granted = await grantOrderOnce(env, row.id, tier ? tier.credits : 0);
    if (granted) await writePurchaseFunnel(env, row, tier);
    return Response.redirect(`${origin}/?payment=${granted ? "done" : "settled"}&credits=1`, 302);
  }

  // Webhook: the source of truth for purchase and refund events.
  if (sub === "/webhook" && request.method === "POST") {
    const bodyString = await request.text();
    const sig = request.headers.get("x-waffo-signature") || "";
    const valid = await verifyWebhookSignature(env, bodyString, sig);
    if (!valid) return json({ error: "invalid_signature" }, 401);
    let event;
    try { event = JSON.parse(bodyString); } catch { return json({ error: "invalid_body" }, 400); }
    const type = String(event?.eventType || event?.type || "");
    const data = event?.data ?? {};
    const metadata = (data.orderMetadata && typeof data.orderMetadata === "object" ? data.orderMetadata : null)
      || (data.metadata && typeof data.metadata === "object" ? data.metadata : {}) || {};
    const projectId = metadata.shipsite_project_id || "";
    if (projectId && projectId !== (env.SHIPSITE_PROJECT_ID || "")) {
      return json({ ok: true, ignored: "other_project" });
    }
    const storeId = String(event?.storeId || "");
    if (storeId && env.WAFFO_STORE_ID && storeId !== env.WAFFO_STORE_ID) {
      return json({ ok: true, ignored: "wrong_store" });
    }
    const localOrderId = String(metadata.shipsite_order_id || data.orderMerchantExternalId || "");
    const providerOrderId = String(data.orderId || "");
    if (type === "order.completed" || (type.includes("payment") && type.includes("success"))) {
      const row = localOrderId
        ? await env.DB.prepare("SELECT * FROM orders WHERE id = ? LIMIT 1").bind(localOrderId).first()
        : providerOrderId
          ? await env.DB.prepare("SELECT * FROM orders WHERE provider_order_id = ? LIMIT 1").bind(providerOrderId).first()
          : null;
      if (!row) return json({ ok: true, ignored: "unknown_order" });
      const q = await waffoGraphQL(
        env,
        `query ($s: String!, $ext: String!) { onetimeOrders(storeId: $s, limit: 5, filter: { orderMerchantExternalId: { eq: $ext } }) { id status } }`,
        { s: env.WAFFO_STORE_ID, ext: row.id }
      );
      const verified = (q.data?.data?.onetimeOrders || [])[0];
      const vst = String(verified?.status || "").toLowerCase();
      if (!verified || !["paid", "completed", "succeeded"].includes(vst)) {
        return json({ ok: true, ignored: "order_not_paid" });
      }
      const buyerEmail = String(data.buyerEmail || "").trim();
      if (buyerEmail && !row.buyer_email) {
        await env.DB.prepare("UPDATE orders SET buyer_email = ? WHERE id = ? AND (buyer_email IS NULL OR buyer_email = '')")
          .bind(buyerEmail, row.id).run().catch(() => {});
      }
      const tier = tierById(row.plan);
      const grantedWebhook = await grantOrderOnce(env, row.id, tier ? tier.credits : 0);
      if (grantedWebhook) await writePurchaseFunnel(env, row, tier);
      return json({ ok: true });
    }
    if (type.startsWith("refund")) {
      const targetId = localOrderId || (providerOrderId
        ? (await env.DB.prepare("SELECT id FROM orders WHERE provider_order_id = ? LIMIT 1").bind(providerOrderId).first())?.id
        : "");
      if (targetId) {
        const updated = await env.DB.prepare("UPDATE orders SET status = 'refunded' WHERE id = ? AND status = 'paid'")
          .bind(targetId).run().catch(() => null);
        if (updated && (updated.meta?.changes ?? 0) > 0) {
          const refunded = await env.DB.prepare("SELECT id, plan, amount_usd FROM orders WHERE id = ? LIMIT 1")
            .bind(targetId).first().catch(() => null);
          if (refunded) await writeFunnelEvent(env, "refund", "/pricing/", { plan: refunded.plan, amount_usd: refunded.amount_usd });
        }
      }
      return json({ ok: true });
    }
    return json({ ok: true, ignored: type || "unhandled" });
  }

  // Restore purchase: a signed-in visitor gets back the packs they paid for on
  // another device. Every match is verified server-side against the session
  // (account id, or the email the buyer paid with); an order is credited once.
  if (sub === "/restore" && request.method === "GET") {
    const session = await getSession(request, env);
    if (!session || !session.google_sub || !session.email) {
      return json({ error: "unauthorized" }, 401);
    }
    const rows = await env.DB.prepare(
      "SELECT id, plan, google_sub, restored_at FROM orders WHERE status = 'paid' AND (google_sub = ? OR (buyer_email IS NOT NULL AND lower(buyer_email) = lower(?)))"
    ).bind(session.google_sub, session.email).all().catch(() => ({ results: [] }));
    let restored = 0;
    let creditsAdded = 0;
    for (const row of rows.results || []) {
      if (row.google_sub || row.restored_at) continue; // already bound and credited
      const tier = tierById(row.plan);
      const credits = tier ? tier.credits : 0;
      const upd = await env.DB.prepare(
        "UPDATE orders SET google_sub = ?, restored_at = ? WHERE id = ? AND status = 'paid' AND google_sub IS NULL AND restored_at IS NULL"
      ).bind(session.google_sub, Date.now(), row.id).run();
      if (upd.meta?.changes) {
        restored += 1;
        creditsAdded += credits;
      }
    }
    if (creditsAdded > 0) await addCredits(env, session.google_sub, creditsAdded);
    const balance = await getCredits(env, session.google_sub);
    return json({ ok: true, restored, creditsAdded, balance });
  }

  // Portal: signed-in buyers manage their pack history through Waffo's customer
  // portal when a buyer identity exists; otherwise the balance API covers it.
  if (sub === "/portal" && request.method === "GET") {
    const session = await getSession(request, env);
    if (!session) return json({ error: "unauthorized" }, 401);
    const origin = originOf(request);
    const create = await waffoPost(env, "/v1/actions/checkout/create-session", {
      storeId: env.WAFFO_STORE_ID,
      buyerIdentity: session.google_sub,
      portal: true,
    }).catch(() => null);
    if (create?.ok && create.data?.data?.checkoutSession?.url) {
      return Response.redirect(create.data.data.checkoutSession.url, 302);
    }
    return Response.redirect(`${origin}/pricing/?portal=unavailable`, 302);
  }

  return json({ error: "not_found" }, 404);
}

// Shipsite relay fulfillment: grants credits for a verified relay event (the
// same Stripe-format envelope the platform relays) onto this site's Waffo
// credit packs. Idempotent through grantOrderOnce; never grants on a pending,
// refunded or unverified order.
export async function fulfillStripeEvent(event, env) {
  const type = String(event?.type || "");
  const object = event?.data?.object ?? {};
  const metadata = object?.metadata && typeof object.metadata === "object" ? object.metadata : {};
  const projectId = metadata.shipsite_project_id || "";
  if (projectId && projectId !== (env.SHIPSITE_PROJECT_ID || "")) return false;

  if (type.startsWith("refund") || type.includes(".refunded")) {
    const localOrderId = String(metadata.shipsite_order_id || object?.charge?.metadata?.shipsite_order_id || "");
    const providerOrderId = String(object?.payment_intent || object?.charge || "");
    const targetId = localOrderId
      || (providerOrderId
        ? (await env.DB.prepare("SELECT id FROM orders WHERE provider_order_id = ? LIMIT 1").bind(providerOrderId).first())?.id
        : "");
    if (targetId) {
      const updated = await env.DB.prepare("UPDATE orders SET status = 'refunded' WHERE id = ? AND status = 'paid'")
        .bind(targetId).run().catch(() => null);
      if (updated && (updated.meta?.changes ?? 0) > 0) {
        const refunded = await env.DB.prepare("SELECT id, plan, amount_usd FROM orders WHERE id = ? LIMIT 1")
          .bind(targetId).first().catch(() => null);
        if (refunded) await writeFunnelEvent(env, "refund", "/pricing/", { plan: refunded.plan, amount_usd: refunded.amount_usd });
      }
    }
    return true;
  }

  // Only completion events grant; anything else the relay forwards has no
  // business effect here. An unpaid session stays pending (acknowledged,
  // not granted) so a retry after async settlement can still grant.
  if (type !== "checkout.session.completed" && type !== "checkout.session.async_payment_succeeded") return false;
  if (object?.payment_status && object.payment_status !== "paid") return true;

  const localOrderId = String(metadata.shipsite_order_id || object?.client_reference_id || "");
  const providerOrderId = String(object?.id || object?.payment_intent || "");
  const row = localOrderId
    ? await env.DB.prepare("SELECT * FROM orders WHERE id = ? LIMIT 1").bind(localOrderId).first()
    : providerOrderId
      ? await env.DB.prepare("SELECT * FROM orders WHERE id = ? OR provider_order_id = ? LIMIT 1").bind(providerOrderId, providerOrderId).first()
      : null;
  if (!row) return false;
  if (row.status === "paid") return true; // already granted; replay is safe
  if (row.status !== "pending") return false;

  // Amount and currency must match the order the checkout created.
  const tier = tierById(row.plan);
  const paidAmount = Number(object?.amount_total ?? object?.amount_paid ?? object?.amount ?? NaN);
  if (Number.isFinite(paidAmount) && Math.abs(paidAmount - Math.round(row.amount_usd * 100)) > 1) return false;
  const currency = String(object?.currency || "usd").toLowerCase();
  if (currency && String(row.currency || "usd").toLowerCase() !== currency) return false;

  const buyerEmail = String(object?.customer_details?.email || object?.customer_email || "").trim();
  if (buyerEmail && !row.buyer_email) {
    await env.DB.prepare("UPDATE orders SET buyer_email = ? WHERE id = ? AND (buyer_email IS NULL OR buyer_email = '')")
      .bind(buyerEmail, row.id).run().catch(() => {});
  }
  const granted = await grantOrderOnce(env, row.id, tier ? tier.credits : 0);
  if (granted) await writePurchaseFunnel(env, row, tier);
  return granted;
}
