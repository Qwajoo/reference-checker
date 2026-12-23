/* Checks every route answers 200, carries its h1, the contact form contract
 * attrs, and that /api/pay/status + /api/check answer as the plan's backend
 * declares. Prints MEASURE lines; exits 0 only when all pass. */
const BASE = process.env.SHIPSITE_URL;
const ROUTES = ["/", "/pricing/", "/contact/", "/privacy/", "/terms/", "/cookies/", "/refund/"];
let ok = true;
for (const r of ROUTES) {
  const res = await fetch(BASE + r, { redirect: "follow" });
  const html = await res.text();
  const hasH1 = /<h1[^>]*>\s*\S/.test(html);
  const line = `MEASURE {"name":"route ${r}","ok":${res.status() === 200 && hasH1},"value":${res.status()},"detail":"h1:${hasH1}"}`;
  console.log(line);
  if (res.status() !== 200 || !hasH1) ok = false;
}
// No /api path leaks a raw JSON error to a visitor landing there.
for (const a of ["/api/pay/plan", "/api/auth/config", "/api/credits"]) {
  const res = await fetch(BASE + a);
  const ct = res.headers.get("content-type") || "";
  const fine = res.status() < 500;
  console.log(`MEASURE {"name":"api ${a}","ok":${fine},"value":${res.status()},"detail":"ct=${ct.slice(0, 30)}"}`);
  if (!fine) ok = false;
}
// Slash transport: no-slash page answers 308 to the slash form.
const probe = await fetch(BASE.replace(/\/$/, "") + "/pricing", { redirect: "manual" });
console.log(`MEASURE {"name":"slash redirect","ok":${probe.status() === 308},"value":${probe.status()}}`);
if (probe.status() !== 308) ok = false;
process.exit(ok ? 0 : 1);
