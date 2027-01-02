"use client";

import { useEffect, useRef, useState } from "react";
import content from "@/content/global-reference-database-checker.json";
import siteConfig from "@/lib/site-config.json";
import { Cards, Faq, Section } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import RefSplit, { splitRefs } from "@/components/native/RefSplit";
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

const REF_HEADING_RE = /^(?:#{1,4}\s*)?(?:(?:\d+\.?(?:\d+)?|[IVX]+)[.)]?\s+)?(?:references|reference list|bibliography|works cited|literature cited|参考文献|引用文献|参考文献列表|参考资料)\s*:?\s*$/i;
const BODY_HEADING_RE = /^(?:#{1,4}\s*)?(?:\d+(?:\.\d+)*[.)]?\s+)?(?:abstract|introduction|justification|background|literature review|related work|methods?|methodology|materials and methods|results?|results and discussion|discussion|conclusions?|recommendations|limitations|acknowledg(?:e)?ments?|appendix|supplementary material|摘要|引言|背景|文献综述|正文|方法|研究方法|结果|讨论|结论|致谢|附录)\s*:?\s*$/i;
const BACK_MATTER_HEADING_RE = /^(?:appendix(?:\s+[a-z0-9]+)?|acknowledg(?:e)?ments?|supplementary\s+(?:material|information)|about the authors?|author contributions|声明|附录|致谢)\s*:?\s*$/i;

const hasYearOrId = (text: string) =>
  /\b(?:18|19|20)\d{2}[a-z]?\b/.test(text) ||
  /\b10\.\d{4,9}\/\S+/.test(text) ||
  /doi\.org\//i.test(text) ||
  /arxiv\.org\/abs\//i.test(text);

function looksLikeReferenceEntry(text: string): boolean {
  const t = text.trim();
  if (t.length < 25 || BODY_HEADING_RE.test(t) || BACK_MATTER_HEADING_RE.test(t)) return false;
  return hasYearOrId(t);
}

function findReferenceHeading(raw: string): { index: number; lines: string[] } {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  let index = -1;
  for (let i = 0; i < lines.length; i++) {
    if (REF_HEADING_RE.test(lines[i].trim())) index = i;
  }
  return { index, lines };
}

type ScopeDecision =
  | { kind: "list" }
  | { kind: "extracted"; text: string; count: number }
  | { kind: "uncertain"; candidates: { text: string; selected: boolean }[]; warning: string };

function classifyInput(raw: string): ScopeDecision {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: "list" };
  const { index, lines } = findReferenceHeading(trimmed);

  if (index >= 0) {
    const after = lines.slice(index + 1).join("\n").trim();
    const afterEntries = splitRefs(after).filter((entry) => {
      const t = entry.trim();
      return t.length >= 20 && !BACK_MATTER_HEADING_RE.test(t) && !BODY_HEADING_RE.test(t);
    });
    if (afterEntries.length > 0) {
      const text = afterEntries.join("\n\n");
      return { kind: "extracted", text, count: afterEntries.length };
    }
    return {
      kind: "uncertain",
      candidates: buildCandidates(trimmed),
      warning: "A References heading was found, but no clear reference entries followed it. Review the parsed items below and select only the references to check.",
    };
  }

  const nonEmptyLines = lines.map((l) => l.trim()).filter(Boolean);
  const bodyHeadingCount = nonEmptyLines.filter((l) => BODY_HEADING_RE.test(l)).length;
  const entries = splitRefs(trimmed);
  const refLikeCount = entries.filter(looksLikeReferenceEntry).length;
  const ratio = entries.length ? refLikeCount / entries.length : 0;
  const looksLikeFullDocument =
    bodyHeadingCount >= 2 ||
    (bodyHeadingCount >= 1 && trimmed.length > 900) ||
    (trimmed.length > 2000 && ratio < 0.4);

  if (looksLikeFullDocument) {
    return {
      kind: "uncertain",
      candidates: buildCandidates(trimmed),
      warning: "This upload looks like a full document rather than a reference list, and no reliable References / Bibliography heading was found. Select the entries you want to check below — title, author and body lines are left unchecked by default.",
    };
  }

  return { kind: "list" };
}

function buildCandidates(raw: string): { text: string; selected: boolean }[] {
  const cleaned = raw.replace(/\r\n?/g, "\n");
  const nonEmptyLines = cleaned.split("\n").map((l) => l.trim()).filter(Boolean);
  let parts = splitRefs(cleaned);
  if (parts.length <= 2 && nonEmptyLines.length >= 6) {
    parts = nonEmptyLines.map((line) => line.replace(/^\s*(?:\[\d{1,3}\]|\d{1,3}[.)])\s+/, ""));
  }
  return parts.map((text) => ({ text, selected: looksLikeReferenceEntry(text) }));
}

function writeTextarea(textarea: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(textarea), "value")?.set;
  if (setter) setter.call(textarea, value);
  else textarea.value = value;
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}

function ReferenceCheckerScoped() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const allowRunRef = useRef(false);
  const [pending, setPending] = useState<{
    candidates: { text: string; selected: boolean }[];
    warning: string;
  } | null>(null);
  const [scopeNotice, setScopeNotice] = useState("");

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const triggerRun = (textarea: HTMLTextAreaElement, button: HTMLButtonElement, value: string) => {
      writeTextarea(textarea, value);
      window.setTimeout(() => {
        allowRunRef.current = true;
        button.click();
        window.setTimeout(() => {
          allowRunRef.current = false;
        }, 0);
      }, 60);
    };

    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      const button = target?.closest<HTMLButtonElement>("button[data-tool-primary]");
      if (!button || !wrap.contains(button)) return;
      if (allowRunRef.current) {
        allowRunRef.current = false;
        return;
      }
      const textarea = wrap.querySelector<HTMLTextAreaElement>("textarea[data-tool-input='source']");
      if (!textarea) return;
      const decision = classifyInput(textarea.value);
      if (decision.kind === "list") return;

      event.preventDefault();
      event.stopPropagation();

      if (decision.kind === "extracted") {
        setPending(null);
        setScopeNotice(
          `Full document detected: extracted ${decision.count} reference ${decision.count === 1 ? "entry" : "entries"} from the References section. Title, authors and body text were excluded.`
        );
        triggerRun(textarea, button, decision.text);
        return;
      }

      setScopeNotice("");
      setPending({ candidates: decision.candidates, warning: decision.warning });
    };

    wrap.addEventListener("click", onClick, true);
    return () => wrap.removeEventListener("click", onClick, true);
  }, []);

  const confirmSelection = () => {
    const wrap = wrapRef.current;
    if (!wrap || !pending) return;
    const selected = pending.candidates.filter((c) => c.selected).map((c) => c.text);
    if (!selected.length) return;
    const textarea = wrap.querySelector<HTMLTextAreaElement>("textarea[data-tool-input='source']");
    const button = wrap.querySelector<HTMLButtonElement>("button[data-tool-primary]");
    if (!textarea || !button) return;
    const count = selected.length;
    setPending(null);
    setScopeNotice(`Checking ${count} selected reference ${count === 1 ? "entry" : "entries"} from your confirmed selection.`);
    writeTextarea(textarea, selected.join("\n\n"));
    window.setTimeout(() => {
      allowRunRef.current = true;
      button.click();
      window.setTimeout(() => {
        allowRunRef.current = false;
      }, 0);
    }, 60);
  };

  const selectedCount = pending ? pending.candidates.filter((c) => c.selected).length : 0;

  return (
    <div ref={wrapRef}>
      {scopeNotice ? (
        <p className="rc-notice" role="status" style={{ marginBottom: "0.75rem" }}>
          {scopeNotice}
        </p>
      ) : null}

      <RefSplit strings={strings} progressive />

      {pending ? (
        <div
          role="dialog"
          aria-modal="false"
          aria-labelledby="rc-doc-scope-title"
          style={{
            marginTop: "1rem",
            padding: "1rem",
            border: "1px solid currentColor",
            borderRadius: "var(--ss-radius, 12px)",
          }}
        >
          <h2 id="rc-doc-scope-title" style={{ fontSize: "1.1rem", marginTop: 0 }}>
            Confirm the references to check
          </h2>
          <p>{pending.warning}</p>
          <p>
            {selectedCount} of {pending.candidates.length} parsed items selected. Edit the list in the text box above instead if you prefer.
          </p>
          <div style={{ maxHeight: "260px", overflowY: "auto", display: "grid", gap: "0.5rem" }}>
            {pending.candidates.map((candidate, i) => (
              <label key={i} style={{ display: "flex", gap: "0.5rem", alignItems: "flex-start" }}>
                <input
                  type="checkbox"
                  checked={candidate.selected}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setPending((prev) => prev
                      ? { ...prev, candidates: prev.candidates.map((c, j) => (j === i ? { ...c, selected: checked } : c)) }
                      : prev);
                  }}
                />
                <span style={{ overflowWrap: "anywhere" }}>{candidate.text}</span>
              </label>
            ))}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginTop: "0.75rem" }}>
            <button type="button" className="ss-primary" disabled={selectedCount === 0} onClick={confirmSelection}>
              Check {selectedCount} selected {selectedCount === 1 ? "entry" : "entries"}
            </button>
            <button
              type="button"
              className="ss-secondary"
              onClick={() => setPending((prev) => prev
                ? { ...prev, candidates: prev.candidates.map((c) => ({ ...c, selected: true })) }
                : prev)}
            >
              Select all
            </button>
            <button type="button" className="ss-secondary" onClick={() => setPending(null)}>
              Cancel and edit text
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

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
          <ReferenceCheckerScoped />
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
