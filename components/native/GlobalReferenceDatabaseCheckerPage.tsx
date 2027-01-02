"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import content from "@/content/global-reference-database-checker.json";
import siteConfig from "@/lib/site-config.json";
import { Cards, Dropzone, Faq, Field, Fields, PrimaryAction, Section, ToolFrame } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import {
  analyze,
  checkEntry,
  splitRefsGen,
  type RcEntry,
} from "@/components/native/RefSplit";
import { Copy } from "@/components/native/copy";
import { formatMessage, uiStringsFor, type UiStrings } from "@/lib/ui-strings";

type Item = { title?: string; body: string };
type GlobalData = {
  h1: string;
  heroText: string;
  ctas: { label: string; href: string; primary?: boolean }[];
  sections: { id: string; title: string; body?: string; items?: Item[] }[];
  faq: { question: string; answer: string }[];
};

const data = content as unknown as GlobalData;

const MAX_FREE_REFS = 25;
const MAX_FREE_RUNS = 3;
const UNLOCKED_FREE = 5;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const DEFAULT_CHECK_TIMEOUT_MS = 30_000;
const DEFAULT_FILE_TIMEOUT_MS = 30_000;

class StepFailure extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

function timeoutSetting(key: string, fallback: number): number {
  try {
    const value = Number((globalThis as unknown as Record<string, unknown>)[key]);
    return Number.isFinite(value) && value >= 100 ? value : fallback;
  } catch {
    return fallback;
  }
}

const nextTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function withSignal<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new StepFailure("cancelled"));
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      }
    );
  });
}

async function inflate(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
  return await new Response(stream).text();
}

type PdfjsModule = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfjsModule> | null = null;
function loadPdfjs(): Promise<PdfjsModule> {
  pdfjsPromise ??= import("pdfjs-dist").then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "../../node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
      import.meta.url
    ).toString();
    return pdfjs;
  });
  return pdfjsPromise;
}

async function pdfText(buf: ArrayBuffer, signal: AbortSignal): Promise<string> {
  const pdfjs = await loadPdfjs();
  if (signal.aborted) throw new StepFailure("cancelled");
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buf),
    cMapUrl: "/pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    wasmUrl: "/pdfjs/wasm/",
  });
  const onAbort = () => {
    void loadingTask.destroy().catch(() => {});
  };
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    const doc = await loadingTask.promise;
    try {
      const pages = Math.min(doc.numPages, 80);
      const parts: string[] = [];
      for (let i = 1; i <= pages; i++) {
        if (signal.aborted) throw new StepFailure("cancelled");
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
  } finally {
    signal.removeEventListener("abort", onAbort);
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

async function extractFileText(file: File, signal: AbortSignal): Promise<string> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".pdf")) return pdfText(await file.arrayBuffer(), signal);
  if (lower.endsWith(".docx")) return docxText(await file.arrayBuffer());
  if (/\.(bib|txt|tex|md)$/.test(lower) || file.type.startsWith("text/")) return file.text();
  throw new StepFailure("error_bad_file");
}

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

const BODY_HEADING_WORDS = /^(?:abstract|introduction|justification|background|related work|literature review|materials and methods|methods?|methodology|results(?: and discussion)?|discussion|conclusions?|concluding remarks|experimental setup|theoretical framework|data collection|data analysis|analysis|case study|limitations(?: and future work)?|future work)$/i;
const TRAILING_HEADING_WORDS = /^(?:appendix(?:\s+[a-z])?|appendices|acknowledg(?:e)?ments?|author contributions?|funding|conflicts? of interest|declaration of competing interest|competing interests|supplementary (?:material|materials|information|data)|supporting information|data availability(?: statement)?|about the authors?|author biograph(?:y|ies)|biographical sketches|index)$/i;
const BIB_EXACT_RE = /^(?:#{1,6}\s*)?(?:\d+(?:\.\d+)*[.)]?\s+)?(?:references(?:\s+and\s+notes)?|reference\s+list|bibliography|works\s+cited|work\s+cited|literature\s+cited|cited\s+references|参考文献|引用文献|文献列表|referencias|bibliograf[ií]a|referências|bibliographie|références|referenzen|bibliografia)\s*:?\s*$/i;
const BIB_INLINE_RE = /^(?:#{1,6}\s*)?(?:\d+(?:\.\d+)*[.)]?\s+)?(?:references(?:\s+and\s+notes)?|reference\s+list|bibliography|works\s+cited|work\s+cited|literature\s+cited|cited\s+references|参考文献|引用文献|文献列表|referencias|bibliograf[ií]a|referências|bibliographie|références|referenzen|bibliografia)\s*(?:[:—–-]\s*|(?=\[\d{1,3}\]\s)|(?=\d{1,3}[.)]\s)|(?=[A-Z][A-Za-z'’-]+,\s*[A-Z]\.))(.+)$/i;

function headingText(line: string): string {
  return line
    .trim()
    .replace(/^#{1,6}\s*/, "")
    .replace(/^\d+(?:\.\d+)*[.)]?\s+/, "")
    .replace(/\s*:?\s*$/, "")
    .trim();
}

function isBodyHeading(line: string): boolean {
  const clean = headingText(line);
  return clean.length > 0 && clean.length <= 55 && !/\d{4}/.test(clean) && BODY_HEADING_WORDS.test(clean);
}

function isTrailingHeading(line: string): boolean {
  const clean = headingText(line);
  return clean.length > 0 && clean.length <= 60 && TRAILING_HEADING_WORDS.test(clean);
}

/** Returns the reference text following a bibliography heading on the same
 * line, or "" for a standalone heading, or null when not a heading. */
function bibHeadingRemainder(line: string): string | null {
  const trimmed = line.trim();
  if (trimmed.length > 300) return null;
  if (BIB_EXACT_RE.test(trimmed)) return "";
  const inline = trimmed.match(BIB_INLINE_RE);
  return inline ? inline[1].trim() : null;
}

function looksLikeReferenceEntry(text: string): boolean {
  const t = text.trim();
  if (t.length < 20 || t.length > 3000) return false;
  if (isBodyHeading(t) || isTrailingHeading(t) || bibHeadingRemainder(t) !== null) return false;
  const hasYear = /\b(?:18|19|20)\d{2}[a-z]?\b/.test(t);
  const hasDoiOrUrl = /(?:10\.\d{4,9}\/[^\s]+|https?:\/\/\S+|doi\.org\/)/i.test(t);
  return (hasYear && t.length >= 25) || (hasDoiOrUrl && t.length >= 30);
}

type ScopedInput = {
  mode: "list" | "scoped" | "unscoped";
  candidates: string[];
  selected: boolean[];
};

/** Deterministic scoping of the current input. Whole documents are narrowed to
 * reference-shaped entries after their bibliography heading (and before any
 * trailing appendix/acknowledgement section). Pure reference lists keep their
 * original split. Anything else requires explicit preview confirmation. */
function scopeReferenceInput(raw: string): ScopedInput {
  const text = raw.replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  const hasBodySections = lines.some(isBodyHeading);

  for (let i = lines.length - 1; i >= 0; i--) {
    const remainder = bibHeadingRemainder(lines[i]);
    if (remainder === null) continue;
    const after: string[] = [];
    if (remainder) after.push(remainder);
    for (let j = i + 1; j < lines.length; j++) {
      if (after.some((l) => l.trim()) && isTrailingHeading(lines[j])) break;
      after.push(lines[j]);
    }
    const sectionText = after.join("\n").trim();
    if (!sectionText) continue;
    const split = Array.from(splitRefsGen(sectionText)).filter(Boolean);
    const cleanSplit = split.filter((s) => !isBodyHeading(s) && bibHeadingRemainder(s) === null);
    const refs = cleanSplit.filter(looksLikeReferenceEntry);
    if (!refs.length) continue;
    const keepAll = !hasBodySections && cleanSplit.length > 0 && refs.length / cleanSplit.length >= 0.8;
    const chosen = keepAll ? cleanSplit : refs;
    return { mode: keepAll ? "list" : "scoped", candidates: chosen, selected: chosen.map(() => true) };
  }

  const all = Array.from(splitRefsGen(text)).filter(Boolean);
  const refFlags = all.map(looksLikeReferenceEntry);
  const refCount = refFlags.filter(Boolean).length;
  if (all.length && !hasBodySections && refCount / all.length >= 0.6) {
    return { mode: "list", candidates: all, selected: all.map(() => true) };
  }
  return { mode: "unscoped", candidates: all, selected: refFlags };
}

function todayCount(): number {
  try {
    const day = new Date().toISOString().slice(0, 10);
    const stored = JSON.parse(localStorage.getItem("rc-free-runs") ?? "{}");
    return stored.day === day ? Number(stored.n) || 0 : 0;
  } catch {
    return 0;
  }
}

function ReferenceCheckTool({ strings: t }: { strings: UiStrings }) {
  const [tab, setTab] = useState<"paste" | "upload">("paste");
  const [source, setSource] = useState("");
  const [style, setStyle] = useState("apa7");
  const [fileName, setFileName] = useState("");
  const [over, setOver] = useState(false);
  const [reading, setReading] = useState(false);
  const [state, setState] = useState<"idle" | "working" | "success" | "error">("idle");
  const [error, setError] = useState("");
  const [entries, setEntries] = useState<RcEntry[] | null>(null);
  const [notice, setNotice] = useState("");
  const [scopeNote, setScopeNote] = useState("");
  const [preview, setPreview] = useState<{ source: string; candidates: string[]; selected: boolean[] } | null>(null);
  const [runs, setRuns] = useState(0);
  const [progress, setProgress] = useState<{ n: number; total: number } | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const runActiveRef = useRef(false);
  const runIdRef = useRef(0);
  const runAbortRef = useRef<AbortController | null>(null);
  const runTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCheckRef = useRef<{ texts: string[]; scopeNote: string } | null>(null);
  const fileIdRef = useRef(0);
  const fileAbortRef = useRef<AbortController | null>(null);
  const fileTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const ready = source.trim().length > 4;
  const freeToday = runs >= MAX_FREE_RUNS;
  const flagged = entries ? entries.filter((e) => e.flags.length).length : 0;
  const truncated = Boolean(entries && entries.length > UNLOCKED_FREE);

  useEffect(() => {
    mountedRef.current = true;
    setRuns(todayCount());
    return () => {
      mountedRef.current = false;
      runIdRef.current += 1;
      fileIdRef.current += 1;
      runAbortRef.current?.abort();
      fileAbortRef.current?.abort();
      if (runTimerRef.current !== null) clearTimeout(runTimerRef.current);
      if (fileTimerRef.current !== null) clearTimeout(fileTimerRef.current);
    };
  }, []);

  const bumpRuns = useCallback(() => {
    const day = new Date().toISOString().slice(0, 10);
    try {
      const stored = JSON.parse(localStorage.getItem("rc-free-runs") ?? "{}");
      const n = stored.day === day ? (Number(stored.n) || 0) + 1 : 1;
      localStorage.setItem("rc-free-runs", JSON.stringify({ day, n }));
      setRuns(n);
    } catch {
      setRuns((r) => r + 1);
    }
  }, []);

  const cancelFileRead = useCallback(() => {
    fileIdRef.current += 1;
    fileAbortRef.current?.abort();
    fileAbortRef.current = null;
    if (fileTimerRef.current !== null) {
      clearTimeout(fileTimerRef.current);
      fileTimerRef.current = null;
    }
    if (mountedRef.current) {
      setReading(false);
      setNotice("cancelled");
    }
  }, []);

  const readFile = useCallback(async (file: File) => {
    fileIdRef.current += 1;
    const fileId = fileIdRef.current;
    fileAbortRef.current?.abort();
    if (fileTimerRef.current !== null) clearTimeout(fileTimerRef.current);

    setError("");
    setNotice("");

    if (file.size > MAX_FILE_BYTES) {
      setError("file_too_large");
      setState("error");
      setReading(false);
      return;
    }

    const controller = new AbortController();
    fileAbortRef.current = controller;
    let timedOut = false;
    setReading(true);
    fileTimerRef.current = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutSetting("__rcFileTimeoutMs", DEFAULT_FILE_TIMEOUT_MS));

    try {
      const text = await withSignal(extractFileText(file, controller.signal), controller.signal);
      if (!mountedRef.current || fileIdRef.current !== fileId) return;
      const trimmed = text.trim();
      const lower = file.name.toLowerCase();
      if (lower.endsWith(".pdf") && trimmed.length < 40) throw new StepFailure("error_scanned_pdf");
      if (lower.endsWith(".docx") && trimmed.length < 20) throw new StepFailure("error_bad_file");
      if (!trimmed) throw new StepFailure("error_bad_file");
      setSource(trimmed);
      setTab("paste");
      setFileName(file.name);
      setEntries(null);
      setNotice("");
      setScopeNote("");
      setPreview(null);
      setError("");
      setState("idle");
    } catch (err) {
      if (!mountedRef.current || fileIdRef.current !== fileId) return;
      setError(timedOut ? "file_read_timeout" : err instanceof StepFailure && err.code !== "cancelled" ? err.code : "error_bad_file");
      setState("error");
    } finally {
      if (fileIdRef.current === fileId) {
        if (fileTimerRef.current !== null) clearTimeout(fileTimerRef.current);
        fileTimerRef.current = null;
        fileAbortRef.current = null;
        if (mountedRef.current) setReading(false);
      }
    }
  }, []);

  const cancelCheck = useCallback(() => {
    if (!runActiveRef.current) return;
    runIdRef.current += 1;
    runActiveRef.current = false;
    runAbortRef.current?.abort();
    runAbortRef.current = null;
    if (runTimerRef.current !== null) {
      clearTimeout(runTimerRef.current);
      runTimerRef.current = null;
    }
    if (mountedRef.current) {
      setProgress(null);
      setError("");
      setNotice("cancelled");
      setState("idle");
      areaRef.current?.focus();
    }
  }, []);

  const startCheck = useCallback(async (texts: string[], scopedNote: string) => {
    if (runActiveRef.current) return;
    if (freeToday || todayCount() >= MAX_FREE_RUNS) {
      setRuns(todayCount());
      setError("");
      setNotice("day_limit");
      setState(entries ? "success" : "idle");
      return;
    }

    const runId = ++runIdRef.current;
    runActiveRef.current = true;
    const controller = new AbortController();
    runAbortRef.current = controller;
    let timedOut = false;
    lastCheckRef.current = { texts, scopeNote: scopedNote };

    setError("");
    setScopeNote(scopedNote);
    setNotice("");
    setProgress(null);
    setState("working");

    runTimerRef.current = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutSetting("__rcCheckTimeoutMs", DEFAULT_CHECK_TIMEOUT_MS));

    const isCurrent = () => mountedRef.current && runIdRef.current === runId;
    const signal = controller.signal;

    const work = (async () => {
      // Yield between entry checks so timers, paints and Cancel clicks run.
      const list = texts;
      if (!list.length) throw new StepFailure("error_empty");

      const total = list.length;
      setProgress({ n: 0, total });
      const seen = new Set<string>();
      const out: RcEntry[] = [];
      let lastYield = Date.now();
      for (let i = 0; i < total; i++) {
        if (signal.aborted) throw new StepFailure("cancelled");
        if (timedOut) throw new StepFailure("timeout");
        out.push({ text: list[i], flags: checkEntry(list[i], seen) });
        if (i + 1 === total || Date.now() - lastYield >= 10) {
          setProgress({ n: i + 1, total });
          await nextTick();
          lastYield = Date.now();
        }
      }
      return out;
    })();

    try {
      const out = await withSignal(work, signal);
      if (!isCurrent()) return;
      bumpRuns();
      setEntries(out);
      setNotice(out.length > MAX_FREE_REFS ? formatMessage(t.listTooLong, { n: out.length }) : "");
      setProgress(null);
      setState("success");
    } catch (err) {
      if (!isCurrent()) return;
      setProgress(null);
      if (timedOut) {
        setError("check_timeout");
        setState("error");
      } else if (signal.aborted || (err instanceof StepFailure && err.code === "cancelled")) {
        setError("");
        setNotice("cancelled");
        setState("idle");
      } else {
        setError(err instanceof StepFailure && err.code === "error_empty" ? "error_empty" : "check_failed");
        setState("error");
      }
    } finally {
      if (runIdRef.current === runId) {
        if (runTimerRef.current !== null) clearTimeout(runTimerRef.current);
        runTimerRef.current = null;
        runAbortRef.current = null;
        runActiveRef.current = false;
        if (mountedRef.current) setProgress(null);
      }
    }
  }, [freeToday, entries, bumpRuns, t.listTooLong]);

  const run = useCallback(async () => {
    if (runActiveRef.current) return;
    if (source.trim().length <= 4) {
      areaRef.current?.focus();
      return;
    }

    const scoped = scopeReferenceInput(source);
    if (scoped.mode === "scoped") {
      setPreview(null);
      await startCheck(
        scoped.candidates,
        "Checked only the reference section (" + scoped.candidates.length + " entries); document title, authors and body sections were excluded."
      );
      return;
    }
    if (scoped.mode === "list") {
      setPreview(null);
      await startCheck(scoped.candidates, "");
      return;
    }

    // Not a reference list and no reliable bibliography section: never check
    // the whole text silently. Offer a clear notice and selection preview.
    setError("");
    setEntries(null);
    setScopeNote("");
    setNotice("not_ref_list");
    setState("idle");
    setPreview((prev) =>
      prev && prev.source === source
        ? prev
        : { source, candidates: scoped.candidates, selected: scoped.selected }
    );
  }, [source, startCheck]);

  const togglePreviewItem = (index: number) =>
    setPreview((prev) =>
      prev ? { ...prev, selected: prev.selected.map((v, j) => (j === index ? !v : v)) } : prev
    );
  const selectedPreviewCount = preview ? preview.selected.filter(Boolean).length : 0;

  const setEntry = (i: number, text: string) =>
    setEntries((prev) => (prev ? prev.map((e, j) => (j === i ? { ...e, text } : e)) : prev));

  const errors: Record<string, string> = {
    file_too_large: t.fileTooLarge,
    file_read_timeout: t.fileReadTimeout,
    error_bad_file: t.errorBadFile,
    error_scanned_pdf: t.errorScannedPdf,
    error_empty: t.errorEmpty,
    check_timeout: t.checkTimeout,
    check_failed: t.checkFailed,
  };
  const isCheckError = error === "check_timeout" || error === "check_failed" || error === "error_empty";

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
          onChange={(e) => { setSource(e.target.value); setPreview(null); setScopeNote(""); if (notice === "not_ref_list") setNotice(""); if (error) { setError(""); if (state === "error") setState("idle"); } }}
        />

        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f) void readFile(f);
          }}
        >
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
                onChange={(e) => {
                  const input = e.currentTarget;
                  const f = input.files?.[0];
                  input.value = "";
                  if (f) void readFile(f);
                }}
              />
            }
            choose={fileName ? formatMessage(t.loadedFile, { name: fileName }) : t.chooseFile}
          >
            <p className="rc-drop-hint">{fileName ? formatMessage(t.loadedFile, { name: fileName }) : t.dropHint}</p>
          </Dropzone>
        </div>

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
              <button
                id="rc-sample"
                type="button"
                data-shipsite-example=""
                data-demo-sample=""
                className="ss-secondary rc-sample"
                onClick={() => {
                  if (state === "working") cancelCheck();
                  setSource(SAMPLE);
                  setTab("paste");
                  setError("");
                  setNotice("");
                  setScopeNote("");
                  setPreview(null);
                  setEntries(analyze(SAMPLE));
                  setState("success");
                }}
              >{t.sampleButton}</button>
            </span>
          </Field>
        </Fields>

        <PrimaryAction
          data-tool-primary=""
          data-tool-action="primary"
          data-jtbd-action=""
          aria-disabled={!ready}
          hint={ready ? undefined : t.notReadyHint}
          onClick={() => { void run(); }}
          className="rc-primary"
          aria-busy={state === "working"}
        >
          {state === "working" ? t.workingLabel : !ready ? t.notReadyLabel : freeToday ? t.dayLimitShort : t.primaryLabel}
        </PrimaryAction>

        {state === "working" ? (
          <div className="rc-progress" role="status" aria-live="polite">
            <span>
              {progress ? formatMessage(t.checkProgress, { n: progress.n, total: progress.total }) : t.preparingCheck}
            </span>{" "}
            <button type="button" className="ss-secondary rc-retry" onClick={cancelCheck}>{t.cancelCheck}</button>
          </div>
        ) : null}

        {reading ? (
          <div className="rc-progress" role="status" aria-live="polite">
            <span>{t.readingFile}</span>{" "}
            <button type="button" className="ss-secondary rc-retry" onClick={cancelFileRead}>{t.cancelCheck}</button>
          </div>
        ) : null}

        {state === "error" && errors[error] ? (
          <p className="rc-error" role="alert">
            {errors[error]}{" "}
            {isCheckError ? (
              <button type="button" className="rc-retry" onClick={() => { if (runActiveRef.current) return; if (lastCheckRef.current) void startCheck(lastCheckRef.current.texts, lastCheckRef.current.scopeNote); else void run(); }}>{t.checkRetry}</button>
            ) : (
              <button type="button" className="rc-retry" onClick={() => { setError(""); setState("idle"); areaRef.current?.focus(); }}>{t.retryLabel}</button>
            )}
          </p>
        ) : null}

        {notice === "day_limit" ? (
          <p className="rc-notice" role="status">
            <Link href="/pricing/" className="rc-unlock-link">{t.dayLimitShort}</Link>
          </p>
        ) : null}

        {notice === "cancelled" && state !== "working" ? (
          <p className="rc-notice" role="status">{t.checkCancelled}</p>
        ) : null}

        {notice === "whole_doc" ? (
          <p className="rc-notice" role="status">{t.wholeDocNote}</p>
        ) : null}

        {scopeNote ? (
          <p className="rc-notice" role="status" data-ref-scope-note="">{scopeNote}</p>
        ) : null}

        {notice === "not_ref_list" ? (
          <div className="rc-notice rc-non-list-warning" role="alert" data-non-reference-list="" style={{ border: "1px solid currentColor", borderRadius: 8, padding: 12 }}>
            <p style={{ marginTop: 0 }}><strong>This does not look like a reference list.</strong> No reliable References or Bibliography section was found, so title, author and body paragraphs will not be checked automatically.</p>
            <p style={{ marginBottom: 0 }}>{preview && preview.candidates.length ? "Review the parsed preview below and confirm only your bibliography entries, or paste just your reference list above and run the check again." : "Paste your reference list directly above, or edit the text to keep only bibliography entries."}</p>
          </div>
        ) : null}

        {preview && preview.candidates.length ? (
          <div className="rc-preview" role="region" aria-label="Parsed reference preview" data-ref-preview="" style={{ border: "1px solid currentColor", borderRadius: 8, padding: 12, marginTop: 12 }}>
            <p style={{ marginTop: 0 }}>
              <strong>Preview parsed entries</strong> ({selectedPreviewCount} of {preview.candidates.length} selected). Only selected entries will be checked.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
              <button type="button" className="ss-secondary rc-retry" onClick={() => setPreview((prev) => prev ? { ...prev, selected: prev.candidates.map(looksLikeReferenceEntry) } : prev)}>Select reference-like only</button>
              <button type="button" className="ss-secondary rc-retry" onClick={() => setPreview((prev) => prev ? { ...prev, selected: prev.selected.map(() => true) } : prev)}>Select all</button>
              <button type="button" className="ss-secondary rc-retry" onClick={() => setPreview((prev) => prev ? { ...prev, selected: prev.selected.map(() => false) } : prev)}>Clear selection</button>
            </div>
            <ol style={{ maxHeight: 260, overflow: "auto", paddingLeft: 24, margin: "0 0 12px" }}>
              {preview.candidates.slice(0, 200).map((text, i) => (
                <li key={i} style={{ marginBottom: 6 }}>
                  <label style={{ display: "flex", gap: 8, alignItems: "flex-start", cursor: "pointer" }}>
                    <input type="checkbox" checked={preview.selected[i]} onChange={() => togglePreviewItem(i)} style={{ marginTop: 4 }} />
                    <span style={{ overflowWrap: "anywhere" }}>{text}</span>
                  </label>
                </li>
              ))}
            </ol>
            {preview.candidates.length > 200 ? (
              <p>Showing the first 200 of {preview.candidates.length} parsed items; the selection buttons above apply to all items.</p>
            ) : null}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button
                type="button"
                className="ss-secondary"
                disabled={!selectedPreviewCount || state === "working"}
                onClick={() => {
                  const chosen = preview.candidates.filter((_, i) => preview.selected[i]);
                  if (!chosen.length) return;
                  setPreview(null);
                  void startCheck(chosen, "Checked " + chosen.length + " selected entries confirmed in the preview.");
                }}
              >
                Check selected ({selectedPreviewCount})
              </button>
              <button type="button" className="ss-secondary" onClick={() => { setPreview(null); setNotice(""); setScopeNote(""); areaRef.current?.focus(); }}>
                Back to editing
              </button>
            </div>
          </div>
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
          const lockedCount = entries.length - UNLOCKED_FREE;
          return (
            <div className="rc-result" data-tool-output="" data-demo-result="" data-state={state === "success" ? "result" : ""}>
              <div className="rc-result-head">
                <p className="rc-summary">
                  {flagged ? formatMessage(t.summaryLine, { n: entries.length, flagged }) : formatMessage(t.allClean, { n: entries.length })}
                </p>
                <p className="rc-count" data-entry-count>{formatMessage(t.entryCount, { n: entries.length })}</p>
              </div>
              <p className="rc-scope-note" data-free-scope-note>{t.freeScopeNote}</p>
              <ol className="rc-ledger">
                {visible.map((entry, i) => renderRow(entry, i, false))}
              </ol>
              {truncated ? (
                <div className="rc-unlock">
                  <p>{formatMessage(t.blurLine, { rest: lockedCount })}</p>
                  <Link href="/pricing/" className="ss-primary rc-unlock-cta" data-shipsite-cta data-shipsite-moment="result">
                    {formatMessage(t.unlockCta, { n: entries.length })}
                  </Link>
                  <p className="rc-unlock-note">{t.unlockedLine}</p>
                </div>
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

export default function GlobalReferenceDatabaseCheckerPage() {
  const [strings, setStrings] = useState<UiStrings>(() => uiStringsFor("en"));

  useEffect(() => {
    const lang = document.documentElement.lang || navigator.language || "en";
    setStrings(uiStringsFor(lang.trim().toLowerCase().startsWith("es") ? "es" : "en"));
  }, []);

  return (
    <>
      <SiteHeader config={siteConfig} />
      <main id="main" tabIndex={-1}>
        <div className="ss-container rc-page-head">
          <h1>{data.h1}</h1>
          <p className="rc-lede">Paste a reference list or load the sample, then choose Harvard or IEEE in Citation style.</p>
        </div>

        <div id="checker" className="ss-container" style={{ scrollMarginTop: "96px" }}>
          <ReferenceCheckTool strings={strings} />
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
