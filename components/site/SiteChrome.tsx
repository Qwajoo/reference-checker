import Link from "next/link";
import siteConfig from "@/lib/site-config.json";

type NavLink = { label?: string; title?: string; href?: string };
type Group = { title: string; links: NavLink[] };

const cfg = siteConfig as unknown as {
  title?: string;
  brandLogo?: string;
  nav?: NavLink[];
  footerGroups?: Group[];
  footerNote?: string;
};

const labelOf = (link: NavLink) => link.label ?? link.title ?? "";
const hrefOf = (link: NavLink) => link.href ?? "/";

export function SiteHeader() {
  const links = (cfg.nav ?? []).filter((l) => hrefOf(l) !== "/");
  return (
    <header className="ss-header">
      <div className="ss-header-in">
        <Link href="/" className="ss-brand" aria-label={`${cfg.title ?? "Reference Checker"} home`}>
          {cfg.brandLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cfg.brandLogo} alt="" width={28} height={28} />
          ) : null}
          <span>Reference Checker</span>
        </Link>
        <nav className="ss-nav" aria-label="Main">
          {links.map((link) => (
            <Link key={hrefOf(link)} href={hrefOf(link)}>{labelOf(link)}</Link>
          ))}
        </nav>
        <Link href="/#ref-split-tool" className="ss-header-cta">Check references</Link>
      </div>
    </header>
  );
}

export function SiteFooter() {
  const groups = cfg.footerGroups ?? [];
  return (
    <footer className="ss-footer">
      <div className="ss-footer-in">
        <div className="ss-footer-grid">
          {groups.map((group) => (
            <nav key={group.title} aria-label={group.title} className="ss-footer-group">
              <p className="ss-footer-title">{group.title}</p>
              <ul>
                {group.links.map((link) => (
                  <li key={hrefOf(link)}>
                    <Link href={hrefOf(link)}>{labelOf(link)}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        {cfg.footerNote ? <p className="ss-footer-note">{cfg.footerNote}</p> : null}
      </div>
    </footer>
  );
}
