import { PortalNavigation } from "@/components/common/PortalNavigation";
import "../portal-qa.css";
import type { ReactNode } from "react";
import type { Metadata } from "next";

// Login and private portal routes must not appear in public search results.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

import "./student-ui.css";
import "../shared-portal-theme.css";
import FloatingTutorChatButton from "@/components/student/FloatingTutorChatButton";

export default function StudentLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <PortalNavigation portal="student">
      <div className="student-ui-scope portal-qa-scope mysls-portal-theme">
        {children}
        <FloatingTutorChatButton />
      </div>
    </PortalNavigation>
  );
}
