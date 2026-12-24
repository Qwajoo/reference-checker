"use client";

import { useState } from "react";

// Visible restore action for guest buyers: a visitor who paid as a guest signs
// in and calls GET /api/pay/restore; the Worker matches the verified session
// (account id or paid email) server-side and credits the pack once.
export function RestorePurchase() {
  const [state, setState] = useState<{ kind: "idle" | "busy" | "done" | "signed-out" | "none" | "error"; text?: string }>({ kind: "idle" });

  async function restore() {
    setState({ kind: "busy" });
    try {
      const response = await fetch("/api/pay/restore", { credentials: "same-origin", headers: { accept: "application/json" }, cache: "no-store" });
      if (response.status === 401) {
        setState({ kind: "signed-out" });
        return;
      }
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) {
        setState({ kind: "error", text: body?.error || "Something went wrong. Please try again." });
        return;
      }
      if (body.restored > 0) {
        setState({ kind: "done", text: `Purchases restored — ${body.creditsAdded} credits added. Balance: ${body.balance} credits.` });
      } else {
        setState({ kind: "none", text: `No guest purchase found for this account. Balance: ${body.balance} credits.` });
      }
    } catch {
      setState({ kind: "error", text: "Network error. Please try again." });
    }
  }

  return (
    <div className="rc-restore">
      <button type="button" className="ss-secondary" data-shipsite-restore-purchase onClick={restore} disabled={state.kind === "busy"}>
        {state.kind === "busy" ? "Checking…" : "Restore a past purchase"}
      </button>
      {state.kind === "signed-out" ? (
        <p className="rc-restore-note">
          Sign in first — <a href="/api/auth/google/start?returnTo=%2Fpricing%2F" data-shipsite-google-login>Sign in</a> — and we match your purchase by account or paid email on our server.
        </p>
      ) : state.text ? (
        <p className="rc-restore-note" role="status">{state.text}</p>
      ) : null}
    </div>
  );
}
