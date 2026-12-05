import Link from "next/link";

export function PortalEmptyIcon() {
  return <span className="portal-empty-icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5" /></svg></span>;
}

export default function PortalEmptyActions({ links }: { links: [string, string][] }) {
  return <nav className="portal-empty-actions" aria-label="Related pages">{links.map(([label, href]) => <Link key={href} href={href}>{label}<span aria-hidden="true"> →</span></Link>)}</nav>;
}
