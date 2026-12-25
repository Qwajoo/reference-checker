// Google OAuth sign-in for Reference Checker (direct redirect, no modal).
// When GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not on the Worker yet the
// feature reports itself as not ready (signInReady: false) and start/callback
// answer 503 google_not_connected instead of pretending to work.
import { json, getSession, getCredits, sessionCookie, clearCookie, randomId, originOf } from "./db.mjs";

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
    const session = await getSession(request, env);
    if (!session) return json({ signedIn: false }, 200);
    return json({
      signedIn: true,
      email: session.email,
      credits: await getCredits(env, session.google_sub),
    });
  }

  if (sub === "/logout" && request.method === "POST") {
    const id = request.headers.get("Cookie")?.match(/rc_session=([^;]+)/)?.[1];
    if (id && env.DB) await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(id).run();
    return json({ ok: true }, 200, clearCookie());
  }

  return json({ error: "not_found" }, 404);
}
