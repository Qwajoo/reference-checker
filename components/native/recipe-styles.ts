// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>.
// The page's geometry is the platform's layout kit (app/frame.css); the site's
// look is this recipe and the styles its engineer writes. Rules that fetch,
// execute or cover the page are not allowed in it.
export const recipeStyles: string = `:root{
  --background:#F1F4F2;
  --surface:#FFFFFF;
  --surface-alt:#E4EBE7;
  --text:#17272F;
  --text-quiet:#4A5A55;
  --accent:#0B6B58;
  --on-accent:#FFFFFF;
  --band:#142B24;
  --ss-measure:60ch;
  --on-band:#F1F4F2;
  --verdict-found:#0B6B58;
  --verdict-mismatch:#8A6A00;
  --verdict-notfound:#A02B2B;
  --verdict-retracted:#5E1220;
  --line:#D3DDD8;
  --radius:10px;
  --radius-inner:6px;
}
html{background:var(--background);color:var(--text);font-family:'Figtree',ui-sans-serif,system-ui,sans-serif;font-size:17px;line-height:1.6;}
h1,h2,h3,.ss-display{font-family:'Lora',Georgia,serif;font-weight:600;letter-spacing:-0.01em;}
.ss-header{background:var(--band);color:var(--on-band);}
.ss-header a{color:var(--on-band);}
/* One button language site-wide, for buttons, links and label-as-button
 * alike: primary = accent fill, secondary = surface fill with a dark edge,
 * same radius and height whichever element carries the class. */
.ss-primary,button.ss-primary{background:var(--accent);color:var(--on-accent);border:0;border-radius:var(--radius-inner);min-height:44px;}
a.ss-primary:hover,button.ss-primary:hover{background:#095A4B;}
a.ss-primary:active,button.ss-primary:active{background:#07493C;}
.ss-primary[aria-disabled="true"],button.ss-primary[aria-disabled="true"]{background:var(--accent);color:var(--on-accent);opacity:.5;cursor:not-allowed;}
.ss-secondary,button.ss-secondary{background:var(--surface);color:var(--text);border:1.5px solid #17272F;border-radius:var(--radius-inner);min-height:44px;}
.ss-secondary:hover,button.ss-secondary:hover{background:#E4EBE7;}
.ss-secondary:active,button.ss-secondary:active{background:#D3DDD8;}
.ss-secondary[aria-disabled="true"],button.ss-secondary[aria-disabled="true"]{border-color:#9DB8B0;color:#4A5A55;background:var(--surface);cursor:not-allowed;}
.ss-drop{background:var(--surface);border:1.5px solid var(--line);border-radius:var(--radius);}
.ss-drop:hover{border-color:#0B6B58;background:#F7FAF8;}
.ss-drop:focus-visible{outline:2px solid #0B6B58;outline-offset:2px;}
.ss-drop.is-dragover{border:2px solid #0B6B58;background:#DFEFE9;}
.verdict-chip{display:inline-block;border-radius:999px;padding:2px 10px;font-size:14px;font-weight:600;}
.verdict-found{background:#DFEFE9;color:#0B4A3D;}
.verdict-mismatch{background:#F1E8CB;color:#5E4700;}
.verdict-notfound{background:#F5DCDC;color:#7C1D1D;}
.verdict-retracted{background:#EBD3D8;color:#4E0E19;}
textarea,input,select{background:var(--surface);border:1.5px solid #6F847C;border-radius:var(--radius-inner);min-height:44px;}
input[type="text"],input[type="email"],textarea{padding:10px 12px;}
select{accent-color:#0B6B58;padding-right:34px;}
textarea:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #0B6B58;outline-offset:1px;}
textarea:disabled,input:disabled,select:disabled{background:#E4EBE7;color:#4A5A55;border-color:#D3DDD8;cursor:not-allowed;}
input[type="range"]{accent-color:#0B6B58;min-height:44px;}
a:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid #0B6B58;outline-offset:2px;}
@media (prefers-reduced-motion: reduce){*{animation:none!important;transition:none!important;}}
/* Before anything is entered the check step waits as a quiet outline, never the
 * loudest thing on screen; the input step (paste area, choose-file action)
 * leads. Once text or a file is in, the check button takes its primary look. */
button.rc-primary[aria-disabled="true"]{background:var(--surface);color:var(--text-quiet);border:1.5px solid #9DB8B0;opacity:1;cursor:not-allowed;}
button.rc-primary[aria-disabled="true"]:hover{background:var(--surface);}
.ss-drop .ss-file{border-color:var(--accent);color:#0B4A3D;font-weight:700;}
/* Chrome: skip link, header, footer */
.rc-skip{position:fixed;left:16px;top:-120px;background:var(--surface);color:var(--text);padding:10px 16px;border-radius:var(--radius-inner);z-index:100;font-weight:600;box-shadow:0 2px 10px rgba(0,0,0,.18);transition:none;}
.rc-skip:focus,.rc-skip:focus-visible{top:12px;left:16px;outline:2px solid var(--accent);outline-offset:2px;}
main#main:focus{outline:none;}
.ss-header{font-size:16px;}
.rc-header-in{max-width:1200px;margin:0 auto;display:flex;align-items:center;gap:28px;padding:12px 24px;}
.rc-brand{display:inline-flex;align-items:center;gap:10px;font-weight:700;font-family:'Lora',Georgia,serif;font-size:18px;text-decoration:none;color:var(--on-band);}
.rc-brand img{display:block;}
.rc-header-nav{display:flex;align-items:center;gap:20px;margin-left:auto;}
.rc-header-nav a{text-decoration:none;color:var(--on-band);opacity:.92;padding:8px 2px;}
.rc-header-nav a:hover{opacity:1;text-decoration:underline;text-underline-offset:4px;}
.rc-header-nav a[aria-current=page]{text-decoration:underline;text-underline-offset:4px;font-weight:600;}
.rc-header-cta{background:var(--accent);color:var(--on-accent)!important;border-radius:var(--radius-inner);padding:10px 18px!important;min-height:44px;display:inline-flex;align-items:center;opacity:1!important;font-weight:600;}
.rc-header-cta:hover{background:#095A4B;text-decoration:none!important;}
.rc-header-cta:active{background:#07493C;}
@media (max-width:520px){.rc-header-in{gap:14px;padding:12px 16px;flex-wrap:wrap;}.rc-header-nav{gap:14px;}}
/* Footer */
.rc-footer{background:var(--band);color:var(--on-band);font-size:15px;}
.rc-footer-in{max-width:1200px;margin:0 auto;padding:40px 24px 28px;display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:32px;}
.rc-footer h2{font-size:15px;font-family:'Figtree',ui-sans-serif,sans-serif;font-weight:700;margin:0 0 12px;letter-spacing:.02em;}
.rc-footer ul{list-style:none;margin:0;padding:0;display:grid;gap:8px;}
.rc-footer a{color:var(--on-band);opacity:.88;text-decoration:none;}
.rc-footer a:hover{opacity:1;text-decoration:underline;text-underline-offset:3px;}
.rc-footer-note{max-width:1200px;margin:0 auto;padding:0 24px 28px;font-size:13px;opacity:.7;}
.rc-page-head h1{font-size:var(--text-display,var(--step-4,34px));line-height:1.15;margin:0;}
/* Pricing: the pack cards stand side by side on the first screen, the
 * recommended pack highlighted, comparison table and FAQ below. */
#plans.ss-section{max-width:1200px;}
.rc-plan-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:18px;align-items:stretch;}
@media (max-width:640px){.rc-plan-grid{grid-template-columns:1fr;}}
.rc-plan{position:relative;display:flex;flex-direction:column;gap:10px;margin:0;padding:22px 20px 20px;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);}
.rc-plan h2{margin:0;font-size:20px;}
.rc-plan-price{margin:0;font-size:26px;font-weight:700;}
.rc-plan-flag{position:absolute;top:-12px;left:20px;margin:0;background:var(--accent);color:var(--on-accent);font-size:13px;font-weight:700;padding:3px 10px;border-radius:999px;}
.rc-plan-sizes{list-style:none;margin:0;padding:0;display:grid;gap:8px;}
.rc-plan-size{display:grid;gap:2px;font-size:15px;border:1px dashed var(--line);border-radius:var(--radius-inner);padding:8px 10px;}
.rc-plan-body{font-size:14px;color:var(--text-quiet);margin:0;}
.rc-plan-cta{margin-top:auto;display:inline-flex;align-items:center;justify-content:center;text-align:center;min-height:48px;padding:12px 18px;border-radius:var(--radius-inner);}
.rc-plan-featured{border-color:var(--accent);box-shadow:0 0 0 2px #DFEFE9;}
.rc-plan-soon{margin-top:18px;}
/* Home first screen */
.rc-home-h1{font-size:clamp(26px,3.2vw,34px);line-height:1.2;margin:0;padding:28px 0 16px;max-width:80ch;}
.rc-home-hint{margin:0 0 var(--ss-related);padding:0;font-size:16px;color:var(--text-quiet);}
.rc-home-intro{margin:0;padding:0;font-size:17px;max-width:56ch;}
.rc-plan-soon-strong{display:block;margin-top:6px;font-size:14px;color:var(--text-quiet);}
/* Tool extras */
.rc-tabs{display:flex;gap:8px;margin-bottom:0;}
.rc-tab{background:var(--surface);color:var(--text);border:1.5px solid #17272F;border-radius:999px;min-height:40px;padding:8px 18px;font-size:15px;font-weight:600;cursor:pointer;}
.rc-tab:hover{border-color:var(--accent);background:#F7FAF8;}
.rc-tab[aria-selected=true]{background:#DFEFE9;border-color:var(--accent);color:#0B4A3D;}
.rc-source{width:100%;min-height:120px;resize:vertical;font-family:inherit;font-size:16px;line-height:1.5;}
.rc-count{font-size:15px;color:var(--text-quiet);margin-top:8px;}
.rc-lead-line{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:10px;}
.rc-privacy{font-size:13px;color:var(--text-quiet);margin-top:0;}
.rc-root > .rc-freeline{margin-top:0.75rem;margin-bottom:0;}
.rc-scope-note{font-size:13px;line-height:1.5;color:var(--text-quiet);margin:0 0 10px;}
/* The tool's controls stack with one visible gap, desktop and mobile alike
 * (same pattern the kit draws for a hero tool): one column, one token. */
.rc-root .ss-tool{display:flex;flex-direction:column;align-items:stretch;gap:var(--ss-related,10px);}
.rc-root .ss-tool > * {margin-block:0;}
/* Desktop: inputs on the left, the result beside them on the right, so the
 * whole loop (paste, upload, settings, sample, start, result) fits one
 * 1440x900 screen. Below 900px the tool stacks as one column again. */
@media (min-width:900px){
  .rc-root .ss-tool{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);column-gap:28px;row-gap:var(--ss-related,10px);align-items:start;align-content:start;}
  .rc-root .ss-tool > .rc-result{grid-column:2;grid-row:1 / span 40;}
}
.rc-error{background:#F5DCDC;color:#7C1D1D;border-radius:var(--radius-inner);padding:10px 14px;font-size:15px;margin-top:0;display:flex;gap:12px;align-items:center;flex-wrap:wrap;}
.rc-ledger{list-style:none;margin:0;padding:0;display:grid;gap:8px;}
.rc-entry{position:relative;border:1px solid var(--line);border-radius:var(--radius-inner);padding:8px;background:var(--surface);}
.rc-entry textarea{width:100%;min-height:52px;font-size:15px;}
.rc-chip{margin-left:8px;}
.rc-entry[aria-disabled=true] textarea{filter:blur(5px);color:transparent;}
.rc-unlock{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;padding:12px;}
.rc-unlock-cta{background:var(--accent);color:var(--on-accent);border-radius:var(--radius-inner);padding:12px 18px;font-weight:700;text-decoration:none;font-size:15px;min-height:48px;display:inline-flex;align-items:center;}
.rc-unlock-cta:hover{background:#095A4B;}
.rc-unlock-note{font-size:13px;color:var(--text);background:var(--surface);border-radius:var(--radius-inner);padding:2px 8px;}
/* Home only: inline locked-count notice in normal flow after the free rows,
 * with locked rows staying blurred and non-editable below it. */
.rc-result-inline-unlock .rc-unlock{position:static;inset:auto;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:10px;text-align:left;margin:12px 0;padding:14px 16px;border:1px solid var(--line);border-left:4px solid var(--accent);border-radius:var(--radius-inner);background:var(--surface);box-shadow:0 1px 3px rgba(11,74,61,.08);overflow:visible;z-index:auto;}
.rc-result-inline-unlock .rc-unlock p{margin:0;color:var(--text);font-size:15px;line-height:1.5;}
.rc-result-inline-unlock .rc-unlock .rc-unlock-note{background:transparent;padding:0;}
.rc-result-inline-unlock .rc-unlock-cta{position:relative;z-index:1;pointer-events:auto;cursor:pointer;text-decoration:none;display:inline-flex;}
.rc-result-inline-unlock .rc-unlock-cta:hover{background:#095A4B;color:var(--on-accent);text-decoration:underline;text-underline-offset:3px;box-shadow:0 2px 8px rgba(11,74,61,.2);}
.rc-result-inline-unlock .rc-unlock-cta:focus-visible{outline:3px solid #0B4A3D;outline-offset:3px;background:#095A4B;color:var(--on-accent);text-decoration:underline;text-underline-offset:3px;}
.rc-result-inline-unlock .rc-ledger-locked{margin-top:12px;}
.rc-result-inline-unlock .rc-row[data-locked]{border-style:dashed;opacity:.85;}
.rc-result-inline-unlock .rc-row[data-locked] .rc-row-text{filter:blur(5px);pointer-events:none;user-select:none;cursor:default;}
.rc-progress{margin-top:10px;font-size:15px;color:var(--text-quiet);}
/* Home mid-page anchors: worked example, steps, credit-packs table */
.rc-step-n{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;margin-right:10px;border-radius:999px;background:var(--accent);color:var(--on-accent);font-size:14px;font-weight:700;font-family:'Figtree',ui-sans-serif,system-ui,sans-serif;}
.rc-example-figure{margin:20px 0 0;padding:0;border:1px solid var(--line);border-radius:var(--radius);background:var(--surface);overflow:hidden;}
.rc-example-figure figcaption{padding:10px 16px;border-bottom:1px solid var(--line);color:var(--text-quiet);}
.rc-example-list{list-style:none;margin:0;padding:8px 16px;display:grid;gap:10px;}
.rc-example-row{display:flex;gap:12px;align-items:center;flex-wrap:wrap;}
.rc-example-ref{font-family:ui-monospace,'SFMono-Regular',Menlo,monospace;font-size:14px;color:var(--text-quiet);word-break:break-word;}
.rc-pack-summary{margin:24px 0 0;max-width:720px;}
.rc-pack-table{width:100%;border-collapse:collapse;font-size:15px;}
.rc-pack-table caption{caption-side:top;text-align:left;padding:10px 16px;color:var(--text-quiet);}
.rc-pack-table th,.rc-pack-table td{padding:10px 16px;border-top:1px solid var(--line);text-align:left;vertical-align:top;}
.rc-pack-table thead th{border-top:0;background:var(--surface-alt);font-family:'Figtree',ui-sans-serif,system-ui,sans-serif;}
@media (max-width:520px){.rc-pack-table thead th{min-width:8.5rem;white-space:nowrap;}.rc-pack-table thead th:first-child{min-width:5.5rem;}.rc-pack-table th,.rc-pack-table td{padding:8px 12px;}}
/* One vertical rhythm and one prose measure across reading sections.
 * Paragraphs and list items take the measure token (60ch, about 68 characters
 * a line) so reading text never runs past ~75 characters; wider children such
 * as tables keep the section's own width. */
main{--ss-measure:760px;--ss-lead:880px;}
main .ss-section{margin-top:0;padding-block:var(--ss-section);}
main .ss-section:not(.ss-band) + .ss-section:not(.ss-band){margin-top:0;padding-block-start:var(--ss-section);}
main > .ss-container,main > .rc-root{margin-top:0;margin-bottom:0;padding-block:var(--ss-section);}
main > details.rc-depth{margin-top:0;margin-bottom:0;padding-block:var(--space-xs);}
main > .ss-container:first-child,main > .ss-section:first-child{padding-block-start:0;}
main > .ss-container .rc-tool-after{margin-top:var(--space-l);}
main .ss-section p,main .ss-section li{max-width:var(--ss-measure);}
/* Every section's content sits on the page's shared content edge (the same
 * line the page head and the tool block use), not the wider feature line. */
main .ss-section:not([data-reading]):not(.ss-band) > .ss-container{grid-column:content;}
main .ss-head,main .ss-lead,main .ss-section h1,main .ss-section h2,main .ss-section h3,main h1,main h2,main h3,.rc-lede,.rc-home-h1,.rc-home-hint{max-width:880px;text-wrap:balance;}
.rc-page-head.ss-container{inline-size:auto;margin-inline:0;}
.rc-lede{max-width:56ch;text-wrap:balance;}
main p,main li{text-wrap:pretty;}
.rc-root + .rc-root{margin-top:0;}
.rc-who-img{display:block;width:100%;max-width:760px;height:auto;border-radius:var(--radius-inner);border:1px solid var(--line);margin-top:16px;}
`;
