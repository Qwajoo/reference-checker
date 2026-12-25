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
          <Section
            key={section.id}
            id={section.id}
            title={section.title}
            aside={
              section.steps?.length ? (
                <figure className="ss-figure">
                  <table className="ss-table">
                    <caption>What to send, at a glance</caption>
                    <thead><tr><th scope="col">You are asking about</th><th scope="col">Include</th></tr></thead>
                    <tbody>
                      {section.steps.map((step, i) => (
                        <tr key={i}><th scope="row">{step.title}</th><td>{step.body}</td></tr>
                      ))}
                    </tbody>
                  </table>
                  <figcaption>Copy the same details into the form above.</figcaption>
                </figure>
              ) : undefined
            }
          >
            {section.body ? <p><Copy text={section.body} /></p> : null}
          </Section>
        ))}
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
