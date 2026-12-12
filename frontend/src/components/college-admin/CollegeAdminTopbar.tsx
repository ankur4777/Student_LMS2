"use client";
import { PortalBackButton } from "@/components/common/PortalNavigation";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { formatAdminName } from "@/utils/adminFormat";

import RoleSessionKeeper from "@/components/auth/RoleSessionKeeper";

import NotificationPopup from "@/components/notifications/NotificationPopup";

interface CollegeAdminTopbarProps {
  name: string;
  organization: string;
}

export default function CollegeAdminTopbar({
  name,
  organization,
}: CollegeAdminTopbarProps) {
  const router = useRouter();
  const [unreadLeaveCount, setUnreadLeaveCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);

  const handleLogout = () => {
    localStorage.removeItem("college_admin_access_token");
    localStorage.removeItem("college_admin_refresh_token");
    localStorage.removeItem("college_admin_user");

    router.replace("/college-admin/login");
  };

  return (
    <>
      <RoleSessionKeeper
        accessTokenKey="college_admin_access_token"
        refreshTokenKey="college_admin_refresh_token"
        userStorageKey="college_admin_user"
        loginPath="/college-admin/login"
      />

      <NotificationPopup
        role="college_admin"
        tokenKey="college_admin_access_token"
        userStorageKey="college_admin_user"
        loginPath="/college-admin/login"
        onUnreadLeaveCountChange={setUnreadLeaveCount}
        onUnreadCountChange={setUnreadCount}
      />

      <header className="teacher-topbar">
        <div>
          <PortalBackButton />
          <h4 className="mb-1">
            College Admin Dashboard
          </h4>

          <p className="mb-0 text-muted">
            {organization.trim().toLowerCase() === "kpu" ? "KPU" : organization}
          </p>
        </div>

        <div className="d-flex align-items-center flex-wrap gap-3">
          <Link href="/college-admin/notifications" className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-2" aria-label={`Notifications, ${unreadCount} unread`}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>{unreadCount>0&&<span className="badge bg-danger">{unreadCount}</span>}</Link>
          <Link
            href="/college-admin/leave-requests"
            className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-2 text-nowrap"
            aria-label={`Leave requests${unreadLeaveCount ? `, ${unreadLeaveCount} unread alerts` : ""}`}
            onClick={() => window.dispatchEvent(new Event("lms:leave-requests-open"))}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
            </svg>
            Leave Requests
            {unreadLeaveCount > 0 && <span className="badge bg-danger" aria-live="polite">{unreadLeaveCount}</span>}
          </Link>
          <div>
            <strong>{formatAdminName(name)}</strong>
            <div className="small text-muted">
              College Admin
            </div>
          </div>

          <button
            type="button"
            className="btn btn-outline-danger btn-sm"
            onClick={handleLogout}
          >
            Logout
          </button>
        </div>
      </header>
    </>
  );
}
