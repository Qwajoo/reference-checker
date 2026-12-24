"use client";

import { useEffect } from "react";

export default function AnalyticsTags({
  ga4Id,
  plausible,
}: {
  ga4Id: string | null;
  plausible: { src?: string; domain?: string } | null;
}) {
  useEffect(() => {
    // Only the production domain carries analytics; previews stay clean.
    if (!/referencechecker\.app$/.test(window.location.host)) return;
    if (ga4Id && !document.querySelector(`script[src*="${ga4Id}"]`)) {
      const s = document.createElement("script");
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${ga4Id}`;
      document.head.appendChild(s);
      const init = document.createElement("script");
      init.text = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${ga4Id}');`;
      document.head.appendChild(init);
    }
    if (plausible?.src && !document.querySelector(`script[src="${plausible.src}"]`)) {
      const s = document.createElement("script");
      s.defer = true;
      s.dataset.domain = plausible.domain ?? "";
      s.src = plausible.src;
      document.head.appendChild(s);
    }
  }, [ga4Id, plausible]);
  return null;
}
