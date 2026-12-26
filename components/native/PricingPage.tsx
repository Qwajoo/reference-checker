import Link from "next/link";
import content from "@/content/pricing.json";
import siteConfig from "@/lib/site-config.json";
import { Closing, Faq, Points, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { Copy } from "@/components/native/copy";
import { RestorePurchase } from "@/components/RestorePurchase";
import { PricingBuyButton } from "@/components/PricingBuyButton";

type Item = { title: string; body: string };
type Row = { cells: string[] };
type PricingData = {
  h1: string;
  heroText: string;
  sections: {
    id: string;
    title: string;
    body?: string;
    items?: Item[];
    steps?: Item[];
    table?: { caption: string; columns: string[]; rows: Row[]; lastCheckedAt?: string };
  }[];
  schema: { "@graph": { "@type": string; mainEntity?: { name: string; acceptedAnswer: { text: string } }[] }[] };
};

const data = content as unknown as PricingData;

const TIER_IDS: Record<string, string> = {
  Starter: "pack-starter",
  Researcher: "pack-standard",
  Pro: "pack-pro",
};

/** One size row per pack: its references, price and price a reference. */
const SIZES: Record<string, { refs: string; per100: string }> = {
  Free: { refs: "3 free checks a day · up to 25 references a check", per100: "Free" },
  Starter: { refs: "2,000 cloud references", per100: "$0.005 per reference" },
  Researcher: { refs: "8,000 cloud references", per100: "$0.0025 per reference" },
  Pro: { refs: "40,000 cloud references", per100: "$0.00125 per reference" },
};

export default function PricingPage() {
  const plans = data.sections.find((s) => s.id === "plans");
  const comparison = data.sections.find((s) => s.id === "comparison");
  const faq = data.sections.find((s) => s.id === "faq");
  const trust = data.sections.find((s) => s.id === "trust");
  const faqEntity = data.schema["@graph"]?.find((g) => g["@type"] === "FAQPage")?.mainEntity ?? [];

  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" tabIndex={-1}>
        <div className="ss-container rc-page-head">
          <h1>{data.h1}</h1>
          <p className="rc-lede"><Copy text={data.heroText} /></p>
        </div>

        {plans ? (
          <Section id={plans.id} title={plans.title}>
            {plans.body ? <p><Copy text={plans.body} /></p> : null}
            <div className="rc-plan-grid">
              {plans.items?.map((item) => {
                const name = item.title.split(" — ")[0];
                const price = item.title.split(" — ").slice(1).join(" — ");
                const tier = TIER_IDS[name];
                return (
                  <article
                    key={name}
                    className={`rc-plan${name === "Researcher" ? " rc-plan-featured" : ""}`}
                    data-shipsite-paywall
                    data-shipsite-moment="pricing"
                    data-shipsite-offer={tier}
                  >
                    {name === "Researcher" ? <p className="rc-plan-flag">Recommended</p> : null}
                    <h2>{name}</h2>
                    <p className="rc-plan-price">{price}</p>
                    <ul className="rc-plan-sizes">
                      {SIZES[name] ? (
                        <li className="rc-plan-size" data-shipsite-plan-option data-product={tier}>
                          <span>{SIZES[name].refs}</span>
                          <span>{price}</span>
                          <span>{SIZES[name].per100}</span>
                        </li>
                      ) : null}
                    </ul>
                    <p className="rc-plan-body"><Copy text={item.body} /></p>
                    {tier ? (
                      <PricingBuyButton tier={tier} name={name} />
                    ) : (
                      <Link className="ss-secondary rc-plan-cta" href="/#ref-split-tool">Start free</Link>
                    )}
                  </article>
                );
              })}
            </div>
            <p className="ss-secondary rc-plan-soon">Every pack is a one-time charge — no renewal, no trial conversion and no recurring billing — and its credits will never expire. The free on-device checker stays free, with no payment and no sign-up.</p>
            <RestorePurchase />
          </Section>
        ) : null}

        {comparison?.table ? (
          <Section id={comparison.id} title={comparison.title} lead={comparison.body}>
            <div className="ss-scroll">
              <table className="ss-table">
                <caption className="ss-visually-hidden">{comparison.table.caption}</caption>
                <thead>
                  <tr>
                    <th scope="col">Pack</th>
                    {comparison.table.columns.map((col) => (
                      <th scope="col" key={col}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {comparison.table.rows.map((row, i) => (
                    <tr key={i}>
                      {row.cells.map((cell, j) =>
                        j === 0 ? (
                          <th scope="row" key={j}>{cell}</th>
                        ) : (
                          <td key={j}>{cell}</td>
                        )
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {comparison.table.lastCheckedAt ? (
              <p className="rc-smallprint">
                Pack facts checked <time dateTime={comparison.table.lastCheckedAt}>{comparison.table.lastCheckedAt}</time>.
              </p>
            ) : null}
          </Section>
        ) : null}

        {(data.sections.filter((s) => !["plans", "comparison", "faq", "trust"].includes(s.id))).map((section) => (
          <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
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
            {section.items?.length ? (
              <Points
                items={section.items.map((item, i) => ({
                  key: item.title ?? String(i),
                  title: item.title,
                  text: item.body,
                }))}
              />
            ) : null}
          </Section>
        ))}

        {faq ? (
          <Section
            id={faq.id}
            title={faq.title}
            lead={faq.body}
            aside={
              plans?.items?.length ? (
                <figure className="rc-pack-aside">
                  <figcaption className="rc-smallprint">The packs, once checkout opens</figcaption>
                  <table className="ss-table rc-pack-table">
                    <thead>
                      <tr><th scope="col">Pack</th><th scope="col">Price</th><th scope="col">Cloud references</th></tr>
                    </thead>
                    <tbody>
                      {plans.items.map((item) => {
                        const name = item.title.split(" — ")[0];
                        const price = item.title.split(" — ").slice(1).join(" — ");
                        const size = SIZES[name];
                        if (!size || name === "Free") return null;
                        return (
                          <tr key={name}>
                            <th scope="row">{name}</th>
                            <td>{price}</td>
                            <td>{size.refs}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </figure>
              ) : undefined
            }
          >
            {faqEntity.length ? (
              <Faq
                items={faqEntity.map((q, i) => ({
                  key: q.name ?? String(i),
                  question: q.name,
                  answer: <Copy text={q.acceptedAnswer.text} />,
                }))}
              />
            ) : null}
          </Section>
        ) : null}

        {trust ? (
          <Section id={trust.id} title={trust.title}>
            <p><Copy text={trust.body ?? ""} /></p>
          </Section>
        ) : null}

        <p className="rc-lede">
          Not sure a citation is real, or whether your reference list matches your in-text citations? Read the{" "}
          <Link href="/citation-checker/">Citation Checker Guide</Link> — how to verify citations are real and correct online —
          before you pick a pack.
        </p>

        <Closing
          title="Check your references free first"
          action={<Link href="/#ref-split-tool" className="ss-secondary">Open the free reference checker</Link>}
        />
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
