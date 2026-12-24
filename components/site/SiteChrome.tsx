"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import siteConfigJson from "@/lib/site-config.json";
import { AccountArea } from "@/components/AccountArea";

export type SiteConfig = typeof siteConfigJson;

type NavLink = { label?: string; title?: string; href?: string };
type Group = { title: string; links: NavLink[] };

const labelOf = (link: NavLink) => link.label ?? link.title ?? "";
const hrefOf = (link: NavLink) => link.href ?? "/";

type HeaderProps = { config: SiteConfig; currentPath?: string };

export function SiteHeader({ config, currentPath }: HeaderProps) {
  const pathname = usePathname();
  const here = currentPath ?? pathname ?? "/";
  return (
    <header className="ss-header">
      <a className="rc-skip" href="#main">Skip to main content</a>
      <div className="ss-header-row">
        <Link href="/" className="ss-brand" aria-label={`${config.brandName ?? "Reference Checker"} home`}>
          {config.brandLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="ss-brand-mark" src={config.brandLogo} alt="" width={28} height={28} />
          ) : null}
          <span>Reference Checker</span>
        </Link>
        <nav className="ss-header-nav" aria-label="Main">
          {config.nav.map((link) => {
            const href = hrefOf(link);
            const path = href.replace(/\/$/, "") || "/";
            const current = here === href || here === path || (path !== "/" && here.startsWith(path));
            return (
              <Link key={href} href={href} aria-current={current ? "page" : undefined}>
                {labelOf(link)}
              </Link>
            );
          })}
        </nav>
        <div className="ss-header-actions">
          <Link href="/#ref-split-tool" className="ss-secondary rc-header-cta">Check references</Link>
          <AccountArea />
        </div>
      </div>
    </header>
  );
}

type FooterProps = { config: SiteConfig };

export function SiteFooter({ config }: FooterProps) {
  const groups = config.footerGroups ?? [];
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
        {config.footerNote ? <p className="ss-footer-note">{config.footerNote}</p> : null}
      </div>
    </footer>
  );
}
