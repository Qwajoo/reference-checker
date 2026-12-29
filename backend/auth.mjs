// Google OAuth sign-in for Reference Checker (direct redirect, no modal).
// When GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not on the Worker yet the
// feature reports itself as not ready (signInReady: false) and start/callback
// answer 503 google_not_connected instead of pretending to work.
import { json, getSession, getCredits, sessionCookie, clearCookie, randomId, originOf, sha256HexLocal } from "./db.mjs";

const SESSION_DAYS = 30;

function googleReady(env) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function callbackUrl(request, env) {
  const base = env.NEXT_PUBLIC_SITE_URL && !env.NEXT_PUBLIC_SITE_URL.includes("workers.dev")
    ? env.NEXT_PUBLIC_SITE_URL
    : originOf(request);
  return new URL("/api/auth/google/callback", base).toString();
}

export async function handleAuth(pathname, request, env) {
  const sub = pathname.slice("/api/auth".length) || "/";

  if (sub === "/config" && request.method === "GET") {
    // Platform-shaped config (components/AccountArea.tsx reads sign_in_ready /
    // email_link_ready in snake_case); signInReady kept for older callers.
    return json({
      provider: "google",
      sign_in_ready: googleReady(env),
      email_link_ready: false,
      signInReady: googleReady(env),
      signUpReady: googleReady(env),
    });
  }

  if (sub === "/google/start" && request.method === "GET") {
    if (!googleReady(env)) return json({ error: "google_not_connected" }, 503);
    // A buy press by a signed-out visitor passes its checkout as returnTo, so
    // the purchase continues on its own once the sign-in lands.
    const wanted = new URL(request.url).searchParams.get("returnTo") ?? "";
    const safeReturn =
      wanted.startsWith("/") && !wanted.startsWith("//") && !wanted.includes("\\") && !wanted.includes("\n")
        ? wanted
        : "";
    const state =
      crypto.randomUUID() + (safeReturn ? "." + btoa(safeReturn).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "");
    const redirect = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    redirect.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
    redirect.searchParams.set("redirect_uri", callbackUrl(request, env));
    redirect.searchParams.set("response_type", "code");
    redirect.searchParams.set("scope", "openid email profile");
    redirect.searchParams.set("state", state);
    redirect.searchParams.set("prompt", "select_account");
    return Response.redirect(redirect.toString(), 302);
  }

  if (sub === "/google/callback" && request.method === "GET") {
    if (!googleReady(env)) return json({ error: "google_not_connected" }, 503);
    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    if (!code || url.searchParams.get("error")) {
      return Response.redirect(new URL("/?signin=error", originOf(request)).toString(), 302);
    }
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: callbackUrl(request, env),
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) {
      return Response.redirect(new URL("/?signin=error", originOf(request)).toString(), 302);
    }
    const tokens = await tokenRes.json();
    const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (!infoRes.ok) {
      return Response.redirect(new URL("/?signin=error", originOf(request)).toString(), 302);
    }
    const info = await infoRes.json();
    const sessionId = randomId("rcs");
    const now = Date.now();
    await env.DB.prepare(
      "INSERT INTO sessions (id, google_sub, email, created_at, expires_at) VALUES (?, ?, ?, ?, ?)"
    )
      .bind(sessionId, info.sub, info.email, now, now + SESSION_DAYS * 86400000)
      .run();
    // Honour the returnTo carried through the state, if it is still a safe
    // local path (a UUID never contains a dot, so at most one dot exists).
    const stateParts = (url.searchParams.get("state") ?? "").split(".");
    let target = new URL("/?signin=done", originOf(request));
    if (stateParts.length === 2 && stateParts[1]) {
      try {
        const wanted = atob(stateParts[1].replace(/-/g, "+").replace(/_/g, "/"));
        if (wanted.startsWith("/") && !wanted.startsWith("//") && !wanted.includes("\\") && !wanted.includes("\n")) {
          target = new URL(wanted, originOf(request));
        }
      } catch {}
    }
    return new Response(null, {
      status: 302,
      headers: { Location: target.toString(), ...sessionCookie(sessionId, SESSION_DAYS * 86400) },
    });
  }

  if (sub === "/me" && request.method === "GET") {
    // Unbound fallback. The bridge module answers this route when its broker
    // secrets are bound; this keeps legacy direct sessions and any
    // shipsite_sessions rows the broker already wrote valid in the same shape.
    const session = await getSession(request, env);
    if (!session) return json({ signedIn: false }, 401);
    let name = null, picture = null;
    try {
      const identity = await env.DB.prepare(
        "SELECT name, picture FROM shipsite_auth_identities WHERE user_sub = ? LIMIT 1"
      ).bind(session.google_sub).first();
      if (identity) { name = identity.name || null; picture = identity.picture || null; }
    } catch { /* identity table optional on legacy sign-ins */ }
    let plan = "free", subscription = false;
    try {
      const paid = await env.DB.prepare(
        "SELECT e.plan_key, e.subscription_id FROM main.shipsite_entitlements e " +
        "JOIN main.shipsite_pay_orders o ON o.id = e.order_id " +
        "WHERE e.subject = ? AND e.user_sub = ? AND e.status = 'active' AND o.status = 'paid' " +
        "ORDER BY e.current_period_end DESC LIMIT 1"
      ).bind("user:" + session.google_sub, session.google_sub).first();
      if (paid && typeof paid.plan_key === "string" && paid.plan_key !== "free") {
        plan = paid.plan_key;
        subscription = typeof paid.subscription_id === "string" && paid.subscription_id.startsWith("sub_");
      }
    } catch { /* entitlement tables optional */ }
    return json({
      signedIn: true,
      email: session.email,
      user: { email: session.email, name, picture },
      plan,
      subscription,
      credits: await getCredits(env, session.google_sub),
    });
  }

  if (sub === "/logout" && (request.method === "POST" || request.method === "GET")) {
    const header = request.headers.get("Cookie") || "";
    const legacyId = header.match(/(?:^|;\s*)rc_session=([^;]+)/)?.[1];
    const bridgeToken = header.match(/(?:^|;\s*)shipsite_session=([^;]+)/)?.[1];
    if (env.DB) {
      try {
        if (legacyId) await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(legacyId).run();
      } catch { /* legacy table optional */ }
      try {
        if (bridgeToken) {
          const tokenHash = await sha256HexLocal(decodeURIComponent(bridgeToken).trim());
          await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash = ?").bind(tokenHash).run();
        }
      } catch { /* bridge table optional */ }
    }
    const wantsJson =
      (request.headers.get("x-requested-with") || "").toLowerCase() === "fetch" ||
      (request.headers.get("accept") || "").includes("application/json");
    const headers = new Headers({ "Cache-Control": "no-store" });
    for (const name of ["shipsite_session", "shipsite_session_hint", "rc_session"]) {
      headers.append("Set-Cookie", `${name}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
    }
    if (wantsJson) {
      headers.set("Content-Type", "application/json; charset=utf-8");
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
    }
    headers.set("Location", new URL("/", originOf(request)).toString());
    return new Response(null, { status: 303, headers });
  }

  return json({ error: "not_found" }, 404);
}
