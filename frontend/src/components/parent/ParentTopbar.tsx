"use client";
import { PortalBackButton } from "@/components/common/PortalNavigation";
import { formatAdminName as formatPortalName } from "@/utils/adminFormat";

import { useEffect, useState } from "react";
import { avatarInitials } from "@/utils/avatarInitials";
import { useRouter } from "next/navigation";

import RoleSessionKeeper from "@/components/auth/RoleSessionKeeper";

import NotificationPopup from "@/components/notifications/NotificationPopup";
import ParentIcon from "@/components/parent/ParentIcon";

interface ParentTopbarProps {
  name: string;
  organization?: string;
}


export default function ParentTopbar({
  name,
  organization,
}: ParentTopbarProps) {
  const router = useRouter();
  const [picture, setPicture] = useState("");
  useEffect(() => {
    function refresh() {
      try { setPicture(JSON.parse(localStorage.getItem("parent_user") || "{}").profile_picture || ""); } catch { setPicture(""); }
    }
    refresh();
    window.addEventListener("parent:profile-updated", refresh);
    return () => window.removeEventListener("parent:profile-updated", refresh);
  }, []);

  const handleLogout = () => {
    localStorage.removeItem("parent_access_token");
    localStorage.removeItem("parent_refresh_token");
    localStorage.removeItem("parent_user");
    router.replace("/parent/login");
  };

  return (
    <>
      <RoleSessionKeeper
        accessTokenKey="parent_access_token"
        refreshTokenKey="parent_refresh_token"
        userStorageKey="parent_user"
        loginPath="/parent/login"
      />

      <NotificationPopup
        role="parent"
        tokenKey="parent_access_token"
        userStorageKey="parent_user"
        loginPath="/parent/login"
      />

      <header className="student-topbar parent-topbar">
        <div className="parent-topbar-title">
          <PortalBackButton />
          <h4 className="mb-1">Parent Portal</h4>
          <p className="mb-0">Welcome back, {formatPortalName(name)}</p>
        </div>

        <div className="parent-topbar-actions">
          {organization && (
            <div className="parent-topbar-organization">
              <ParentIcon name="school" size={16} />
              <span>{organization}</span>
            </div>
          )}

          <div className="parent-topbar-user">
            <span className="parent-topbar-avatar">
              {picture ? <img src={picture} alt="Parent profile" style={{width:"100%",height:"100%",borderRadius:"50%",objectFit:"cover"}} onError={()=>setPicture("")} /> : avatarInitials(name)}
            </span>
            <div>
              <strong>{formatPortalName(name)}</strong>
              <small>Parent</small>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-outline-danger btn-sm parent-logout-button"
            onClick={handleLogout}
          >
            Logout
          </button>
        </div>
      </header>
    </>
  );
}
