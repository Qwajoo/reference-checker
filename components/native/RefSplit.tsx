"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { Dropzone, Field, Fields, PrimaryAction, ToolFrame } from "@/components/Layout";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";

export type RcEntry = { text: string; flags: string[] };

const MAX_FREE_REFS = 25;
const MAX_FREE_RUNS = 3;
const UNLOCKED_FREE = 5;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

const SAMPLE = [
  "Nguyen, T. (2019). Data integrity in longitudinal studies.",
  "Foundations of Citing, 4(2), 1-20.",
  "",
  "Okafor, C. (2023). Retraction watch in practice. Journal of Scholarly Ethics, 8(1), 33-47.",
  "",
  "SMITH, J AND LEE, A. (2020). CITING WELL: A REVIEW OF THE EVIDENCE.",
  "Journal of References, 12(3), 45-58.",
  "",
  "1. Patel, R. (2018). Meta-analysis of citation errors. Review of Methods, 2(4), 9-21.",
  "2. Dubois, M. (2022). Citation hygiene for graduate students.",
].join("\n");

/** Split pasted text into entries: blank lines always split; a single newline
 * also starts a new entry when the line looks like a fresh reference (numbering
 * prefix, author surname + initials/name with a year, author + (year), or a
 * year start) while indented, DOI/URL and volume/page lines stay continuations
 * of the entry above. */
/** Strip a list-numbering prefix and trim; applied to every entry the
 * splitter produces. */
const cleanRef = (e: string) =>
  e.replace(/^\s*(\d{1,3}\s*[.)]\s+|\[\d{1,3}\]\s+|[-•*]\s+|•\s+)/, "").trim();

/** Scope a whole uploaded document to its reference list: use the text after
 * the last References/Bibliography/Works Cited heading. Returns the original
 * text and found=false when no such heading exists. */
const SECTION_HEADING_RE = /^(references|reference list|bibliography|works cited|literature cited)\s*:?\s*$/i;
export function extractReferenceSection(raw: string): { text: string; found: boolean } {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  let idx = -1;
  for (let i = 0; i < lines.length; i++) if (SECTION_HEADING_RE.test(lines[i].trim())) idx = i;
  if (idx >= 0 && idx < lines.length - 1) {
    const after = lines.slice(idx + 1).join("\n").trim();
    if (after.length > 40) return { text: after, found: true };
  }
  return { text: raw, found: false };
}

/** Generator form of the splitter so the checker can stream entries one at a
 * time (progress, cancel, timeout) without changing the results. */
export function* splitRefsGen(raw: string): Generator<string> {
  const text = raw.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").trim();
  if (!text) return;

  const numberedRe = /^(?:\[\d{1,3}\]|\d{1,3}[.)])\s+|^[-•*]\s+/;
  const urlOrDoiRe = /^(?:https?:\/\/|doi\.org\/|doi:)/i;
  const volPageRe = /^(?:vol\.|no\.|pp?\.)\s*\d|^\d{1,3}\(\d+\)/i;
  const hasYearRe = /\b(?:18|19|20)\d{2}[a-z]?\b/;

  const looksLikeNewReference = (t: string): boolean => {
    if (numberedRe.test(t) || /^\(\d{4}[a-z]?\)/.test(t)) return true;
    // "Surname, X." or "Surname, X. Y." — not a mid-author-list "Smith, J., & ..."
    const initialAuthor = /^[\p{Lu}][\p{L}'’-]*(?:[\s-][\p{L}'’-]+)*,\s*[\p{Lu}]\.(?:\s*[\p{Lu}]\.)*/u.test(t);
    if (initialAuthor && !/^[\p{Lu}][\p{L}'’-]*(?:[\s-][\p{L}'’-]+)*,\s*[\p{Lu}]\.(?:\s*,|\s+&\s*)/u.test(t)) {
      return true;
    }
    const hasYear = hasYearRe.test(t);
    // "Surname, First." (MLA / Chicago) — require a year on the line so a
    // wrapped place-publisher line like "New York, Penguin Books." stays joined.
    const fullNameAuthor = /^[\p{Lu}][\p{L}'’-]+(?:[\s-][\p{L}'’-]+)*,\s*[\p{Lu}][\p{L}'’-]{1,30}(?:\s+[\p{Lu}]\.)?\./u.test(t);
    if (fullNameAuthor && hasYear) return true;
    // Corporate / institutional author before "(year)": "World Health Organization. (2021)."
    if (/^[\p{Lu}][\p{L}'’&-]+(?:\s+[\p{L}'’&-]+){0,10}\.?\s*\(\d{4}[a-z]?\)/u.test(t)) return true;
    return false;
  };

  const prevComplete = (cur: string) =>
    /[.!?”")\]]\s*$/.test(cur) || urlOrDoiRe.test(cur) || /\S+\.(?:org|com|net)\/\S+$/i.test(cur) || /\b\d{4}[a-z]?\)?\.?$/.test(cur);

  const paras = text.split(/\n\s*\n+/);
  for (const para of paras) {
    const lines = para.split("\n").filter((l) => l.trim());
    let current = "";
    for (const line of lines) {
      const t = line.trim();
      const numbered = numberedRe.test(t);
      const indented = /^[ \t]/.test(line);
      const continuationOnly = indented || urlOrDoiRe.test(t) || volPageRe.test(t);
      const strongAuthorYear = /\(\d{4}[a-z]?\)/.test(t) && looksLikeNewReference(t);
      const isNew =
        !current ||
        (numbered && t.length > 8) ||
        (!continuationOnly && looksLikeNewReference(t) && (prevComplete(current) || strongAuthorYear));
      if (isNew) {
        if (current) yield cleanRef(current);
        current = t;
      } else {
        current = `${current} ${t}`;
      }
    }
    if (current) yield cleanRef(current);
  }
}

export function splitRefs(raw: string): string[] {
  return Array.from(splitRefsGen(raw)).filter(Boolean);
}

/** The free pass's own heuristics: no year, all-caps title, truncated text,
 * a duplicate of an earlier entry. */
export function checkEntry(entry: string, seen: Set<string>): string[] {
  const flags: string[] = [];
  if (!/\b(19|20)\d{2}\b/.test(entry)) flags.push("no year");
  if (/\.\.\.\s*$|\u2026\s*$/.test(entry) || !/[.!?)\d"”]\s*$/.test(entry)) flags.push("looks truncated");
  if (/(?:^|\.\s+)([A-Z][A-Z ,&-]{18,})\./.test(entry)) flags.push("title in all caps");
  const key = entry.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (seen.has(key)) flags.push("duplicate entry");
  else seen.add(key);
  return flags;
}

export function analyze(raw: string): RcEntry[] {
  const seen = new Set<string>();
  return splitRefs(raw).map((text) => ({ text, flags: checkEntry(text, seen) }));
}

/* File readers: text-based PDF (BT/ET text operators, Flate pages), DOCX
 * (word/document.xml out of the zip), BibTeX/TXT/TeX direct. */
async function inflate(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
  return await new Response(stream).text();
}

/* Real PDF text extraction with pdf.js (handles Flate streams, object
 * streams, subset fonts and hex strings the operator sweep cannot read). */
type PdfjsModule = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfjsModule> | null = null;
async function loadPdfjs(): Promise<PdfjsModule> {
  pdfjsPromise ??= import("pdfjs-dist").then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "../../node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url
    ).toString();
    return pdfjs;
  });
  return pdfjsPromise;
}

async function pdfText(buf: ArrayBuffer): Promise<string> {
  const pdfjs = await loadPdfjs();
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buf),
    cMapUrl: "/pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    wasmUrl: "/pdfjs/wasm/",
  }).promise;
  try {
    const pages = Math.min(doc.numPages, 80);
    const parts: string[] = [];
    for (let i = 1; i <= pages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let line = "";
      for (const item of content.items) {
        if ("str" in item) {
          line += item.str + (item.hasEOL ? "\n" : " ");
        }
      }
      parts.push(line);
    }
    return parts.join("\n").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
  } finally {
    void doc.cleanup();
  }
}

async function docxText(buf: ArrayBuffer): Promise<string> {
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  let p = view.byteLength - 22;
  for (; p >= 0; p--) if (view.getUint32(p, true) === 0x06054b50) break;
  if (p < 0) throw new Error("bad zip");
  const count = view.getUint16(p + 10, true);
  let q = view.getUint32(p + 16, true);
  for (let i = 0; i < count; i++) {
    if (view.getUint32(q, true) !== 0x02014b50) break;
    const method = view.getUint16(q + 10, true);
    const csize = view.getUint32(q + 20, true);
    const nlen = view.getUint16(q + 28, true);
    const elen = view.getUint16(q + 30, true);
    const clen = view.getUint16(q + 32, true);
    const lho = view.getUint32(q + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(q + 46, q + 46 + nlen));
    if (/^word\/document\.xml$/.test(name)) {
      const ho = lho;
      const fnlen = view.getUint16(ho + 26, true);
      const exlen = view.getUint16(ho + 28, true);
      const dataStart = ho + 30 + fnlen + exlen;
      const data = bytes.subarray(dataStart, dataStart + csize);
      let xml: string;
      if (method === 0) xml = new TextDecoder().decode(data);
      else xml = await inflate(data);
      return xml
        .replace(/<\/w:p>/g, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');
    }
    q += 46 + nlen + elen + clen;
  }
  throw new Error("no document.xml");
}

export default function RefSplit({ strings: t, inlineUnlockNotice = false, progressive = false }: { strings: UiStrings; inlineUnlockNotice?: boolean; progressive?: boolean }) {
  const [tab, setTab] = useState<"paste" | "upload">("paste");
  const [source, setSource] = useState("");
  const [style, setStyle] = useState("apa7");
  const [fileName, setFileName] = useState("");
  const [over, setOver] = useState(false);
  const [state, setState] = useState<"idle" | "working" | "success" | "error">("idle");
  const [error, setError] = useState("");
  const [entries, setEntries] = useState<RcEntry[] | null>(null);
  const [notice, setNotice] = useState("");
  const [runs, setRuns] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const [progress, setProgress] = useState<{ n: number; total: number } | null>(null);
  const cancelledRef = useRef(false);

  const ready = source.trim().length > 4;
  const flagged = entries ? entries.filter((e) => e.flags.length).length : 0;
  const truncated = Boolean(entries && entries.length > UNLOCKED_FREE);
  const freeToday = runs >= MAX_FREE_RUNS;

  const todayCount = useCallback(() => {
    try {
      const day = new Date().toISOString().slice(0, 10);
      const stored = JSON.parse(localStorage.getItem("rc-free-runs") ?? "{}");
      return stored.day === day ? Number(stored.n) || 0 : 0;
    } catch { return 0; }
  }, []);

  const bumpRuns = useCallback(() => {
    const day = new Date().toISOString().slice(0, 10);
    try {
      const stored = JSON.parse(localStorage.getItem("rc-free-runs") ?? "{}");
      const n = stored.day === day ? (Number(stored.n) || 0) + 1 : 1;
      localStorage.setItem("rc-free-runs", JSON.stringify({ day, n }));
      setRuns(n);
    } catch { setRuns((r) => r + 1); }
  }, []);

  const readFile = useCallback(async (file: File) => {
    setError(""); setEntries(null); setNotice("");
    if (file.size > MAX_FILE_BYTES) { setError("file_too_large"); setState("error"); return; }
    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith(".pdf")) {
        const buf = await file.arrayBuffer();
        const text = await pdfText(buf);
        if (text.trim().length < 40) { setError("error_scanned_pdf"); setState("error"); return; }
        setSource(text.trim()); setTab("paste");
      } else if (lower.endsWith(".docx")) {
        const text = await docxText(await file.arrayBuffer());
        if (text.trim().length < 20) { setError("error_bad_file"); setState("error"); return; }
        setSource(text.trim()); setTab("paste");
      } else if (/\.(bib|txt|tex|md)$/.test(lower) || file.type.startsWith("text/")) {
        setSource(await file.text()); setTab("paste");
      } else {
        setError("error_bad_file"); setState("error"); return;
      }
      setFileName(file.name);
    } catch {
      setError("error_bad_file"); setState("error");
    }
  }, []);

  const cancelCheck = useCallback(() => {
    cancelledRef.current = true;
    setProgress(null);
    setState("idle");
    areaRef.current?.focus();
  }, []);

  const run = useCallback(async () => {
    if (!ready) {
      areaRef.current?.focus();
      return;
    }
    if (freeToday) { setError(""); setNotice("day_limit"); setState(entries ? "success" : "idle"); return; }
    const scoped = extractReferenceSection(source);
    const checkSource = scoped.found ? scoped.text : source;
    const wholeDoc = !scoped.found && source.length > 2500;
    setNotice(wholeDoc ? "whole_doc" : "");
    setState("working");
    // Let the "working" state render before the result so state watchers see both phases.
    await new Promise((r) => setTimeout(r, 0));
    if (progressive) {
      // Stream entries one at a time with live progress, a Cancel control and
      // a hard 60-second timeout, so a slow run can never hang on an endless
      // spinner. Results are identical to the synchronous path.
      cancelledRef.current = false;
      const list = splitRefs(checkSource);
      if (!list.length) { setError("error_empty"); setState("error"); return; }
      const total = list.length;
      setProgress({ n: 0, total });
      const CHECK_TIMEOUT_MS = 60000;
      let settled = false;
      const timer = window.setTimeout(() => {
        if (settled || cancelledRef.current) return;
        settled = true;
        setProgress(null);
        setError("check_timeout");
        setState("error");
      }, CHECK_TIMEOUT_MS);
      const seen = new Set<string>();
      const out: RcEntry[] = [];
      for (let i = 0; i < total; i++) {
        if (cancelledRef.current || settled) break;
        out.push({ text: list[i], flags: checkEntry(list[i], seen) });
        setProgress({ n: i + 1, total });
        // Yield so the browser paints each step and Cancel clicks are seen.
        await new Promise((r) => setTimeout(r, 0));
      }
      window.clearTimeout(timer);
      if (cancelledRef.current || settled) {
        cancelledRef.current = false;
        return;
      }
      settled = true;
      bumpRuns();
      setEntries(out);
      setNotice(out.length > MAX_FREE_REFS ? formatMessage(t.listTooLong, { n: out.length }) : "");
      setProgress(null);
      setState("success");
      return;
    }
    const result = analyze(checkSource);
    if (!result.length) {
      setError("error_empty"); setState("error");
      return;
    }
    bumpRuns();
    setEntries(result);
    setNotice(result.length > MAX_FREE_REFS ? formatMessage(t.listTooLong, { n: result.length }) : "");
    setState("success");
  }, [ready, source, t, freeToday, bumpRuns, progressive, entries]);

  const setEntry = (i: number, text: string) =>
    setEntries((prev) => prev ? prev.map((e, j) => (j === i ? { ...e, text } : e)) : prev);

  const errors: Record<string, string> = {
    file_too_large: t.fileTooLarge,
    error_bad_file: t.errorBadFile,
    error_scanned_pdf: t.errorScannedPdf,
    error_empty: t.errorEmpty,
    day_limit: t.dayLimitHit,
    check_timeout: t.checkTimeout,
  };

  return (
    <div className="rc-root" data-capability="ref-split" data-operation="tool-spec" data-state={state}>
    <ToolFrame
      id="ref-split-tool"
      label={t.toolLabel}
      state={state}
      error={state === "error" ? error : undefined}
    >
      <div className="rc-tabs" role="tablist" aria-label={t.sourceLabel}>
        <button type="button" role="tab" aria-selected={tab === "paste"} className="rc-tab" onClick={() => setTab("paste")}>{t.tabPaste}</button>
        <button type="button" role="tab" aria-selected={tab === "upload"} className="rc-tab" onClick={() => { setTab("upload"); fileRef.current?.focus(); }}>{t.tabUpload}</button>
      </div>

      <label className="ss-field-label" htmlFor="rc-source">{t.sourceLabel}</label>
      <textarea
        id="rc-source"
        ref={areaRef}
        className="rc-source"
        data-tool-input="source"
        placeholder={t.sourcePlaceholder}
        value={source}
        rows={tab === "paste" ? 5 : 2}
        aria-hidden={tab === "upload"}
        tabIndex={tab === "upload" ? -1 : 0}
        onChange={(e) => { setSource(e.target.value); if (error) setError(""); }}
      />

      <Dropzone
        over={over}
        className={tab === "paste" ? "rc-drop-quiet" : undefined}
        file={
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.docx,.bib,.txt,.tex,.md,text/plain"
            data-tool-input="rc-file"
            data-primary-upload=""
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void readFile(f); }}
          />
        }
        choose={fileName ? formatMessage(t.loadedFile, { name: fileName }) : t.chooseFile}
      >
        <p className="rc-drop-hint">{fileName ? formatMessage(t.loadedFile, { name: fileName }) : t.dropHint}</p>
      </Dropzone>

      <Fields>
        <Field label={t.styleLabel} htmlFor="rc-style">
          <select id="rc-style" value={style} onChange={(e) => setStyle(e.target.value)}>
            <option value="apa7">APA 7</option>
            <option value="mla9">MLA 9</option>
            <option value="harvard">Harvard</option>
            <option value="ieee">IEEE</option>
            <option value="chicago">Chicago</option>
            <option value="vancouver">Vancouver</option>
          </select>
        </Field>
        <Field label={t.sampleButton} htmlFor="rc-sample">
          <span data-product-demo="public-sample">
            <button id="rc-sample" type="button" data-shipsite-example="" data-demo-sample="" className="ss-secondary rc-sample" onClick={() => { const sample = SAMPLE; setSource(sample); setTab("paste"); setError(""); setNotice(""); setEntries(analyze(sample)); setState("success"); }}>{t.sampleButton}</button>
          </span>
        </Field>
      </Fields>

      <PrimaryAction
        data-tool-primary=""
        data-tool-action="primary"
        data-jtbd-action=""
        aria-disabled={!ready}
        hint={ready ? undefined : t.notReadyHint}
        onClick={run}
        className="rc-primary"
        aria-busy={state === "working"}
      >
        {state === "working" ? t.workingLabel : !ready ? t.notReadyLabel : freeToday ? t.dayLimitShort : t.primaryLabel}
      </PrimaryAction>

      {progressive && state === "working" && progress ? (
        <p className="rc-progress" role="status">
          {formatMessage(t.checkProgress, { n: progress.n, total: progress.total })}
          {" "}
          <button type="button" className="rc-retry" onClick={cancelCheck}>{t.cancelCheck}</button>
        </p>
      ) : null}

      {state === "error" && errors[error] ? (
        <p className="rc-error" role="alert">
          {errors[error]}{" "}
          {error !== "day_limit" ? (
            <button type="button" className="rc-retry" onClick={() => { setError(""); setState("idle"); }}>{error === "check_timeout" ? t.checkRetry : t.retryLabel}</button>
          ) : (
            <Link href="/pricing/" className="rc-unlock-link">{t.unlockCta.replace(/\{n\}/g, String(entries?.length ?? 0))}</Link>
          )}
        </p>
      ) : null}

      {notice === "day_limit" ? (
        <p className="rc-notice" role="status">
          <Link href="/pricing/" className="rc-unlock-link">{t.dayLimitShort}</Link>
        </p>
      ) : null}

      {notice === "whole_doc" ? (
        <p className="rc-notice" role="status">
          Tip: no References / Bibliography heading was found, so the whole document was kept. If the list below includes title, author or body text, paste only your reference list.
        </p>
      ) : null}

      {entries && entries.length ? (() => {
        const visible = entries.slice(0, MAX_FREE_REFS);
        const renderRow = (entry: RcEntry, i: number, lockedRow: boolean) => (
          <li key={i} className="rc-row" data-locked={i >= UNLOCKED_FREE ? "" : undefined}>
            <span className="rc-row-num">{i + 1}</span>
            <div className="rc-row-body">
              <div
                className="rc-row-text"
                role="textbox"
                aria-multiline="true"
                aria-readonly={lockedRow ? true : undefined}
                aria-label={formatMessage(t.editLabel, { n: i + 1 })}
                contentEditable={!lockedRow}
                suppressContentEditableWarning
                onBlur={(e) => { if (!lockedRow) setEntry(i, e.currentTarget.textContent ?? ""); }}
              >
                {entry.text}
              </div>
              {entry.flags.length ? (
                <p className="rc-flags">
                  <span className="verdict-chip verdict-mismatch">{t.verdictFlagged}</span>
                  {entry.flags.map((f) => <span key={f} className="rc-flag">{f}</span>)}
                </p>
              ) : (
                <p className="rc-flags"><span className="verdict-chip verdict-found">{t.verdictOk}</span></p>
              )}
            </div>
          </li>
        );
        const freeRows = inlineUnlockNotice ? visible.slice(0, UNLOCKED_FREE) : visible;
        const lockedRows = inlineUnlockNotice ? visible.slice(UNLOCKED_FREE) : [];
        const lockedCount = entries.length - UNLOCKED_FREE;
        return (
          <div className={inlineUnlockNotice ? "rc-result rc-result-inline-unlock" : "rc-result"} data-tool-output="" data-demo-result="" data-state={state === "success" ? "result" : ""}>
            <div className="rc-result-head">
              <p className="rc-summary">
                {flagged ? formatMessage(t.summaryLine, { n: entries.length, flagged }) : formatMessage(t.allClean, { n: entries.length })}
              </p>
              <p className="rc-count" data-entry-count>{formatMessage(t.entryCount, { n: entries.length })}</p>
            </div>
            <p className="rc-scope-note" data-free-scope-note>{t.freeScopeNote}</p>
            <ol className="rc-ledger">
              {freeRows.map((entry, i) => renderRow(entry, i, false))}
            </ol>
            {truncated ? (
              <div className="rc-unlock" role={inlineUnlockNotice ? "status" : undefined}>
                <p data-locked-count={inlineUnlockNotice ? lockedCount : undefined}>
                  {inlineUnlockNotice
                    ? formatMessage(t.lockedStatusLine, { locked: lockedCount, free: UNLOCKED_FREE })
                    : formatMessage(t.blurLine, { rest: lockedCount })}
                </p>
                <Link href="/pricing/" className="ss-primary rc-unlock-cta" data-shipsite-cta data-shipsite-moment="result">
                  {formatMessage(t.unlockCta, { n: entries.length })}
                </Link>
                <p className="rc-unlock-note">{t.unlockedLine}</p>
              </div>
            ) : null}
            {lockedRows.length ? (
              <ol className="rc-ledger rc-ledger-locked" aria-label={t.lockedStatusLabel} start={UNLOCKED_FREE + 1}>
                {lockedRows.map((entry, j) => renderRow(entry, j + UNLOCKED_FREE, true))}
              </ol>
            ) : null}
          </div>
        );
      })() : null}

      <p className="rc-privacy">{t.privacyLine}</p>
    </ToolFrame>
    <p className="rc-freeline">{t.freeCostLine} · {formatMessage(t.limitLine, {})}</p>
    </div>
  );
}
