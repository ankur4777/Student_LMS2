import { PortalNavigation } from "@/components/common/PortalNavigation";
import "../portal-qa.css";
import type { ReactNode } from "react";
import type { Metadata } from "next";

// Login and private portal routes must not appear in public search results.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

import "./parent-ui.css";
import "../shared-portal-theme.css";

export default function ParentLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return <PortalNavigation portal="parent"><div className="parent-ui-scope portal-qa-scope mysls-portal-theme">{children}</div></PortalNavigation>;
}
