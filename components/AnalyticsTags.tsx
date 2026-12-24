"use client";

import { useEffect } from "react";

// The owner's analytics tags, appended after hydration so they never delay
// the tool's first paint, and only on the production build (NEXT_PUBLIC_
// BUILD_ENV is inlined at build time) — previews and dev Workers stay clean.
// Vendor bootstraps are written as ordinary code in this effect, never as
// script text. Nothing here names an address outside the sanctioned
// measurement families (scripts/csp-script-hosts.mjs).
export default function AnalyticsTags({
  ga4Id,
  clarity,
  gtm,
  cloudflare,
  plausible,
}: {
  ga4Id: string | null;
  clarity: string | null;
  gtm: string | null;
  cloudflare: string | null;
  plausible: { src?: string; domain?: string } | null;
}) {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;

    if (
      ga4Id &&
      !document.querySelector(`script[src*="${ga4Id}"]`) &&
      !(window as { gtag?: unknown }).gtag
    ) {
      const w = window as unknown as {
        dataLayer?: unknown[];
        gtag?: (...args: unknown[]) => void;
      };
      w.dataLayer = w.dataLayer || [];
      w.gtag = function gtag(...args: unknown[]) {
        w.dataLayer!.push(args);
      };
      w.gtag("js", new Date());
      w.gtag("config", ga4Id);
      const s = document.createElement("script");
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${ga4Id}`;
      document.head.appendChild(s);
    }

    if (
      gtm &&
      !document.querySelector(`script[src*="/gtm.js?id=${gtm}"]`)
    ) {
      const w = window as unknown as { dataLayer?: unknown[] };
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      const s = document.createElement("script");
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtm.js?id=${gtm}`;
      document.head.appendChild(s);
    }

    if (
      clarity &&
      !document.querySelector(`script[src="https://www.clarity.ms/tag/${clarity}"]`)
    ) {
      const w = window as unknown as {
        clarity?: ((...args: unknown[]) => void) & {
          q?: unknown[];
        };
      };
      w.clarity =
        w.clarity ||
        function clarity(...args: unknown[]) {
          (w.clarity!.q = w.clarity!.q || []).push(args);
        };
      const s = document.createElement("script");
      s.async = true;
      s.src = `https://www.clarity.ms/tag/${clarity}`;
      document.head.appendChild(s);
    }

    if (
      cloudflare &&
      !document.querySelector(
        `script[src="https://static.cloudflareinsights.com/beacon.min.js"]`
      )
    ) {
      const s = document.createElement("script");
      s.defer = true;
      s.src = "https://static.cloudflareinsights.com/beacon.min.js";
      s.setAttribute(
        "data-cf-beacon",
        JSON.stringify({ token: cloudflare })
      );
      document.head.appendChild(s);
    }

    if (plausible?.src) {
      let src: URL | null = null;
      try {
        src = new URL(plausible.src);
      } catch {
        src = null;
      }
      if (src?.protocol === "https:" && !document.querySelector(`script[src="${plausible.src}"]`)) {
        const s = document.createElement("script");
        s.defer = true;
        s.setAttribute("data-domain", plausible.domain ?? "");
        s.src = plausible.src;
        document.head.appendChild(s);
      }
    }
  }, [ga4Id, clarity, gtm, cloudflare, plausible]);

  return null;
}
