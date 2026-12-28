import Link from "next/link";
import content from "@/content/fake-citation-checker.json";
import siteConfig from "@/lib/site-config.json";
import { Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import RefSplit from "@/components/native/RefSplit";
import { Copy } from "@/components/native/copy";
import { uiStringsFor } from "@/lib/ui-strings";

type Item = { title?: string; body?: string };
type GuideSection = { id: string; title: string; body?: string; items?: Item[] };
type Cta = { label: string; href: string; primary?: boolean };

const data = content as unknown as {
  title: string;
  description: string;
  h1: string;
  heroText: string;
  ctas: Cta[];
  sections: GuideSection[];
};

export default function FakeCitationCheckerPage() {
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" tabIndex={-1}>
        <div className="ss-container rc-page-head">
          <h1>{data.h1}</h1>
        </div>

        <div id="checker" className="ss-container">
          <RefSplit strings={uiStringsFor("en")} />
          <div className="rc-tool-after">
            {data.heroText ? <p className="rc-lede"><Copy text={data.heroText} /></p> : null}
            {data.ctas?.length ? (
              <div className="ss-actions">
                {data.ctas.map((cta) => (
                  <Link key={cta.href + cta.label} href={cta.href} className={cta.primary ? "ss-primary" : "ss-secondary"}>
                    {cta.label}
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        {data.sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title}>
            {section.body?.split(/\n\n+/).filter((block) => block.trim() !== "{{checker}}").map((block, i) => (
              <p key={i}><Copy text={block} /></p>
            ))}
            {section.items?.length ? (
              <Points
                items={section.items.map((item, i) => ({
                  key: item.title ?? String(i),
                  title: item.title,
                  text: <Copy text={item.body ?? ""} />,
                }))}
              />
            ) : null}
          </Section>
        ))}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
