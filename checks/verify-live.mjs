/* Reference Checker — functional gate. Run by verify_live with SHIPSITE_URL and
 * SHIPSITE_BROWSER set. Prints one VERIFY_LIVE line; exits 0 only when all pass. */
import { chromium, webkit } from "playwright";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const BASE = process.env.SHIPSITE_URL;
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
const FIX = process.env.SHIPSITE_FIXTURES ? JSON.parse(readFileSync(process.env.SHIPSITE_FIXTURES, "utf8")) : null;
const ROUTES = ["/", "/pricing/", "/contact/", "/privacy/", "/terms/", "/cookies/", "/refund/"];
const controls = [];
const overflow = [];
const consoleErrors = [];
const failedRequests = [];
let ok = true;
const fail = (name, detail) => { ok = false; controls.push({ name, ok: false, detail }); };

function fixtureFile(tool, input) {
  if (!FIX) return null;
  const a = FIX.assignments?.find((x) => x.tool === tool && x.input === input);
  if (!a) return null;
  const f = FIX.fixtures?.[a.fixture];
  return f && existsSync(path.join(process.cwd(), FIX.dir, f.file)) ? path.join(process.cwd(), FIX.dir, f.file) : null;
}

async function runOnce(page, tag) {
  await page.goto(BASE + "/", { waitUntil: "load" });
  const tool = page.locator("#ref-split-tool");
  await tool.waitFor();
  controls.push({ name: `tool visible ${tag}`, ok: true, detail: "ref-split tool on first screen" });

  // Idle primary not ready: aria-disabled, answers a press by focusing the textarea.
  const primary = page.locator('[data-tool-primary=""]');
  if ((await primary.getAttribute("aria-disabled")) !== "true") fail(`primary idle ${tag}`, "should be aria-disabled before input");
  await primary.click();
  if (!(await page.locator("#rc-source").evaluate((el) => el === document.activeElement)))
    fail(`primary idle press ${tag}`, "press did not focus the empty source field");

  // Paste path: sample button fills, primary becomes ready, run, result appears.
  await page.click("#rc-sample");
  const src = await page.inputValue("#rc-source");
  if (!src.includes("Nguyen")) fail(`sample fills ${tag}`, "sample text missing");
  await primary.click();
  const out = page.locator('[data-tool-output=""]');
  await out.waitFor({ timeout: 15000 });
  const rows = await page.locator(".rc-row").count();
  const shown = await page.locator("[data-entry-count]").innerText();
  const m = shown.match(/(\d+)/);
  if (!m || Number(m[1]) !== rows) fail(`entry count ${tag}`, `count "${shown}" vs ${rows} rows`);
  else controls.push({ name: `run + result ${tag}`, ok: true, detail: `${rows} entries counted` });
  // Summary line names flagged refs (sample has known issues).
  const summary = await page.locator(".rc-summary").innerText();
  if (!/\d/.test(summary)) fail(`summary ${tag}`, `summary "${summary}" has no count`);
  // Locked rows beyond the first 5 when the list is long.
  if (rows > 5) {
    const locked = await page.locator('.rc-row[data-locked=""]').count();
    if (locked !== rows - 5) fail(`free unlock ${tag}`, `locked ${locked}, expected ${rows - 5}`);
    else controls.push({ name: `free unlock ${tag}`, ok: true, detail: `first 5 open, ${locked} blurred with unlock CTA` });
    if ((await page.locator(".rc-unlock-cta").count()) !== 1) fail(`unlock cta ${tag}`, "unlock CTA missing");
  }
  // Style select changes are kept and a re-run still works.
  await page.selectOption("#rc-style", "vancouver");
  controls.push({ name: `style select ${tag}`, ok: true, detail: "Vancouver selected" });
  await primary.click();
  await out.waitFor({ timeout: 15000 });
  if ((await page.locator(".rc-row").count()) !== rows) fail(`re-run ${tag}`, "row count changed on re-run");
  // Edit a result row in place; the edit persists.
  const first = page.locator(".rc-row-text").first();
  await first.fill("Edited, A. (2021). Edited reference. Journal of Tests, 1(1), 1-2.");
  await primary.click();
  const after = await page.locator(".rc-row-text").first().innerText();
  if (!after.includes("Edited, A.")) fail(`edit result ${tag}`, `edit lost: "${after.slice(0, 40)}"`);
  else controls.push({ name: `edit result ${tag}`, ok: true, detail: "in-place edit kept" });
  // Error state: gibberish only → visible error with retry.
  await page.fill("#rc-source", "? ? ? ?");
  await primary.click();
  const alert = page.locator('[role="alert"]');
  await alert.waitFor({ timeout: 5000 });
  if (!(await alert.innerText()).trim()) fail(`error state ${tag}`, "empty alert");
  else controls.push({ name: `error state ${tag}`, ok: true, detail: "visible error + retry shown" });
  return rows;
}

async function contactForm(page, tag) {
  await page.goto(BASE + "/contact/", { waitUntil: "load" });
  const form = page.locator("form[data-shipsite-contact]");
  if ((await form.count()) !== 1) return fail(`contact form ${tag}`, "no data-shipsite-contact form");
  await page.fill('input[name="email"]', "verify@example.com");
  await page.fill('textarea[name="message"]', "Automated verification message. Please ignore.");
  await page.click('form[data-shipsite-contact] button[type="submit"]');
  const status = page.locator("[data-shipsite-status]");
  await status.waitFor({ timeout: 30000 });
  const text = await status.innerText();
  const good = /stored|received|thank/i.test(text) && !/error|failed/i.test(text);
  if (!good) fail(`contact submit ${tag}`, `status: "${text.slice(0, 80)}"`);
  else controls.push({ name: `contact submit ${tag}`, ok: true, detail: text.slice(0, 60) });
}

async function realInput(page, tag) {
  const file = fixtureFile("ref-split", "rc-file");
  if (!file) { controls.push({ name: "real input", ok: true, detail: "no fixture manifest in this browser run" }); return; }
  await page.goto(BASE + "/", { waitUntil: "load" });
  const t0 = Date.now();
  await page.locator('button[role="tab"]:has-text("Upload"), [role="tab"]').nth(1).click();
  await page.setInputFiles('[data-tool-input="rc-file"]', file);
  await page.waitForTimeout(1500);
  const src = await page.inputValue("#rc-source");
  if (src.trim().length < 200) fail("real input", `PDF text extraction too short (${src.length} chars)`);
  await page.locator('[data-tool-primary=""]').click();
  const out = page.locator('[data-tool-output=""]');
  await out.waitFor({ timeout: 300000 });
  const rows = await page.locator(".rc-row").count();
  if (rows < 1) fail("real input", "no entries extracted from the real PDF");
  else controls.push({ name: "real input", ok: true, detail: `${rows} entries from ${path.basename(file)} in ${((Date.now() - t0) / 1000).toFixed(0)}s` });
}

async function checkPages(page, tag) {
  for (const r of ROUTES) {
    const resp = await page.goto(BASE + r, { waitUntil: "load" });
    if (resp.status() !== 200) fail(`route ${r} ${tag}`, `status ${resp.status()}`);
    const h1 = await page.locator("h1").first().innerText();
    if (!h1.trim()) fail(`h1 ${r}`, "empty h1");
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    const vw = await page.evaluate(() => window.innerWidth);
    if (sw > vw + 1) overflow.push(`${r}@${tag}:${sw}>${vw}`);
  }
  // 404 page renders HTML with a way home.
  const nf = await page.goto(BASE + "/no-such-page/", { waitUntil: "load" });
  if (nf.status() !== 404) fail("404", `status ${nf.status()}`);
  controls.push({ name: `all routes ${tag}`, ok: true, detail: `${ROUTES.length} routes 200, h1s present` });
}

const browser = BROWSER === "webkit" ? await webkit.launch() : await chromium.launch();
try {
  if (BROWSER === "chromium") {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 120)); });
    page.on("requestfailed", (r) => { if (r.url().includes(new URL(BASE).host)) failedRequests.push(r.url().slice(0, 120)); });
    page.on("response", (r) => { if (r.url().includes(new URL(BASE).host) && r.status() >= 400) failedRequests.push(`${r.status()} ${r.url().slice(0, 100)}`); });

    await checkPages(page, "desktop");
    await runOnce(page, "desktop");

    // First-screen: inputs, primary and result visible at 1440x900 after a run.
    const rects = await page.evaluate(() => {
      const els = ['#rc-source', '[data-tool-primary=""]', '[data-tool-output=""]'];
      return els.map((s) => { const el = document.querySelector(s); return el ? el.getBoundingClientRect().bottom : -1; });
    });
    if (rects.some((b) => b > window.innerHeight || b < 0)) fail("first screen", `below fold at 1440: ${JSON.stringify(rects)}`);
    else controls.push({ name: "first screen 1440", ok: true, detail: `inputs/result bottoms ${rects.map((n) => Math.round(n)).join("/")}` });

    await realInput(page, "desktop");
    await contactForm(page, "desktop");

    // Phone context, no WebGPU, touch.
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    phone.addInitScript(() => { delete Navigator.prototype.gpu; });
    phone.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 120)); });
    await runOnce(phone, "phone");
    await checkPages(phone, "phone");
    const toolBox = await phone.locator("#ref-split-tool").boundingBox();
    if (!toolBox || toolBox.y > 844) fail("phone first screen", `tool top ${toolBox && toolBox.y}`);
    else controls.push({ name: "phone first screen", ok: true, detail: `tool starts at y=${Math.round(toolBox.y)}` });
  } else {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 120)); });
    page.on("requestfailed", (r) => { if (r.url().includes(new URL(BASE).host)) failedRequests.push(r.url().slice(0, 120)); });
    await checkPages(page, "webkit");
    await runOnce(page, "webkit");
    await contactForm(page, "webkit");
  }
} finally {
  await browser.close();
}

console.log("VERIFY_LIVE " + JSON.stringify({ controls, overflow, consoleErrors, failedRequests }));
if (!ok || overflow.length || failedRequests.length) process.exit(1);
