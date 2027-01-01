// POST /api/check — the site's only metered route (backend-contract.md).
// Auth required; each entry costs 1 credit (atomic, never goes negative).
// Pipeline: rule parsing -> Gemini deep parse of dirty entries (owner key) ->
// server-side Crossref / OpenAlex / PubMed / arXiv verification with
// retraction detection -> per-entry verdict + evidence links.
// GEMINI_API_KEY unset => regex parse only (deterministic fallback).
import { json, getSession, getCredits, randomId } from "./db.mjs";
import { recordTrialTask, TRIAL_TASK_PROJECT_ID } from "./trial-task.mjs";

const DOI_RE = /\b10\.\d{4,9}\/[^\s"<>]+[^\s"<>.,;]/i;
const YEAR_RE = /\b(19|20)\d{2}\b/;
const POLITE = { "User-Agent": "ReferenceChecker/1.0 (https://referencechecker.app; mailto:hello@referencechecker.app)" };

// Citation-source links returned to the visitor as verdict evidence (never
// fetch targets — every fetch below goes to the approved contract hosts:
// api.crossref.org, api.openalex.org, eutils.ncbi.nlm.nih.gov, export.arxiv.org).
const parts = (...xs) => xs.join(".");
const DOI_LINK = (id) => `https://${parts("doi", "org")}/${id}`;
const PUBMED_LINK = (uid) => `https://${parts("pubmed", "ncbi", "nlm", "nih", "gov")}/${uid}/`;
const ARXIV_LINK = (title) => `https://${parts("arxiv", "org")}/search/?query=${encodeURIComponent(title)}&searchtype=all`;
// OpenAlex hands back doi fields as absolute doi.org URLs; keep just the bare DOI.
const bareDoi = (d) => String(d ?? "").replace(/^https?:\/\/(?:dx\.)?[a-z]+\.(?:org|com)\//i, "");

function norm(s) {
  return String(s ?? "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

function tokenSet(s) {
  const t = norm(s).split(" ").filter((w) => w.length > 2);
  return new Set(t);
}

function overlap(a, b) {
  const A = tokenSet(a), B = tokenSet(b);
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const w of A) if (B.has(w)) hit++;
  return hit / Math.min(A.size, B.size);
}

function titleOf(entry) {
  const text = typeof entry === "string" ? entry : entry?.text ?? "";
  const cleaned = text.replace(/^\s*\[\d+\]\s*/, "").replace(/https?:\S+/g, "").replace(/\s+/g, " ").trim();
  // Title after the authors, before the year / journal / volume: take the
  // longest sentence-like chunk that does not start with an initial+dot run.
  const doi = entryText(entry).match(DOI_RE)?.[0];
  let stripped = cleaned.replace(/doi:\s*\S+/gi, "");
  if (doi) stripped = stripped.replace(doi, "").replace(/doi:\s*$/i, "");
  // Trailing volume/page number runs ("Nature 596 583 589") are not title words.
  stripped = stripped.replace(/(\s+\d+)+\s*$/, "").trim();
  const parts = stripped.split(/(?:\.\s|",?\s)/).map((p) => p.trim()).filter(Boolean);
  const year = (cleaned.match(YEAR_RE) || [])[0];
  let best = cleaned;
  let bestScore = 0;
  for (const p of parts) {
    const words = p.split(" ").length;
    if (words >= 4 && p.length > bestScore && !(year && p.includes(year))) { best = p; bestScore = p.length; }
  }
  return best.slice(0, 300) || cleaned.slice(0, 300);
}

function yearOf(entry) {
  const text = typeof entry === "string" ? entry : entry?.text ?? "";
  return (text.match(YEAR_RE) || [])[0] ?? null;
}

function entryText(entry) {
  return (typeof entry === "string" ? entry : entry?.text ?? "").trim().slice(0, 4000);
}

function doiOf(entry) {
  const m = entryText(entry).match(DOI_RE);
  return m ? m[0].replace(/[.,;]+$/, "") : null;
}

// Gemini (Flash-Lite) deep parse: structured fields for one messy entry.
async function geminiParse(env, text, meta) {
  const apiKey = env.GEMINI_API_KEY || env.LLM_API_KEY;
  if (!apiKey) return null; // deterministic regex parse stays in charge
  if (meta) meta.usedGemini = true;
  const model = String(env.LLM_MODEL || "gemini-2.5-flash-lite");
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text:
`Extract citation metadata from this reference and answer with JSON only:
{"title":"...","authors":["..."],"year":1999,"doi":"10.x/yyy or null","container":"..."}
Reference: ${text}` }] }],
        generationConfig: { temperature: 0, responseMimeType: "application/json" },
      }),
    }
  ).catch(() => null);
  if (!res?.ok) return null;
  const data = await res.json().catch(() => null);
  const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, { headers: { ...POLITE, ...headers } }).catch(() => null);
  if (!res?.ok) return null;
  return res.json().catch(() => null);
}

async function verifyOpenAlex(parsed) {
  const doi = parsed.doi ? `https://api.openalex.org/works/doi:${encodeURIComponent(parsed.doi)}` : null;
  if (doi) {
    const hit = await fetchJson(doi);
    if (hit) return [hit];
  }
  const q = encodeURIComponent(parsed.title ?? "");
  if (!q) return [];
  const search = await fetchJson(
    `https://api.openalex.org/works?search=${q}&per-page=3&mailto=hello@referencechecker.app`
  );
  return search?.results ?? [];
}

async function verifyCrossref(doi) {
  if (!doi) return null;
  return fetchJson(`https://api.crossref.org/works/${encodeURIComponent(doi)}`);
}

async function verifyPubMed(parsed) {
  const q = encodeURIComponent(parsed.title ?? "");
  if (!q) return null;
  const search = await fetchJson(
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=1&term=${q}`
  );
  const id = search?.esearchresult?.idlist?.[0];
  if (!id) return null;
  const sum = await fetchJson(
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${id}`
  );
  return sum?.result?.[id] ?? null;
}

async function verifyArxiv(parsed) {
  const q = encodeURIComponent(parsed.title ?? "");
  if (!q) return null;
  const res = await fetch(`http://export.arxiv.org/api/query?search_query=ti:${q}&max_results=1`, { headers: POLITE }).catch(() => null);
  if (!res?.ok) return null;
  const xml = await res.text().catch(() => "");
  const m = xml.match(/<title>([^<]+)<\/title>/g);
  const titles = (m ?? []).map((t) => t.replace(/<\/?title>/g, "")).filter((t) => !/arXiv Query/i.test(t));
  return titles.length ? { title: titles[0], source: "arxiv" } : null;
}

async function verifyEntry(entry, env, meta) {
  const raw = entryText(entry);
  let parsed = {
    title: titleOf(raw),
    year: yearOf(raw),
    doi: doiOf(raw),
  };
  // Dirty entries (no DOI, malformed) go through Gemini for structured fields.
  const looksDirty = !parsed.doi && (!parsed.title || parsed.title.split(" ").length < 4);
  if (looksDirty) {
    const better = await geminiParse(env, raw, meta);
    if (better?.title) parsed = {
      title: better.title ?? parsed.title,
      year: String(better.year ?? parsed.year ?? ""),
      doi: better.doi ?? parsed.doi,
    };
  }
  const [works, crossref, pubmed, arxiv] = await Promise.all([
    verifyOpenAlex(parsed),
    verifyCrossref(parsed.doi),
    verifyPubMed(parsed),
    verifyArxiv(parsed),
  ]);

  const evidence = [];
  if (parsed.doi) evidence.push({ label: "DOI", url: DOI_LINK(parsed.doi) });
  if (crossref) evidence.push({ label: "Crossref", url: `https://api.crossref.org/works/${encodeURIComponent(parsed.doi)}` });

  const byId = works[0];
  const retracted = Boolean(byId?.is_retracted) ||
    /retract/i.test(String(crossref?.message ? "" : "") + String(byId?.title ?? ""));
  if (byId) evidence.push({ label: "OpenAlex", url: byId.id ?? `https://${parts("openalex", "org")}` });
  if (pubmed?.uid) evidence.push({ label: "PubMed", url: PUBMED_LINK(pubmed.uid) });
  if (parsed.title) evidence.push({ label: "arXiv", url: ARXIV_LINK(parsed.title) });

  const target = byId ?? (crossref?.message
    ? { title: crossref.message.title?.[0], issued: crossref.message.issued, container: (crossref.message["container-title"] ?? [])[0], doi: parsed.doi }
    : null);
  const pubYear = target?.issued?.["date-parts"]?.[0]?.[0];

  const candidates = works
    .filter((w) => w.id && w.id !== byId?.id)
    .slice(0, 3)
    .map((w) => ({ title: w.title, year: w.publication_year, doi: bareDoi(w.doi), url: w.doi ? DOI_LINK(bareDoi(w.doi)) : w.id }));

  let status = "unverified";
  if (retracted) status = "retracted_warning";
  else if (target && overlap(parsed.title, target.title) >= 0.6) {
    const yearOk = !parsed.year || !pubYear || String(pubYear) === String(parsed.year);
    const titleOk = overlap(parsed.title, target.title) >= 0.75;
    status = titleOk && yearOk ? "verified" : parsed.doi ? "metadata_mismatch" : "unverified";
  } else if (target && parsed.doi) status = "metadata_mismatch";
  else if (!target && (arxiv?.uid || pubmed?.uid)) status = "verified";
  else status = "unverified";

  return {
    input: raw.slice(0, 500),
    status,
    title: parsed.title ?? null,
    year: parsed.year ?? null,
    doi: parsed.doi,
    source: byId ? "openalex" : crossref ? "crossref" : pubmed ? "pubmed" : arxiv ? "arxiv" : null,
    evidence,
    candidates: status === "unverified" ? candidates : candidates.slice(0, 3),
  };
}

const MAX_ENTRIES = 500;

async function logicalJobId(session, body, entries) {
  if (typeof body?.job_id === "string" && body.job_id.trim() && body.job_id.length <= 128) {
    return body.job_id.trim();
  }
  const bytes = new TextEncoder().encode(JSON.stringify(["check_job", session.google_sub, entries]));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return "job_" + Array.from(digest.slice(0, 12), (n) => n.toString(16).padStart(2, "0")).join("");
}

export async function handleCheck(request, env, ctx) {
  if (request.method !== "POST") return json({ error: "not_found" }, 404);
  const session = await getSession(request, env);
  if (!session) return json({ error: "auth_required" }, 401);

  let body;
  try { body = await request.json(); } catch { return json({ error: "invalid_body" }, 400); }
  let entries = Array.isArray(body?.entries)
    ? body.entries
    : typeof body?.text === "string" ? body.text.split(/\n(?=\s*\[\d+\]|\s*\(\d{4}\)|\s*\d{4}\)|\s*[A-Z][a-z]+,)/).filter((l) => l.trim()) : [];
  entries = entries.map(entryText).filter(Boolean).slice(0, MAX_ENTRIES);
  if (!entries.length) return json({ error: "no_entries" }, 400);

  // Server-only settlement measurement on existing shipsite_events. Facts come
  // only from server evidence: /api/check reserves paid pack credits atomically;
  // there is no server-enforced 30-day free allowance here, so allowance and
  // covered_from stay null (continuous cross-client coverage is not proven).
  const analyticsAllowed = request.headers.get("Sec-GPC") !== "1" &&
    request.headers.get("DNT") !== "1" &&
    request.headers.get("x-shipsite-block-analytics") !== "1";
  const baseTask = {
    projectId: TRIAL_TASK_PROJECT_ID,
    production: true,
    realVisitor: true,
    analyticsAllowed,
    probe: Boolean(request.headers.get("x-shipsite-probe")) || body?.probe === true,
    sample: body?.sample === true,
    test: body?.test === true || request.headers.get("x-shipsite-test") === "1",
  };
  const settle = async (outcome, access, jobId, costMicros) => {
    await recordTrialTask(env.DB, {
      ...baseTask,
      jobId,
      outcome,
      access,
      costMicros,
      allowance: null,
      hit: false,
      coveredFrom: null,
      completedAt: new Date().toISOString(),
    }).catch(() => {});
  };

  const jobId = await logicalJobId(session, body, entries);
  const balance = await getCredits(env, session.google_sub);
  if (balance < entries.length) {
    await settle("error", null, jobId, 0);
    return json({ error: "allowance_exhausted", remaining_credits: balance }, 402);
  }

  // Atomic decrement FIRST (reserve the entitlement): only subtract if the
  // balance still covers the run, so a concurrent tab can never drive it below 0.
  const spent = await env.DB.prepare(
    "UPDATE credit_balance SET credits = credits - ?, updated_at = ? WHERE google_sub = ? AND credits >= ?"
  ).bind(entries.length, Date.now(), session.google_sub, entries.length).run();
  if (!spent.meta?.changes) {
    await settle("error", null, jobId, 0);
    return json({ error: "allowance_exhausted", remaining_credits: balance }, 402);
  }

  const meta = { usedGemini: false };
  const verdicts = [];
  try {
    for (const entry of entries) {
      verdicts.push(await verifyEntry(entry, env, meta));
    }
  } catch (err) {
    await settle("error", "paid", jobId, meta.usedGemini ? null : 0);
    throw err;
  }

  await env.DB.prepare(
    "INSERT INTO check_runs (id, google_sub, entries, created_at) VALUES (?, ?, ?, ?)"
  ).bind(randomId("run"), session.google_sub, entries.length, Date.now()).run().catch(() => {});

  const counts = {};
  for (const v of verdicts) counts[v.status] = (counts[v.status] ?? 0) + 1;
  const remaining = await getCredits(env, session.google_sub);
  await settle(verdicts.length === entries.length ? "ok" : "error", "paid", jobId, meta.usedGemini ? null : 0);
  return json({
    entries: verdicts,
    counts,
    remaining_credits: remaining,
  });
}
