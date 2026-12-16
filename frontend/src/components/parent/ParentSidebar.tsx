"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";
import "../student/student-grouped-sidebar.css";
import StudentIcon, { type StudentIconName } from "@/components/student/StudentIcon";

import ProductCredit from "@/components/common/ProductCredit";
import OrganizationBrand from "@/components/common/OrganizationBrand";
import ParentIcon, {
  ParentIconName,
} from "@/components/parent/ParentIcon";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

type ParentFeatureKey =
  | "attendance"
  | "assignments"
  | "results"
  | "documents"
  | "recorded_courses"
  | "fees"
  | "notifications";

type ParentNavItem = {
  label: string;
  href: string;
  icon: ParentIconName;
  featureKey?: ParentFeatureKey;
};

type ParentNavSection = {
  label: string;
  icon: StudentIconName;
  items: ParentNavItem[];
};

type Child = {
  student_profile_id: number;
};

const navSections: ParentNavSection[] = [
  {
    label: "Main",
    icon: "dashboard",
    items: [
      {
        label: "Dashboard",
        href: "/parent/dashboard",
        icon: "dashboard",
      },
    ],
  },
  {
    label: "Children & Academics",
    icon: "school",
    items: [
      {
        label: "My Children",
        href: "/parent/children",
        icon: "children",
      },
      {
        label: "Attendance",
        href: "/parent/attendance",
        icon: "attendance",
        featureKey: "attendance",
      },
      {
        label: "Leave Requests",
        href: "/parent/leave-requests",
        icon: "calendar",
      },
      {
        label: "Assignments",
        href: "/parent/assignments",
        icon: "assignments",
        featureKey: "assignments",
      },
      {
        label: "Results",
        href: "/parent/results",
        icon: "results",
        featureKey: "results",
      },
      {
        label: "Documents",
        href: "/parent/documents",
        icon: "documents",
        featureKey: "documents",
      },
    ],
  },
  {
    label: "Learning",
    icon: "video",
    items: [
      {
        label: "Recorded Courses",
        href: "/parent/recorded-courses",
        icon: "courses",
        featureKey: "recorded_courses",
      },
    ],
  },
  {
    label: "Finance",
    icon: "fees",
    items: [
      {
        label: "Fees",
        href: "/parent/fees",
        icon: "fees",
        featureKey: "fees",
      },
    ],
  },
  {
    label: "Communication",
    icon: "notifications",
    items: [
      {
        label: "Notifications",
        href: "/parent/notifications",
        icon: "notifications",
        featureKey: "notifications",
      },
    ],
  },
  {
    label: "Account",
    icon: "profile",
    items: [
      {
        label: "Profile",
        href: "/parent/profile",
        icon: "profile",
      },
    ],
  },
];

const parentFeatureKeys: ParentFeatureKey[] = [
  "attendance",
  "assignments",
  "results",
  "documents",
  "recorded_courses",
  "fees",
  "notifications",
];

function allParentFeaturesAllowed() {
  return Object.fromEntries(
    parentFeatureKeys.map((key) => [key, true])
  ) as Record<ParentFeatureKey, boolean>;
}

export default function ParentSidebar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [unreadCount,setUnreadCount]=useState(0);
  const activeGroup=navSections.find(section=>section.label!=="Main"&&section.items.some(item=>pathname===item.href||pathname?.startsWith(item.href+"/")))?.label||null;
  const [openGroup,setOpenGroup]=useState<string|null>(activeGroup);
  useEffect(()=>{setOpenGroup(activeGroup);setOpen(false);},[activeGroup,pathname]);
  const [featureAccess, setFeatureAccess] = useState<
    Record<ParentFeatureKey, boolean> | null
  >(null);

  useEffect(() => {
    let active = true;

    const loadFeatureAccess = async () => {
      const token = localStorage.getItem("parent_access_token");

      if (!token) {
        return;
      }

      try {
        const childrenResponse = await fetch(
          `${API_BASE}/api/accounts/parent/children/`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
          }
        );

        if (!childrenResponse.ok) {
          return;
        }

        const childrenResult = await childrenResponse.json();
        const children = (childrenResult.children || []) as Child[];

        if (children.length === 0) {
          if (active) {
            setFeatureAccess(allParentFeaturesAllowed());
          }
          return;
        }

        const accessResults = await Promise.all(
          children.map(async (child) => {
            const response = await fetch(
              `${API_BASE}/api/academics/parent/student/${child.student_profile_id}/feature-access/`,
              {
                headers: {
                  Authorization: `Bearer ${token}`,
                },
                cache: "no-store",
              }
            );

            if (!response.ok) {
              throw new Error(
                "Unable to load parent feature access."
              );
            }

            const result = await response.json();

            return result.features as Partial<
              Record<ParentFeatureKey, boolean>
            >;
          })
        );

        const aggregatedAccess = Object.fromEntries(
          parentFeatureKeys.map((featureKey) => [
            featureKey,
            accessResults.some(
              (features) =>
                features?.[featureKey] !== false
            ),
          ])
        ) as Record<ParentFeatureKey, boolean>;

        if (active) {
          setFeatureAccess(aggregatedAccess);
        }
      } catch {
        // Keep navigation available if access settings cannot be loaded.
        // Backend permissions still protect restricted child data.
        if (active) {
          setFeatureAccess(allParentFeaturesAllowed());
        }
      }
    };

    void loadFeatureAccess();

    return () => {
      active = false;
    };
  }, []);

  const visibleNavSections = useMemo(
    () =>
      navSections
        .map((section) => ({
          ...section,
          items: section.items.filter(
            (item) =>
              !item.featureKey ||
              featureAccess === null ||
              featureAccess[item.featureKey] !== false
          ),
        }))
        .filter((section) => section.items.length > 0),
    [featureAccess]
  );

  const notificationsVisible=visibleNavSections.some(section=>section.items.some(item=>item.featureKey==="notifications"));
  useEffect(()=>{
    if(!notificationsVisible){setUnreadCount(0);return;}
    let active=true;
    let inFlight=false;
    const refresh=async()=>{
      if(document.hidden||inFlight)return;
      const token=localStorage.getItem("parent_access_token");
      if(!token)return;
      inFlight=true;
      try{
        const response=await fetch(`${getApiBaseUrl()}/api/notifications/unread-count/`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store"});
        if(response.ok){const result=await response.json();if(active)setUnreadCount(Math.max(0,Number(result.unread_count)||0));}
      }catch{/* Keep the last known count. */}finally{inFlight=false;}
    };
    void refresh();
    const timer=window.setInterval(refresh,10000);
    window.addEventListener("lms:notifications-updated",refresh);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener("lms:notifications-updated",refresh);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[notificationsVisible,pathname]);

  const isActive = (href: string) => {
    if (pathname === href) return true;
    if (href === "/parent/dashboard") return false;
    return !!pathname?.startsWith(`${href}/`);
  };

  return (
    <>
      <button
        type="button"
        className="dashboard-menu-toggle parent-menu-toggle"
        aria-label="Open navigation"
        onClick={() => setOpen(true)}
      >
        Menu
      </button>

      <div
        className={`dashboard-menu-backdrop ${open ? "show" : ""}`}
        onClick={() => setOpen(false)}
      />

      <aside
        className={`student-sidebar parent-sidebar student-grouped-sidebar ${
          open ? "sidebar-open" : ""
        }`}
      >
        <div className="sidebar-brand student-portal-brand">
          <OrganizationBrand
            tokenKey="parent_access_token"
            userStorageKey="parent_user"
            portalLabel="Parent Portal"
          />
        </div>

        <nav className="sidebar-nav student-grouped-nav" aria-label="Parent navigation">
          <Link href="/parent/dashboard" className={`sg-dashboard ${isActive("/parent/dashboard")?"is-active":""}`} aria-current={isActive("/parent/dashboard")?"page":undefined} onClick={()=>setOpen(false)}><span className="sg-label"><StudentIcon name="dashboard" size={18}/>Dashboard</span></Link>
          <div className="sg-divider"/>
          {visibleNavSections.filter(section=>section.label!=="Main").map(section=>{
            const expanded=openGroup===section.label;
            const sectionActive=section.items.some(item=>isActive(item.href));
            const count=section.items.some(item=>item.featureKey==="notifications")?unreadCount:0;
            const id="parent-menu-"+section.label.toLowerCase().replace(/[^a-z0-9]+/g,"-");
            return <div key={section.label} className="sg-group">
              <button type="button" className={`sg-toggle ${sectionActive?"is-active":""}`} aria-expanded={expanded} aria-controls={id} onClick={()=>setOpenGroup(current=>current===section.label?null:section.label)}><span className="sg-label"><StudentIcon name={section.icon} size={18}/><span>{section.label}</span></span><span className="sg-meta">{count>0&&<span className="sg-badge">{count}</span>}<span className={`sg-chevron ${expanded?"is-open":""}`} aria-hidden="true"/></span></button>
              <div id={id} className="sg-submenu" hidden={!expanded}>
                {section.items.map(item=><Link key={item.href} href={item.href} className={isActive(item.href)?"is-active":""} aria-current={isActive(item.href)?"page":undefined} onClick={()=>setOpen(false)}><span className="sg-label"><ParentIcon name={item.icon} size={16}/><span>{item.label}</span></span>{item.featureKey==="notifications"&&unreadCount>0&&<span className="sg-badge">{unreadCount}</span>}</Link>)}
              </div>
            </div>;
          })}
        </nav>

        <div className="sidebar-product-credit">
          <ProductCredit />
        </div>
      </aside>
    </>
  );
}
