import content from "@/content/cookies.json";
import siteConfig from "@/lib/site-config.json";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import LegalBody from "@/components/native/LegalBody";

type LegalData = { h1: string; heroText: string; sections: Parameters<typeof LegalBody>[0]["sections"] };
const data = content as unknown as LegalData;

export default function CookiesPage() {
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" tabIndex={-1}>
        <div className="ss-container rc-page-head">
          <h1>{data.h1}</h1>
          <p className="rc-lede">{data.heroText}</p>
        </div>
        <LegalBody sections={data.sections} />
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
