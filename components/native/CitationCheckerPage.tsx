import Link from "next/link";
import content from "@/content/citation-checker.json";
import siteConfig from "@/lib/site-config.json";
import { Closing, Faq, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { Copy } from "@/components/native/copy";

type Item = { title?: string; body: string };
type CitationCheckerData = {
  h1: string;
  heroText: string;
  ctas: { label: string; href: string; primary?: boolean }[];
  sections: { id: string; title: string; body?: string; items?: Item[] }[];
  faq: { question: string; answer: string }[];
};

const data = content as unknown as CitationCheckerData;

export default function CitationCheckerPage() {
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" tabIndex={-1}>
        <div className="ss-container rc-page-head">
          <h1>{data.h1}</h1>
          <p className="rc-lede"><Copy text={data.heroText} /></p>
          <div className="rc-lead-line">
            {data.ctas.map((cta) => (
              <Link key={cta.href} href={cta.href} className={cta.primary ? "ss-primary" : "ss-secondary"}>
                {cta.label}
              </Link>
            ))}
          </div>
          <p>Related APA tool: <Link href="/apa-citation-checker/">APA Citation Checker</Link></p>
        </div>

        {data.sections.map((section) => (
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            lead={section.items?.length ? section.body : undefined}
            aside={section.items?.length ? (
              <nav aria-label="On this page">
                <h3 className="ss-point-title">On this page</h3>
                <ul>
                  {data.sections.map((s) => (
                    <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>
                  ))}
                </ul>
              </nav>
            ) : undefined}
          >
            {section.items?.length ? (
              <Points
                items={section.items.map((item, i) => ({
                  key: item.title ?? String(i),
                  title: item.title,
                  text: <Copy text={item.body} />,
                }))}
              />
            ) : (
              <p><Copy text={section.body ?? ""} /></p>
            )}
          </Section>
        ))}

        <Section id="faq" title="Citation checker questions">
          <Faq
            items={data.faq.map((q, i) => ({
              key: q.question ?? String(i),
              question: q.question,
              answer: <Copy text={q.answer} />,
            }))}
          />
        </Section>

        <Closing
          id="start"
          title="Verify your citations before you submit"
          line={<>Run the free check on the home page, and compare pack sizes on the <Link href="/pricing/">pricing page</Link> when your list needs the deeper verification.</>}
          action={<Link href="/" className="ss-primary">Run a free citation check</Link>}
        />
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
