import Link from "next/link";
import content from "@/content/apa-citation-checker.json";
import siteConfig from "@/lib/site-config.json";
import { Cards, Closing, Faq, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import RefSplit from "@/components/native/RefSplit";
import { Copy } from "@/components/native/copy";
import { uiStringsFor } from "@/lib/ui-strings";

type Item = { title?: string; body: string };
type ApaData = {
  h1: string;
  heroText: string;
  ctas: { label: string; href: string; primary?: boolean }[];
  sections: { id: string; title: string; body?: string; items?: Item[] }[];
  faq: { question: string; answer: string }[];
};

const data = content as unknown as ApaData;
const strings = uiStringsFor("en");

export default function ApaCitationCheckerPage() {
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" tabIndex={-1}>
        <div className="ss-container rc-page-head">
          <h1>{data.h1}</h1>
        </div>

        <div id="checker" className="ss-container" style={{ scrollMarginTop: "96px" }}>
          <RefSplit strings={strings} />
          <div className="rc-tool-after">
            <p className="rc-lede"><Copy text={data.heroText} /></p>
            <div className="rc-lead-line" style={{ justifyContent: "flex-start", gap: "12px", marginTop: "20px" }}>
              {data.ctas.map((cta) => (
                <Link key={`${cta.href}-${cta.label}`} href={cta.href} className={cta.primary ? "ss-primary" : "ss-secondary"}>
                  {cta.label}
                </Link>
              ))}
            </div>
          </div>
        </div>

        {data.sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title}>
            {section.body
              ? section.body.split(/\n\n+/).map((para, i) => (
                  <p key={i}><Copy text={para} /></p>
                ))
              : null}
            {section.items?.length ? (
              <Cards>
                {section.items.map((item, i) => (
                  <div key={item.title ?? i} className="ss-point">
                    {item.title ? <h3 className="ss-point-title">{item.title}</h3> : null}
                    <p><Copy text={item.body} /></p>
                  </div>
                ))}
              </Cards>
            ) : null}
          </Section>
        ))}

        <Section id="faq" title="FAQ">
          <Faq
            items={data.faq.map((q, i) => ({
              key: q.question ?? String(i),
              question: q.question,
              answer: <Copy text={q.answer} />,
            }))}
          />
        </Section>

        <Closing
          title="Add your references first"
          line="Paste your APA reference list into the checker above and run the check before you submit."
          action={<Link href="#checker" className="ss-primary">{strings.primaryLabel}</Link>}
        />
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
