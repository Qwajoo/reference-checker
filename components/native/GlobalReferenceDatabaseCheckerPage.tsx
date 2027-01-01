import Link from "next/link";
import content from "@/content/global-reference-database-checker.json";
import siteConfig from "@/lib/site-config.json";
import { Cards, Faq, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import RefSplit from "@/components/native/RefSplit";
import { Copy } from "@/components/native/copy";
import { uiStringsFor } from "@/lib/ui-strings";

type Item = { title?: string; body: string };
type GlobalData = {
  h1: string;
  heroText: string;
  ctas: { label: string; href: string; primary?: boolean }[];
  sections: { id: string; title: string; body?: string; items?: Item[] }[];
  faq: { question: string; answer: string }[];
};

const data = content as unknown as GlobalData;
const strings = uiStringsFor("en");

export default function GlobalReferenceDatabaseCheckerPage() {
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" tabIndex={-1}>
        <div className="ss-container rc-page-head">
          <h1>{data.h1}</h1>
          <p className="rc-lede">Paste a reference list or load the sample, then choose Harvard or IEEE in Citation style.</p>
        </div>

        <div id="checker" className="ss-container" style={{ scrollMarginTop: "96px" }}>
          <RefSplit strings={strings} progressive />
          <div className="rc-tool-after">
            <p className="rc-lede"><Copy text={data.heroText} /></p>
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
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
