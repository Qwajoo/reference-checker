import Link from "next/link";
import content from "@/content/home.json";
import siteConfig from "@/lib/site-config.json";
import { Closing, Faq, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import RefSplit from "@/components/native/RefSplit";
import { uiStringsFor } from "@/lib/ui-strings";

type Md = { text: string; href: string };
/** Render the one approved markdown link shape `[text](href)` in an approved copy string. */
function inlineLinks(text: string): Array<string | Md> {
  const parts: Array<string | Md> = [];
  const re = /\[([^\]]+)\]\(([^)]+)\)/g;
  let i = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > i) parts.push(text.slice(i, m.index));
    parts.push({ text: m[1], href: m[2] });
    i = m.index + m[0].length;
  }
  if (i < text.length) parts.push(text.slice(i));
  return parts;
}

function Copy({ text }: { text: string }) {
  return (
    <>
      {inlineLinks(text).map((part, i) =>
        typeof part === "string" ? part : (
          <Link key={i} href={part.href}>{part.text}</Link>
        )
      )}
    </>
  );
}

type Item = { title?: string; body?: string };
type HomeSection = { id: string; title: string; body?: string; items?: Item[] };

const CHIP_ORDER = ["verdict-found", "verdict-mismatch", "verdict-notfound", "verdict-retracted"];

const data = content as unknown as {
  title: string;
  description: string;
  h1: string;
  heroText?: string;
  sections?: HomeSection[];
  faq?: { question: string; answer: string }[];
  schema?: unknown;
};

export default function HomePage() {
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <div className="ss-container rc-home-hero">
          <h1 className="rc-home-h1">{data.h1}</h1>
        </div>
        <RefSplit strings={uiStringsFor("en")} />
        {data.heroText ? (
          <div className="ss-container">
            <p className="rc-home-intro"><Copy text={data.heroText} /></p>
          </div>
        ) : null}

        {(data.sections ?? []).map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
            {section.items?.length ? (
              <Points
                items={section.items.map((item, i) => ({
                  key: item.title ?? String(i),
                  title: section.id === "result-states" && i < CHIP_ORDER.length
                    ? <span className={`verdict-chip ${CHIP_ORDER[i]}`}>{item.title}</span>
                    : item.title,
                  text: item.body,
                }))}
              />
            ) : null}
          </Section>
        ))}

        {data.faq?.length ? (
          <Section id="faq" title="Frequently asked questions">
            <Faq items={data.faq.map((f, i) => ({ key: f.question ?? String(i), question: f.question, answer: <Copy text={f.answer} /> }))} />
          </Section>
        ) : null}

        <Closing
          title="Ready to check your references?"
          line={data.heroText ? undefined : undefined}
          action={<Link href="#ref-split-tool" className="ss-secondary">Paste your reference list above</Link>}
        />
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
