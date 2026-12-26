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
type HomeTable = {
  caption?: string;
  columns?: string[];
  rows?: { cells?: string[] }[];
};
type HomeSection = { id: string; title: string; body?: string; items?: Item[]; steps?: Item[]; table?: HomeTable };

const CHIP_ORDER = ["verdict-found", "verdict-mismatch", "verdict-notfound", "verdict-retracted"];
const EXAMPLE_CHIPS = ["verdict-mismatch", "verdict-retracted", "verdict-notfound"];

const data = content as unknown as {
  title: string;
  description: string;
  h1: string;
  hint?: string;
  updated?: string;
  heroText?: string;
  answers?: HomeSection[];
  sections?: HomeSection[];
  faq?: { question: string; answer: string }[];
  schema?: unknown;
};

export default function HomePage() {
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" tabIndex={-1}>
        <div className="ss-container rc-home-hero">
          <h1 className="rc-home-h1">{data.h1}</h1>
          {data.hint ? <p className="rc-home-hint">{data.hint}</p> : null}
        </div>
        <RefSplit strings={uiStringsFor("en")} />
        {data.heroText ? (
          <div className="ss-container">
            <p className="rc-home-intro"><Copy text={data.heroText} /></p>
            {data.updated ? (
              <p className="rc-smallprint rc-updated">Last updated: <time dateTime={data.updated}>{data.updated}</time></p>
            ) : null}
          </div>
        ) : null}

        {(data.answers ?? []).map((section) => (
          <Section key={section.id} id={section.id} title={section.title}>
            {section.body ? <p><Copy text={section.body} /></p> : null}
            {section.table ? (
              <figure className="rc-example-figure">
                <div className="ss-scroll">
                <table className="ss-table rc-pack-table">
                  <caption>{section.table.caption}</caption>
                  <thead><tr>{section.table.columns?.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
                  <tbody>{section.table.rows?.map((row, i) => (
                    <tr key={i}>{row.cells?.map((cell, j) => (
                      j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>
                    ))}</tr>
                  ))}</tbody>
                </table>
                </div>
              </figure>
            ) : null}
            {section.steps?.length ? (
              <Points
                ordered
                items={section.steps.map((step, i) => ({
                  key: step.title ?? String(i),
                  title: <span><span className="rc-step-n" aria-hidden="true">{i + 1}</span>{step.title}</span>,
                  text: <Copy text={step.body ?? ""} />,
                }))}
              />
            ) : null}
            {section.items?.length && section.id === "full-check" ? (
              <figure className="rc-example-figure">
                <div className="ss-scroll">
                  <table className="ss-table rc-pack-table">
                    <caption>What the full check covers, entry by entry</caption>
                    <thead><tr><th scope="col">Checked</th><th scope="col">What it catches</th></tr></thead>
                    <tbody>{section.items.map((item, i) => (
                      <tr key={item.title ?? String(i)}>
                        <th scope="row">{item.title}</th>
                        <td><Copy text={item.body ?? ""} /></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </figure>
            ) : section.items?.length ? (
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

        <details className="rc-depth">
          <summary>Full detail — what the check covers, how a result reads, a worked example, who uses it, limits</summary>
        {(data.sections ?? []).map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
            {section.id === "who-its-for" ? (
              <img
                className="rc-who-img"
                src="/images/who-desk.png"
                alt="Abstract rows of muted lines, each ending in a small coloured dot"
                width={800}
                height={600}
                loading="lazy"
              />
            ) : null}
            {section.steps?.length ? (
              <Points
                ordered
                items={section.steps.map((step, i) => ({
                  key: step.title ?? String(i),
                  title: <span><span className="rc-step-n" aria-hidden="true">{i + 1}</span>{step.title}</span>,
                  text: step.body,
                }))}
              />
            ) : null}
            {section.id === "worked-example" ? (
              <figure className="rc-example-figure">
                <figcaption className="rc-smallprint">A checked list, as the result view shows it — three of the sample entries:</figcaption>
                <ul className="rc-example-list">
                  {[
                    { chip: EXAMPLE_CHIPS[0], line: "Nakamura T, et al. (2019). J Clin Periodontol. doi:10.1111/jcpe.13012" },
                    { chip: EXAMPLE_CHIPS[1], line: "Vasquez L, et al. (2011). Invest New Drugs. doi:10.1007/s10637-010-9580-0" },
                    { chip: EXAMPLE_CHIPS[2], line: "Okafor C, et al. (2023). Brit J Oral Surg. — no matching record" },
                  ].map((row, i) => (
                    <li key={i} className="rc-example-row">
                      <span className={`verdict-chip ${row.chip}`}>{row.chip === "verdict-mismatch" ? "Mismatch" : row.chip === "verdict-retracted" ? "Retracted" : "Not found"}</span>
                      <code className="rc-example-ref">{row.line}</code>
                    </li>
                  ))}
                </ul>
              </figure>
            ) : null}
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
            {section.table ? (
              <figure className="rc-example-figure">
                <div className="ss-scroll">
                <table className="ss-table rc-pack-table">
                  <caption>{section.table.caption}</caption>
                  <thead><tr>{section.table.columns?.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
                  <tbody>{section.table.rows?.map((row, i) => (
                    <tr key={i}>{row.cells?.map((cell, j) => (
                      j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>
                    ))}</tr>
                  ))}</tbody>
                </table>
                </div>
              </figure>
            ) : null}
          </Section>
        ))}
        </details>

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
