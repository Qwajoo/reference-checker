// The site's own analytics: GA4 + Plausible, from the owner's connected
// accounts (lib/site-config.json analyticsTags). Server component reads the
// config; the client piece appends the tags after hydration so they never
// delay the tool's first paint, and only on the production domain — the
// preview stays clean. The CSP script-src allowlist already carries both
// analytics families (scripts/csp-script-hosts.mjs).
import siteConfig from "@/lib/site-config.json";
import AnalyticsTags from "@/components/AnalyticsTags";

type Tags = {
  ga4?: string | { id?: string } | null;
  clarity?: string | null;
  gtm?: string | null;
  cloudflare?: string | null;
  plausible?: { src?: string; domain?: string } | null;
};

const ga4Id = (tags: Tags["ga4"]): string | null =>
  typeof tags === "string" ? tags : tags?.id ?? null;

export default function Analytics() {
  const tags = (siteConfig as typeof siteConfig & { analyticsTags?: Tags })
    .analyticsTags;
  const ga4 = ga4Id(tags?.ga4);
  if (
    !ga4 &&
    !tags?.clarity &&
    !tags?.gtm &&
    !tags?.cloudflare &&
    !tags?.plausible?.src
  )
    return null;
  return (
    <AnalyticsTags
      ga4Id={ga4}
      clarity={tags?.clarity ?? null}
      gtm={tags?.gtm ?? null}
      cloudflare={tags?.cloudflare ?? null}
      plausible={tags?.plausible ?? null}
    />
  );
}
