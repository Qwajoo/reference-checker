import { Section } from "@/components/Layout";
import { Copy } from "@/components/native/copy";

export type LegalSection = { id: string; title: string; body?: string; steps?: { title: string; body: string }[] };

/** The prose body every legal page renders: its approved sections, in order, links live. */
export default function LegalBody({ sections }: { sections: LegalSection[] }) {
  return (
    <>
      {sections.map((section) => (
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
    </>
  );
}
