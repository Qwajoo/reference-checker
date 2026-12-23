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

/** Split pasted text into entries: blank lines and numbered/bulleted starts
 * mark a new entry; a line that continues the previous one joins it. */
export function splitRefs(raw: string): string[] {
  const text = raw.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").trim();
  if (!text) return [];
  const starts = (line: string) =>
    /^\s*(\d{1,3}\s*[.)]\s|\[\d{1,3}\]\s|\d{1,3}\s|[-•*]\s|•\s)/.test(line) ||
    /^[A-ZÀ-Ý\u0400-\u04FF][A-Za-zÀ-ÿ'’\u0400-\u04FF .-]+,\s*[A-Za-z]/.test(line);
  const paras = text.split(/\n\s*\n+/);
  const entries: string[] = [];
  for (const para of paras) {
    const lines = para.split("\n").filter((l) => l.trim());
    let current = "";
    for (const line of lines) {
      const t = line.trim();
      const numbered = /^\s*(\d{1,3}\s*[.)]\s|\[\d{1,3}\]\s|[-•*]\s|•\s)/.test(t);
      if (!current || (numbered && t.length > 12) || (current && starts(t) && /[.!?”"')]\s*$/.test(current))) {
        if (current) entries.push(current);
        current = t;
      } else {
        current = `${current} ${t}`;
      }
    }
    if (current) entries.push(current);
  }
  return entries
    .map((e) => e.replace(/^\s*(\d{1,3}\s*[.)]\s+|\[\d{1,3}\]\s+|[-•*]\s+|•\s+)/, "").trim())
    .filter(Boolean);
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
  // Chromium's DecompressionStream errors on trailing junk after the zlib
  // stream ends (PDF "endstream" padding). Trim obvious padding, then retry
  // with progressively shorter slices until one inflates cleanly.
  let end = bytes.length;
  while (end > 0 && (bytes[end - 1] === 0x0d || bytes[end - 1] === 0x0a || bytes[end - 1] === 0x20)) end--;
  for (let cut = 0; cut <= 64; cut++) {
    const slice = end - cut;
    if (slice <= 2) break;
    try {
      const stream = new Blob([bytes.subarray(0, slice) as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
      return await new Response(stream).text();
    } catch (e) {
      // A wrong zlib header means the stream is not Flate at all; retrying
      // shorter slices will not help.
      if (String(e).includes("header")) throw e;
      /* trailing junk; retry shorter */ }
  }
  throw new Error("inflate failed");
}

/** One text-showing op: a Tj string, or a TJ array whose (...) strings we
 * keep and whose bare kern numbers we drop (a large negative gap means a
 * space between words). */
function pdfStrings(chunk: string): string {
  let out = "";
  for (const t of chunk.matchAll(/\(((?:[^()\\]|\\.)*)\)\s*Tj|\[((?:[^\][\\]|\\.)*)\]\s*TJ/g)) {
    if (t[2] !== undefined) {
      for (const s of t[2].matchAll(/\(((?:[^()\\]|\\.)*)\)|(-?[\d.]+)/g)) {
        if (s[1] !== undefined) out += s[1];
        else if (parseFloat(s[2]) <= -150) out += " ";
      }
    } else out += t[1] ?? "";
  }
  return out.replace(/\\([()\\])/g, "$1").replace(/\\n/g, " ");
}

async function pdfText(buf: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buf);
  const latin = new TextDecoder("latin1").decode(bytes);
  const chunks: string[] = [];
  const re = /\b(BT|ET)\b/g;
  let et = -1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(latin))) {
    if (m[1] === "BT") et = m.index;
    else if (et >= 0) {
      chunks.push(latin.slice(et, m.index));
      et = -1;
    }
  }
  const parts: string[] = [];
  for (const chunk of chunks) {
    parts.push(pdfStrings(chunk));
  }
  // Flate-compressed page streams the latin1 sweep missed.
  if (parts.join(" ").trim().length < 40) {
    let idx = 0;
    while (true) {
      const start = latin.indexOf("stream\r\n", idx) >= 0 ? latin.indexOf("stream\r\n", idx) + 8 : latin.indexOf("stream\n", idx) + 7;
      if (start < 7) break;
      const end = latin.indexOf("endstream", start);
      if (end < 0) break;
      idx = end + 9;
      try {
        const raw = await inflate(bytes.subarray(start, end));
        parts.push(pdfStrings(raw));
        parts.push(strings.replace(/\\([()\\])/g, "$1"));
      } catch { /* not a flate stream */ }
    }
  }
  return parts.join("\n").replace(/\s*\n\s*/g, "\n");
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

export default function RefSplit({ strings: t }: { strings: UiStrings }) {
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

  const run = useCallback(() => {
    if (!ready) {
      areaRef.current?.focus();
      return;
    }
    if (freeToday) { setError(""); setNotice("day_limit"); setState(entries ? "success" : "idle"); return; }
    setState("working");
    const result = analyze(source);
    if (!result.length) {
      setError("error_empty"); setState("error");
      return;
    }
    bumpRuns();
    setEntries(result);
    setNotice(result.length > MAX_FREE_REFS ? formatMessage(t.listTooLong, { n: result.length }) : "");
    setState("success");
  }, [ready, source, t, freeToday, bumpRuns]);

  const setEntry = (i: number, text: string) =>
    setEntries((prev) => prev ? prev.map((e, j) => (j === i ? { ...e, text } : e)) : prev);

  const errors: Record<string, string> = {
    file_too_large: t.fileTooLarge,
    error_bad_file: t.errorBadFile,
    error_scanned_pdf: t.errorScannedPdf,
    error_empty: t.errorEmpty,
    day_limit: t.dayLimitHit,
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
        rows={tab === "paste" ? 7 : 2}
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
          <button id="rc-sample" type="button" data-shipsite-example="" className="ss-secondary rc-sample" onClick={() => { setSource(SAMPLE); setTab("paste"); }}>{t.sampleButton}</button>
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
      <p className="rc-freeline">{t.freeCostLine} · {formatMessage(t.limitLine, {})}</p>

      {state === "error" && errors[error] ? (
        <p className="rc-error" role="alert">
          {errors[error]}{" "}
          {error !== "day_limit" ? (
            <button type="button" className="rc-retry" onClick={() => { setError(""); setState("idle"); }}>{t.retryLabel}</button>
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

      {entries && entries.length ? (
        <div className="rc-result" data-tool-output="" data-state={state === "success" ? "result" : ""}>
          <div className="rc-result-head">
            <p className="rc-summary">
              {flagged ? formatMessage(t.summaryLine, { n: entries.length, flagged }) : formatMessage(t.allClean, { n: entries.length })}
            </p>
            <p className="rc-count" data-entry-count>{formatMessage(t.entryCount, { n: entries.length })}</p>
          </div>
          <ol className="rc-ledger">
            {entries.slice(0, MAX_FREE_REFS).map((entry, i) => (
              <li key={i} className="rc-row" data-locked={i >= UNLOCKED_FREE ? "" : undefined}>
                <span className="rc-row-num">{i + 1}</span>
                <div className="rc-row-body">
                  <div
                    className="rc-row-text"
                    role="textbox"
                    aria-multiline="true"
                    aria-label={formatMessage(t.editLabel, { n: i + 1 })}
                    contentEditable
                    suppressContentEditableWarning
                    onBlur={(e) => setEntry(i, e.currentTarget.textContent ?? "")}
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
            ))}
          </ol>
          {truncated ? (
            <div className="rc-unlock">
              <p>{formatMessage(t.blurLine, { rest: entries.length - UNLOCKED_FREE })}</p>
              <Link href="/pricing/" className="ss-primary rc-unlock-cta" data-shipsite-cta data-shipsite-moment="result">
                {formatMessage(t.unlockCta, { n: entries.length })}
              </Link>
              <p className="rc-unlock-note">{t.unlockedLine}</p>
            </div>
          ) : null}
        </div>
      ) : null}

      <p className="rc-privacy">{t.privacyLine}</p>
    </ToolFrame>
    </div>
  );
}
