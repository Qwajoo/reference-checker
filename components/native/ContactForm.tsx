"use client";

import { useState } from "react";

/** The site's contact form: posts to the site's own Worker, reports the outcome in the status line. */
export default function ContactForm() {
  const [status, setStatus] = useState("Write your message and press Send — we reply by email.");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    setBusy(true);
    setStatus("Sending your message…");
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: String(body.get("email") ?? ""),
          message: String(body.get("message") ?? ""),
        }),
      });
      if (res.ok) {
        setStatus("Your message was stored. We read every message and reply by email.");
        form.reset();
      } else {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setStatus(data?.error ? `Your message was not stored: ${data.error}. Please try again.` : "Your message could not be stored right now. Please try again.");
      }
    } catch {
      setStatus("Your message could not be sent — check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="rc-contact-form" data-shipsite-contact onSubmit={onSubmit}>
      <div className="rc-field">
        <label htmlFor="contact-email">Your email (for the reply)</label>
        <input id="contact-email" name="email" type="email" required autoComplete="email" />
      </div>
      <div className="rc-field">
        <label htmlFor="contact-message">Message</label>
        <textarea id="contact-message" name="message" required rows={7} />
      </div>
      <button className="ss-primary" type="submit" disabled={busy} aria-busy={busy}>
        {busy ? "Sending…" : "Send message"}
      </button>
      <p data-shipsite-status role="status" aria-live="polite" className="rc-form-status">{status}</p>
    </form>
  );
}
