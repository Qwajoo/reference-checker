// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.

/** Every string the site's code uses, in the primary language. */
const primary = {
  toolLabel: "Reference list checker",
  tabPaste: "Paste text",
  tabUpload: "Upload a file",
  sourceLabel: "Your reference list",
  sourcePlaceholder: "Paste your reference list here, or upload a file below.",
  fileLabel: "Upload a PDF, DOCX, BibTeX or TXT file",
  chooseFile: "Choose file",
  dropHint: "PDF, DOCX, BibTeX, TXT or TeX, up to 10 MB",
  loadedFile: "Loaded: {name}",
  styleLabel: "Citation style",
  sampleButton: "Load a sample list",
  primaryLabel: "Check references",
  notReadyLabel: "Add your references first",
  notReadyHint: "Add a reference list to enable the check.",
  workingLabel: "Checking…",
  checkProgress: "Checking {n} of {total}…",
  cancelCheck: "Cancel",
  checkTimeout: "The check timed out. Please try again.",
  checkRetry: "Retry",
  freeCostLine: "Free · 0 credits · in your browser",
  resultLabel: "Parsed entries",
  entryCount: "{n} entries",
  summaryLine: "Checked {n} references: {flagged} need a second look.",
  allClean: "Checked {n} references: no obvious problems found in the free pass.",
  editLabel: "Entry {n} as parsed",
  verdictOk: "Looks fine",
  verdictFlagged: "Needs a second look",
  clearLabel: "Clear",
  unlockedLine: "First 5 entries are free to read and correct.",
  blurLine: "{rest} more entries are parsed and waiting.",
  lockedStatusLine: "Locked entries: {locked}. The first {free} entries above are free to read and edit.",
  lockedStatusLabel: "Locked reference entries",
  unlockCta: "Unlock all {n} results & export report",
  limitLine: "Free check: up to 25 references, 3 checks a day.",
  listTooLong: "This list has {n} entries. The free check covers the first 25 — a credit pack checks the whole list.",
  dayLimitHit: "That is today's third free check. Credit packs remove the daily limit.",
  dayLimitShort: "3 free checks used today — see the packs",
  errorEmpty: "No references found. Paste a list with one entry per line, or upload a file.",
  errorBadFile: "That file could not be read. Try a text-based PDF, DOCX, BibTeX or TXT file.",
  errorScannedPdf: "This PDF looks scanned (image pages, no text layer). A text-based PDF or the copy-pasted list will work.",
  retryLabel: "Try again",
  freeScopeNote: "Free check scope: reviews citation formatting and structure only — it does not verify whether a source exists or is genuine. Existence and authenticity checks require external database lookup with a paid verification check.",
  privacyLine: "The free check runs entirely in your browser — nothing is uploaded.",
  noFile: "No file chosen",
  fileTooLarge: "That file is over 10 MB. Trim it or pick a smaller one.",
  headerCta: "Check references",
  skipToContent: "Skip to the tool",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
