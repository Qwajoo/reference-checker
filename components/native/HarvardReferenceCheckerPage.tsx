"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import content from "@/content/harvard-reference-checker.json";
import siteConfig from "@/lib/site-config.json";
import { Closing, Faq, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { ToolResults } from "@/components/ToolResults";
import RefSplit from "@/components/native/RefSplit";
import { Copy } from "@/components/native/copy";
import { uiStringsFor } from "@/lib/ui-strings";

type Item = { title?: string; body: string };
type HarvardData = {
  h1: string;
  heroText: string;
  sections: { id: string; title: string; body?: string; items?: Item[] }[];
  faq: { question: string; answer: string }[];
};

const data = content as unknown as HarvardData;
const strings = uiStringsFor("en");

const WATSON =
  "Watson, J.D. and Crick, F.H.C. (1953) ‘Molecular structure of nucleic acids: a structure for deoxyribose nucleic acid’, Nature, 171(4356), pp. 737–738. doi: 10.1038/171737a0";
const WATSON_WRONG_YEAR = WATSON.replace("(1953)", "(1954)");

function setTextareaValue(el: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export default function HarvardReferenceCheckerPage() {
  const toolRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState(WATSON);
  const [loadedNote, setLoadedNote] = useState("");

  // RefSplit owns the Citation style select; apply Harvard once on mount
  // through the native setter so React's change handler sees the update.
  useEffect(() => {
    const root = toolRef.current;
    if (!root) return;
    const applyHarvard = () => {
      const select = Array.from(root.querySelectorAll("select")).find((candidate) =>
        Array.from(candidate.options).some((option) => /harvard/i.test(option.value) || /harvard/i.test(option.text)),
      );
      if (!select) return false;
      const option = Array.from(select.options).find((opt) => /harvard/i.test(opt.value) || /harvard/i.test(opt.text));
      if (option && select.value !== option.value) {
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
        if (setter) setter.call(select, option.value);
        else select.value = option.value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return true;
    };
    if (applyHarvard()) return;
    const timer = window.setInterval(() => {
      if (applyHarvard()) window.clearInterval(timer);
    }, 80);
    const stop = window.setTimeout(() => window.clearInterval(timer), 5000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, []);

  // Add the chosen fixture without replacing a draft the visitor already wrote.
  const loadIntoTool = (text: string, scroll: boolean) => {
    const root = toolRef.current;
    const box = root?.querySelector("textarea") ?? null;
    if (!box) {
      setLoadedNote("The editor is still starting. Paste the example into the reference box once it appears.");
      return;
    }
    const current = box.value.trim();
    const next = !current ? text : box.value.includes(text) ? box.value : `${box.value.trimEnd()}\n${text}`;
    setTextareaValue(box, next);
    box.focus({ preventScroll: true });
    setLoadedNote("Example added to the editable reference box above. Review it there, then press Check references.");
    if (scroll) document.getElementById("checker")?.scrollIntoView({ block: "start" });
  };

  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" tabIndex={-1}>
        <div className="ss-container rc-page-head" style={{ paddingTop: "12px", paddingBottom: "4px" }}>
          <h1 style={{ fontSize: "clamp(25px, 3.2vw, 34px)", lineHeight: 1.2, margin: 0 }}>{data.h1}</h1>
          <p className="rc-home-hint" style={{ marginTop: "6px", marginBottom: "8px", fontSize: "15px" }}>
            Paste Harvard author–year references, review them locally, and verify publication records when you are ready.
          </p>
        </div>

        <div id="checker" className="ss-container" style={{ scrollMarginTop: "72px" }}>
          <div ref={toolRef}>
            <RefSplit strings={strings} progressive />
          </div>
          <div className="rc-tool-after" style={{ marginTop: "16px" }}>
            <p className="rc-lede" style={{ marginTop: 0 }}><Copy text={data.heroText} /></p>
            <ToolResults
              title="Harvard checked examples"
              samples={[
                {
                  id: "watson-crick-1953",
                  label: "Verified 1953 article",
                  before: <p style={{ margin: "8px 0 0", wordBreak: "break-word" }}>{WATSON}</p>,
                  result: (
                    <div>
                      <p style={{ margin: "8px 0" }}>
                        <span className="verdict-chip verdict-found">Expected: Found</span> when submitted with these details in a credit-based run.
                      </p>
                      <ul style={{ margin: "8px 0 0", paddingLeft: "20px" }}>
                        <li>Authors: J. D. Watson and F. H. C. Crick</li>
                        <li>Year: 1953 · Nature 171(4356), pp. 737–738</li>
                        <li>DOI: <a href="https://doi.org/10.1038/171737a0">10.1038/171737a0</a></li>
                        <li><a href="https://api.crossref.org/works/10.1038/171737a0">Crossref record</a> · <a href="https://pubmed.ncbi.nlm.nih.gov/13054692/">PubMed record</a></li>
                      </ul>
                    </div>
                  ),
                },
                {
                  id: "edited-year-1954",
                  label: "Deliberate year error",
                  before: <p style={{ margin: "8px 0 0", wordBreak: "break-word" }}>{WATSON_WRONG_YEAR}</p>,
                  result: (
                    <div>
                      <p style={{ margin: "8px 0" }}>
                        <span className="verdict-chip verdict-mismatch">Expected: Mismatch</span> the article exists under 1953, so 1954 disagrees with the registered year.
                      </p>
                      <p style={{ margin: "8px 0 0" }}>
                        Edit 1954 back to 1953 in the review box, re-run the check, and confirm the <a href="https://doi.org/10.1038/171737a0">DOI record</a>.
                      </p>
                    </div>
                  ),
                },
              ]}
              labels={{
                sample: "editable fixtures",
                before: "Harvard input",
                result: "Checked output reference",
                tryIt: "Load this example into the checker",
              }}
              onTry={(sampleId) => loadIntoTool(sampleId === "edited-year-1954" ? WATSON_WRONG_YEAR : WATSON, true)}
            />
            <div style={{ marginTop: "20px", padding: "14px", border: "1px solid var(--line)", borderRadius: "var(--radius-inner)", background: "var(--surface)" }}>
              <label htmlFor="harvard-example-draft" style={{ display: "block", fontWeight: 600, marginBottom: "8px" }}>
                Editable Harvard example — change a field, then send it to the checker
              </label>
              <textarea
                id="harvard-example-draft"
                className="rc-source"
                rows={3}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
              <div className="rc-lead-line" style={{ justifyContent: "flex-start", marginTop: "10px", marginBottom: 0 }}>
                <button type="button" className="ss-secondary" onClick={() => loadIntoTool(draft, true)}>
                  Send draft to checker
                </button>
                <button type="button" className="ss-secondary" onClick={() => setDraft(WATSON)}>
                  Reset example
                </button>
              </div>
              {loadedNote ? <p className="rc-count" role="status">{loadedNote}</p> : null}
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
              <div>
                {section.items.map((item, i) => (
                  <div key={item.title ?? i} style={{ marginBottom: "10px" }}>
                    {item.title ? <h3 style={{ fontSize: "18px", margin: "0 0 4px" }}>{item.title}</h3> : null}
                    <p><Copy text={item.body} /></p>
                  </div>
                ))}
              </div>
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
          title="Run a Harvard check on your own list"
          line="Paste your references above, review the Harvard entries locally, and verify publication records only when the fields are clean."
          action={<Link href="#checker" className="ss-primary">Return to the Harvard checker</Link>}
        />
      </main>
      <SiteFooter config={siteConfig} />
    </>
  );
}
