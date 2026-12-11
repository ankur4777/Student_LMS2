"use client";

import { useCallback, useEffect, useState } from "react";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";
import Link from "next/link";
import { usePathname } from "next/navigation";

import ProductCredit from "@/components/common/ProductCredit";
import OrganizationBrand from "@/components/common/OrganizationBrand";
import TeacherIcon, { TeacherIconName } from "@/components/teacher/TeacherIcon";

type TeacherNavItem = {
  label: string;
  href: string;
  icon: TeacherIconName;
};

type TeacherNavSection = {
  label: string;
  items: TeacherNavItem[];
};

const navSections: TeacherNavSection[] = [
  {
    label: "Main",
    items: [
      { label: "Dashboard", href: "/teacher/dashboard", icon: "dashboard" },
    ],
  },
  {
    label: "Teaching",
    items: [
      { label: "My Classes", href: "/teacher/classes", icon: "classes" },
      { label: "Recordings", href: "/teacher/recordings", icon: "recordings" },
      { label: "Attendance", href: "/teacher/attendance", icon: "attendance" },
      { label: "Leave Requests", href: "/teacher/leave-requests", icon: "calendar" },
      { label: "Assignments", href: "/teacher/assignments", icon: "assignments" },
    ],
  },
  {
    label: "Academics",
    items: [
      { label: "Students", href: "/teacher/students", icon: "students" },
      { label: "Online Exams", href: "/teacher/online-exams", icon: "exams" },
      { label: "Results", href: "/teacher/results", icon: "results" },
    ],
  },
  {
    label: "Resources",
    items: [
      { label: "Documents", href: "/teacher/documents", icon: "documents" },
      {
        label: "Notifications",
        href: "/teacher/notifications",
        icon: "notifications",
      },
    ],
  },
  {
    label: "Account",
    items: [
      { label: "Profile", href: "/teacher/profile", icon: "profile" },
    ],
  },
];

const dashboardItem = navSections[0].items[0];
const groupIcons: Record<string, TeacherIconName> = {
  Teaching:"video", Academics:"classes", Resources:"documents", Account:"profile",
};

export default function TeacherSidebar() {
  const pathname = usePathname();
  const [open,setOpen] = useState(false);
  const [unreadCount,setUnreadCount] = useState(0);
  const isActive = (href:string) => pathname===href || (href!==dashboardItem.href && !!pathname?.startsWith(href+"/"));
  const groups = navSections.slice(1);
  const activeGroup = groups.find(section=>section.items.some(item=>isActive(item.href)))?.label ?? null;
  const [openGroup,setOpenGroup] = useState<string|null>(activeGroup);
  useEffect(()=>{setOpenGroup(activeGroup);},[activeGroup,pathname]);
  const loadUnread = useCallback(async()=>{
    const token=localStorage.getItem("teacher_access_token");
    if(!token) return;
    try{
      const response=await fetch(`${getApiBaseUrl()}/api/notifications/unread-count/`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store"});
      if(response.ok){const result=await response.json();setUnreadCount(Math.max(0,Number(result.unread_count)||0));}
    }catch{/* Keep the previous count if the network is unavailable. */}
  },[]);
  useEffect(()=>{
    void loadUnread();
    const refresh=()=>void loadUnread();
    window.addEventListener("lms:notifications-updated",refresh);
    window.addEventListener("focus",refresh);
    return()=>{window.removeEventListener("lms:notifications-updated",refresh);window.removeEventListener("focus",refresh);};
  },[loadUnread]);
  return <>
    <button type="button" className="dashboard-menu-toggle teacher-menu-toggle" aria-label="Open navigation" aria-expanded={open} onClick={()=>setOpen(true)}>Menu</button>
    <div className={`dashboard-menu-backdrop ${open?"show":""}`} onClick={()=>setOpen(false)}/>
    <aside className={`teacher-sidebar teacher-portal-sidebar teacher-grouped-sidebar ${open?"sidebar-open":""}`}>
      <div className="teacher-sidebar-brand teacher-grouped-brand">
        <OrganizationBrand tokenKey="teacher_access_token" userStorageKey="teacher_user" portalLabel="Teacher Portal"/>
      </div>
      <nav className="teacher-sidebar-nav teacher-grouped-nav" aria-label="Teacher navigation">
        <Link href={dashboardItem.href} className={`teacher-grouped-dashboard ${isActive(dashboardItem.href)?"active":""}`} aria-current={isActive(dashboardItem.href)?"page":undefined} onClick={()=>setOpen(false)}>
          <span className="teacher-grouped-label"><TeacherIcon name={dashboardItem.icon} size={18}/><span>{dashboardItem.label}</span></span>
        </Link>
        <div className="teacher-grouped-divider"/>
        {groups.map(section=>{
          const expanded=openGroup===section.label;
          const sectionActive=section.items.some(item=>isActive(item.href));
          const id="teacher-nav-"+section.label.toLowerCase();
          return <div key={section.label} className="teacher-grouped-section">
            <button type="button" className={`teacher-grouped-toggle ${sectionActive?"active":""}`} aria-expanded={expanded} aria-controls={id} onClick={()=>setOpenGroup(current=>current===section.label?null:section.label)}>
              <span className="teacher-grouped-label"><TeacherIcon name={groupIcons[section.label]} size={18}/><span>{section.label==="Teaching"?"Teaching & Learning":section.label==="Resources"?"Resources & Communication":section.label}</span></span>
              <span className="teacher-grouped-meta">{section.label==="Resources"&&unreadCount>0&&<span className="teacher-grouped-badge">{unreadCount}</span>}<span className={`teacher-grouped-chevron ${expanded?"open":""}`} aria-hidden="true"/></span>
            </button>
            <div id={id} className="teacher-grouped-submenu" hidden={!expanded}>
              {section.items.map(item=><Link key={item.href} href={item.href} className={isActive(item.href)?"active":""} aria-current={isActive(item.href)?"page":undefined} onClick={()=>setOpen(false)}>
                <span className="teacher-grouped-label"><TeacherIcon name={item.icon} size={16}/><span>{item.label}</span></span>
                {item.href==="/teacher/notifications"&&unreadCount>0&&<span className="teacher-grouped-badge">{unreadCount}</span>}
              </Link>)}
            </div>
          </div>;
        })}
      </nav>
      <div className="sidebar-product-credit"><ProductCredit/></div>
    </aside>
  </>;
}
