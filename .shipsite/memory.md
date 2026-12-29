# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
- 2026-12-29 · 首页外链锚文本只使用品牌词（brand，如 Reference Checker / referencechecker.app）与长尾变体词（keyword_variant，如 free reference checker、check references online 等），停止追加精确匹配锚文本（exact match）以外的纯主词 exact 堆砌；同时 2026-12-31 至 2027-01-04 保护期内不动首页直答区、/ci — owner's words: "后续所有首页外链强制切向品牌词（brand）与长尾变体词（keyword_variant），停止继续追加 exact 锚文本。保护期 2026-12-31 至 2027-01-04 不动首页直答区、/citation-checker、/apa-citation-checker、/fake-citation-checker，不改定价 $9.99/$19.99/$49.99 永不过期额度包。" (from dijiang:turn_5203f4878087452cb399)

## Never do
- 2026-12-29 · Growth queue: stop the overlapping new-page plans new_page:reference-checker (head term already owned by home /) and new_page:apa-reference-checker (already live at /apa-citation-checker). Reserve new-page quota for genu — why: Owner decision (orq_r1n0epb6ap / orq_r1727eve1k): duplicate pages split ranking and quota. (from run_043fd7fa-98f)
- 2026-12-29 · Homepage backlink anchor text: brand (Reference Checker / referencechecker.app) and long-tail keyword_variant only (e.g. free reference checker, check references online); never append more exact-match keyword anchors. Pr — why: Owner decision (orq_r1n0epb6ap / orq_m1uorq): 38 of 43 submitted homepage backlinks were exact-match anchors; over-optimization risk. (from run_043fd7fa-98f)
- 2026-12-24 · Never validate, store or treat the Waffo Live Merchant ID (26-char string starting with "MER_") as a private key. Keep the Waffo Merchant ID secret card and the Waffo Live Private Key card as two separate cards. — why: Owner's explicit instruction when wiring live Waffo checkout for referencechecker.app credit packs. (from dijiang:turn_399d2a5223d942d48eef)
- 2026-12-23 · No dedicated Vancouver style SEO page — Vancouver is supported in the tool's citation-style selector only. — why: Owner decision in PRD v1.1 planning: vancouver style SERP is university library guides and Wikipedia, low buyer intent; tool selector support only. (from dijiang:turn_6140f8e0cb6147bbb605)

## Product decisions
- 2026-12-24 · Site is free-first again: /pricing/ credit packs render a non-interactive "Coming soon — checkout not open yet" line (no Buy anchors into /api/pay/checkout), and home/pricing/privacy copy says checkout opens later. Super — why: QA B1 commerce:free-first-residue on /pricing/ (2026-12-24 repair): buy links present while the approved launch state is free-first; owner approved contract declaration + live keys for the later go-live only. (from run_acf6dffc-d89)
- 2026-12-24 · Waffo checkout is live (owner-approved): Buy anchors hit /api/pay/checkout?plan=pack-starter|pack-researcher|pack-pro; Waffo API returns create.data.data.{sessionId,checkoutUrl} (no .checkoutSession, no .id/.url); wrangl — why: Turn 5-6 debug: checkout 503 came from misparsed Waffo response fields; fixed redirect to waffo.checkoutUrl and order ref waffo.sessionId. (from run_412c5c2e-de1)

## Open issues
- 2026-12-25 · Live Waffo binding resolved: production PAYMENT_MERCHANT_ID/PAYMENT_PRIVATE_KEY are bound (status keysBound:true, mode live); live webhook 6ca5dd84-33a1-4ac9-86be-31efcabc2124 registered at https://referencechecker.app/a — why: Replaces the earlier platform-packaging-fault open issue; status was re-checked 2026-12-25 after the platform fix landed. (from run_486fa089-847)
- 2026-12-25 · Live Waffo binding for referencechecker.app is blocked by a platform packaging fault, not by the owner's keys: live credentials are saved and verified, but the deployed production archive (ver_0f76e8d8-c42) ships without — why: Owner escalated after 7+ hours of failed auto-retries; future runs must not retry binding or promise timing, only re-check /api/pay/status after the platform fix lands. (from dijiang:turn_fc45c9e5666c4ec0a047)
- 2026-12-24 · QA keeps finding: commerce:free-first-residue:/pricing/ — this site launches free first (sign-in and payments are not connected yet), but /pricing/ still offers links into the Worker's sign-in or payment routes (/api/pay — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_cfe0346a-2cd-infra-qa)
- 2026-12-23 · 首页草稿已存在且已静态自检通过；未实际渲染（owner 浏览器额度 owner_browser_unavailable:daily_allowance_spent），下一环节需先渲染验证首屏再建站。 — why: render_draft 在回合 1 与回合 2 均因浏览器额度失败；草稿与契约一致但未经浏览器实测（折叠、对比度、320px 布局）。 (from run_196d5119-4af-design)

## Lessons
_(none yet)_
