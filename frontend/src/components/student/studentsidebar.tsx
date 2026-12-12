"use client";

import { useEffect, useMemo, useState } from "react";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";
import "./student-grouped-sidebar.css";
import Link from "next/link";
import { usePathname } from "next/navigation";

import ProductCredit from "@/components/common/ProductCredit";
import OrganizationBrand from "@/components/common/OrganizationBrand";
import StudentIcon, { StudentIconName } from "@/components/student/StudentIcon";

type StudentFeatureKey =
  | "classes"
  | "recorded_classes"
  | "recorded_courses"
  | "attendance"
  | "leave_requests"
  | "assignments"
  | "results"
  | "exams"
  | "documents"
  | "fees"
  | "notifications";

type StudentNavItem = {
  label: string;
  href: string;
  icon: StudentIconName;
  featureKey?: StudentFeatureKey;
};

type StudentNavSection = {
  label: string;
  icon: StudentIconName;
  items: StudentNavItem[];
};

const navSections: StudentNavSection[] = [
  {
    label: "Main",
    icon: "dashboard",
    items: [
      { label: "Dashboard", href: "/student/dashboard", icon: "dashboard" },
    ],
  },
  {
    label: "Learning",
    icon: "video",
    items: [
      { label: "My Classes", href: "/student/classes", icon: "classes", featureKey: "classes" },
      { label: "Recorded Classes", href: "/student/recorded-classes", icon: "recordings", featureKey: "recorded_classes" },
      { label: "Buy Recorded Courses", href: "/student/recorded-courses", icon: "courses", featureKey: "recorded_courses" },
      { label: "My Certificates", href: "/student/certificates", icon: "documents" },
    ],
  },
  {
    label: "Academics",
    icon: "school",
    items: [
      { label: "Attendance", href: "/student/attendance", icon: "attendance", featureKey: "attendance" },
      { label: "Leave Status", href: "/student/leave-requests", icon: "calendar", featureKey: "leave_requests" },
      { label: "Assignments", href: "/student/assignments", icon: "assignments", featureKey: "assignments" },
      { label: "Online Exams", href: "/student/online-exams", icon: "exams", featureKey: "results" },
      { label: "Results", href: "/student/results", icon: "results", featureKey: "results" },
      { label: "Documents", href: "/student/documents", icon: "documents", featureKey: "documents" },
    ],
  },
  {
    label: "Finance",
    icon: "fees",
    items: [
      { label: "Fees", href: "/student/fees", icon: "fees", featureKey: "fees" },
    ],
  },
  {
    label: "Communication",
    icon: "notifications",
    items: [
      { label: "Notifications", href: "/student/notifications", icon: "notifications", featureKey: "notifications" },
    ],
  },
  {
    label: "Account",
    icon: "profile",
    items: [
      { label: "Profile", href: "/student/profile", icon: "profile" },
    ],
  },
];

export default function StudentSidebar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [unreadCount,setUnreadCount]=useState(0);
  const activeGroup=navSections.find(section=>section.label!=="Main"&&section.items.some(item=>pathname===item.href||pathname?.startsWith(item.href+"/")))?.label||null;
  const [openGroup,setOpenGroup]=useState<string|null>(activeGroup);
  useEffect(()=>{setOpenGroup(activeGroup);setOpen(false);},[activeGroup,pathname]);
  useEffect(()=>{
    let active=true;
    const refresh=async()=>{if(document.hidden)return;const token=localStorage.getItem("student_access_token");if(!token)return;try{const response=await fetch(`${getApiBaseUrl()}/api/notifications/unread-count/`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store"});if(response.ok){const result=await response.json();if(active)setUnreadCount(Number(result.unread_count)||0);}}catch{/* Retain last count. */}};
    void refresh();const timer=window.setInterval(refresh,10000);window.addEventListener("lms:notifications-updated",refresh);window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",refresh);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener("lms:notifications-updated",refresh);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[]);
  const [featureAccess, setFeatureAccess] = useState<
    Partial<Record<StudentFeatureKey, boolean>> | null
  >(null);

  useEffect(() => {
    let active = true;

    const loadFeatureAccess = async () => {
      const token = localStorage.getItem("student_access_token");

      if (!token) {
        return;
      }

      try {
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/academics/student/feature-access/`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
          }
        );

        if (!response.ok) {
          return;
        }

        const result = await response.json();

        if (active) {
          setFeatureAccess(result.features || {});
        }
      } catch {
        // Keep the existing navigation visible if access settings cannot load.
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

  const isActive = (href: string) => {
    if (pathname === href) return true;
    if (href === "/student/dashboard") return false;
    return !!pathname?.startsWith(`${href}/`);
  };

  return (
    <>
      <button
        type="button"
        className="dashboard-menu-toggle student-menu-toggle"
        aria-label="Open navigation"
        onClick={() => setOpen(true)}
      >
        Menu
      </button>

      <div
        className={`dashboard-menu-backdrop ${open ? "show" : ""}`}
        onClick={() => setOpen(false)}
      />

      <aside className={`student-sidebar student-portal-sidebar student-grouped-sidebar ${open ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand student-portal-brand">
          <OrganizationBrand
            tokenKey="student_access_token"
            userStorageKey="student_user"
            portalLabel="Student Portal"
          />
        </div>

        <nav className="sidebar-nav student-grouped-nav" aria-label="Student navigation">
          <Link href="/student/dashboard" className={`sg-dashboard ${isActive("/student/dashboard")?"is-active":""}`} aria-current={isActive("/student/dashboard")?"page":undefined} onClick={()=>setOpen(false)}><span className="sg-label"><StudentIcon name="dashboard" size={18}/>Dashboard</span></Link>
          <div className="sg-divider"/>
          {visibleNavSections.filter(section=>section.label!=="Main").map(section=>{
            const expanded=openGroup===section.label;
            const sectionActive=section.items.some(item=>isActive(item.href));
            const count=section.items.some(item=>item.featureKey==="notifications")?unreadCount:0;
            const id="student-menu-"+section.label.toLowerCase();
            return <div key={section.label} className="sg-group">
              <button type="button" className={`sg-toggle ${sectionActive?"is-active":""}`} aria-expanded={expanded} aria-controls={id} onClick={()=>setOpenGroup(current=>current===section.label?null:section.label)}><span className="sg-label"><StudentIcon name={section.icon} size={18}/><span>{section.label}</span></span><span className="sg-meta">{count>0&&<span className="sg-badge">{count}</span>}<span className={`sg-chevron ${expanded?"is-open":""}`} aria-hidden="true"/></span></button>
              <div id={id} className="sg-submenu" hidden={!expanded}>
                {section.items.map(item=><Link key={item.href} href={item.href} className={isActive(item.href)?"is-active":""} aria-current={isActive(item.href)?"page":undefined} onClick={()=>setOpen(false)}><span className="sg-label"><StudentIcon name={item.icon} size={16}/><span>{item.label}</span></span>{item.featureKey==="notifications"&&unreadCount>0&&<span className="sg-badge">{unreadCount}</span>}</Link>)}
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
