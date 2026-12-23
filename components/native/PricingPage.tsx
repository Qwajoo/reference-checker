import Link from "next/link";
import content from "@/content/pricing.json";
import { Closing, Faq, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { Copy } from "@/components/native/copy";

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
    table?: { caption: string; columns: string[]; rows: Row[]; lastCheckedAt?: string };
  }[];
  schema: { "@graph": { "@type": string; mainEntity?: { name: string; acceptedAnswer: { text: string } }[] }[] };
};

const data = content as unknown as PricingData;

const TIER_IDS: Record<string, string> = {
  Starter: "starter",
  Standard: "standard",
  Pro: "pro",
};

function checkoutHref(tier: string) {
  return `/api/pay/checkout?plan=${tier}`;
}

export default function PricingPage() {
  const plans = data.sections.find((s) => s.id === "plans");
  const comparison = data.sections.find((s) => s.id === "comparison");
  const faq = data.sections.find((s) => s.id === "faq");
  const trust = data.sections.find((s) => s.id === "trust");
  const faqEntity = data.schema["@graph"]?.find((g) => g["@type"] === "FAQPage")?.mainEntity ?? [];

  return (
    <>
      <SiteHeader />
      <main id="main">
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
                  <article key={name} className={`rc-plan${name === "Standard" ? " rc-plan-featured" : ""}`}>
                    {name === "Standard" ? <p className="rc-plan-flag">Recommended</p> : null}
                    <h2>{name}</h2>
                    <p className="rc-plan-price">{price}</p>
                    <p className="rc-plan-body"><Copy text={item.body} /></p>
                    {tier ? (
                      <a
                        className="ss-primary rc-plan-cta"
                        href={checkoutHref(tier)}
                        data-shipsite-checkout
                        data-product={tier}
                        data-shipsite-cta
                        data-shipsite-moment="page"
                        data-shipsite-offer={tier}
                      >
                        Get {name} — {price.replace(" once", "")}
                      </a>
                    ) : (
                      <Link className="ss-secondary rc-plan-cta" href="/#ref-split-tool">Start free</Link>
                    )}
                  </article>
                );
              })}
            </div>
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

        {faq ? (
          <Section id={faq.id} title={faq.title} lead={faq.body}>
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

        <Closing
          title="Check your references free first"
          action={<Link href="/#ref-split-tool" className="ss-secondary">Open the free reference checker</Link>}
        />
      </main>
      <SiteFooter />
    </>
  );
}
