import content from "@/content/contact.json";
import siteConfig from "@/lib/site-config.json";
import { Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import ContactForm from "@/components/native/ContactForm";
import { Copy } from "@/components/native/copy";

type ContactData = {
  h1: string;
  heroText: string;
  sections: { id: string; title: string; body?: string; steps?: { title: string; body: string }[] }[];
};

const data = content as unknown as ContactData;

export default function ContactPage() {
  const before = data.sections;
  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main">
        <div className="ss-container rc-page-head">
          <h1>{data.h1}</h1>
          <p className="rc-lede"><Copy text={data.heroText} /></p>
        </div>

        <Section id="write-to-us" title="Write to us">
          <ContactForm />
        </Section>

        {before.map((section) => (
          <Section key={section.id} id={section.id} title={section.title}>
            {section.body ? <p><Copy text={section.body} /></p> : null}
            {section.steps?.length ? (
              <ul className="ss-points">
                {section.steps.map((step, i) => (
                  <li key={i}><span><strong>{step.title}</strong> — {step.body}</span></li>
                ))}
              </ul>
            ) : null}
          </Section>
        ))}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
