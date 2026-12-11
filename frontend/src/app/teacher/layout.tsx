import { PortalNavigation } from "@/components/common/PortalNavigation";
import "../portal-qa.css";
import type { ReactNode } from "react";
import type { Metadata } from "next";

// Login and private portal routes must not appear in public search results.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

import "./teacher-ui.css";
import "../shared-portal-theme.css";
import "./teacher-grouped-sidebar.css";
import "./teacher-management-refresh.css";

export default function TeacherLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return <PortalNavigation portal="teacher"><div className="teacher-ui-scope portal-qa-scope mysls-portal-theme">{children}</div></PortalNavigation>;
}
