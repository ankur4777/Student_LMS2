"use client";

import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

type Portal = "college-admin" | "teacher" | "student" | "parent";
type Visit = { pathname: string; url: string };
const NavigationContext = createContext<(() => void) | null>(null);

export function PortalNavigation({ portal, children }: { portal: Portal; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const visits = useRef<Visit[]>([]);

  useEffect(() => {
    const base = `/${portal}`;
    if (!pathname || pathname === `${base}/login` || !pathname.startsWith(`${base}/`)) {
      visits.current = [];
      return;
    }
    const existing = visits.current.findIndex(visit => visit.pathname === pathname);
    if (existing >= 0) visits.current = visits.current.slice(0, existing);
    visits.current.push({ pathname, url: pathname + window.location.search });
  }, [pathname, portal]);

  function goBack() {
    const base = `/${portal}`;
    const previous = visits.current.at(-2);
    // Direct links and reloads have no in-portal history. Return to the
    // feature list rather than guessing whether browser history is safe.
    const feature = pathname?.split("/")[2];
    const fallback = pathname && pathname.split("/").filter(Boolean).length > 2
      ? `${base}/${feature}`
      : `${base}/dashboard`;
    router.push(previous?.url || fallback);
  }

  return <NavigationContext.Provider value={goBack}>{children}</NavigationContext.Provider>;
}

export function PortalBackButton() {
  const goBack = useContext(NavigationContext);
  const pathname = usePathname();
  if (!goBack || !pathname || /\/(dashboard|login)\/?$/.test(pathname)) return null;

  return (
    <button type="button" onClick={goBack}
      className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-2 mb-2"
      aria-label="Go back to previous portal page">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="m12 5-7 7 7 7M5 12h14" />
      </svg>
      Back
    </button>
  );
}
