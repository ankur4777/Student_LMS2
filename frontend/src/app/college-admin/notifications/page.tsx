"use client";
import { feedbackFetch } from "@/utils/formFeedback";

import { formatAdminDateTime as formatDate } from "@/utils/adminFormat";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon, {type AdminIconName} from "@/components/college-admin/AdminIcon";
import ManagementSummary from "@/components/college-admin/ManagementSummary";
import {getApiBaseUrl} from "@/lib/apiBaseUrl";
import {formatUiLabel} from "@/utils/uiLabel";

import "../../teacher/dashboard/dashboard.css";
import "../detail-pages.css";
import "../manage-pages.css";
import "./notifications.css";

const API_BASE = getApiBaseUrl();

interface CollegeAdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface Notification {
  id: number;
  title: string;
  message: string;
  notification_type: string;
  is_read: boolean;
  created_at: string;
  related_url: string | null;
}

function getSavedAdmin() {
  if (typeof window === "undefined") {
    return {};
  }

  const savedAdmin = localStorage.getItem("college_admin_user");

  if (!savedAdmin) {
    return {};
  }

  try {
    return JSON.parse(savedAdmin);
  } catch {
    return {};
  }
}

function notificationIcon(type: string): AdminIconName {
  switch (type) {
    case "assignment": return "assignments";
    case "attendance": return "attendance";
    case "result": return "results";
    case "live_class": return "live";
    case "system": return "status";
    default: return "notices";
  }
}
function notificationTone(type: string) {
  switch (type) {
    case "assignment": return "purple";
    case "attendance": return "green";
    case "result": return "blue";
    case "live_class": return "amber";
    case "system": return "slate";
    default: return "red";
  }
}

function isValidCollegeAdminRoute(url: string | null) {
  return Boolean(
    url &&
      url.startsWith("/college-admin/") &&
      !url.startsWith("//")
  );
}

export default function CollegeAdminNotificationsPage() {
  const router = useRouter();
  const [admin] = useState<CollegeAdminUser>(getSavedAdmin);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const [search, setSearch] = useState("");

  const clearSession = useCallback(() => {
    localStorage.removeItem("college_admin_access_token");
    localStorage.removeItem("college_admin_refresh_token");
    localStorage.removeItem("college_admin_user");
  }, []);

  const getToken = useCallback(() => {
    const token = localStorage.getItem("college_admin_access_token");

    if (!token) {
      router.replace("/college-admin/login");
      return "";
    }

    return token;
  }, [router]);

  const fetchJson = useCallback(async (
    url: string,
    options: RequestInit = {}
  ) => {
    const token = getToken();

    if (!token) {
      throw new Error("Unauthorized");
    }

    const response = await feedbackFetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
    });

    if (response.status === 401) {
      clearSession();
      router.replace("/college-admin/login");
      throw new Error("Unauthorized");
    }

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result?.detail || "Unable to load notifications."
      );
    }

    return result;
  }, [clearSession, getToken, router]);

  useEffect(() => {
    let isMounted = true;

    const loadNotifications = async () => {
      try {
        const [notificationResult, countResult] =
          await Promise.all([
            fetchJson(`${API_BASE}/api/notifications/`),
            fetchJson(
              `${API_BASE}/api/notifications/unread-count/`
            ),
          ]);

        if (isMounted) {
          setNotifications(notificationResult.notifications || []);
          setUnreadCount(countResult.unread_count || 0);
        }
      } catch (err) {
        if (
          isMounted &&
          err instanceof Error &&
          err.message !== "Unauthorized"
        ) {
          setError(err.message);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void loadNotifications();
    const refresh = () => { if (!document.hidden) void loadNotifications(); };
    const interval = window.setInterval(refresh, 10000);
    window.addEventListener("lms:notifications-updated", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      isMounted = false;
      window.clearInterval(interval);
      window.removeEventListener("lms:notifications-updated", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [fetchJson]);

  const markAsRead = async (notificationId: number) => {
    try {
      setSaving(true);
      setError("");

      await fetchJson(
        `${API_BASE}/api/notifications/${notificationId}/read/`,
        {
          method: "PATCH",
        }
      );

      setNotifications((items) =>
        items.map((item) =>
          item.id === notificationId
            ? { ...item, is_read: true }
            : item
        )
      );
      setUnreadCount((count) => Math.max(count - 1, 0));
      window.dispatchEvent(new Event("lms:notifications-updated"));
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const markAllAsRead = async () => {
    try {
      setSaving(true);
      setError("");

      await fetchJson(
        `${API_BASE}/api/notifications/read-all/`,
        {
          method: "PATCH",
        }
      );

      setNotifications((items) =>
        items.map((item) => ({
          ...item,
          is_read: true,
        }))
      );
      setUnreadCount(0);
      window.dispatchEvent(new Event("lms:notifications-updated"));
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const readCount = notifications.filter(item => item.is_read).length;
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return notifications.filter(item =>
      (filter === "all" || (filter === "read" ? item.is_read : !item.is_read)) &&
      (!term || [item.title,item.message,formatUiLabel(item.notification_type)].some(value => value.toLowerCase().includes(term)))
    );
  }, [notifications, filter, search]);

  return (
    <div className="teacher-dashboard college-detail-redesign college-manage-redesign manage-notifications">
      <CollegeAdminSidebar />

      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={admin.organization || ""}
        />

        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap mb-4">
              <div>
                <h2 className="fw-bold mb-1">
                  Notifications
                </h2>

                <p className="text-muted mb-0">
                  Manage updates and stay informed about your institution.
                </p>
              </div>

              <button
                type="button"
                className="btn btn-primary notification-mark-all"
                disabled={loading || saving || unreadCount === 0}
                onClick={markAllAsRead}
              >
                <AdminIcon name="status" size={17}/> Mark All as Read
              </button>
            </div>

            {error && (
              <div className="alert alert-danger" role="alert">
                {error}
              </div>
            )}

            <ManagementSummary items={[
              {label:"Total Notifications",value:loading?"—":notifications.length,icon:"notices",tone:"blue"},
              {label:"Unread Notifications",value:loading?"—":unreadCount,icon:"pending",tone:unreadCount>0?"red":"slate"},
              {label:"Read Notifications",value:loading?"—":readCount,icon:"status",tone:"green"},
            ]}/>

            <section className="notification-inbox" aria-labelledby="notification-inbox-title">
              <header className="notification-inbox-header">
                <div className="notification-inbox-title"><span className="college-detail-heading-icon"><AdminIcon name="notices" size={19}/></span><div><h3 id="notification-inbox-title">Notification Inbox</h3><p>Review your latest updates.</p></div></div>
                <div className="notification-search"><AdminIcon name="search" size={17}/><input id="notification-search" type="search" className="form-control" aria-label="Search notifications" placeholder="Search notifications..." value={search} onChange={event=>setSearch(event.target.value)}/></div>
              </header>
              <div className="notification-filters" aria-label="Filter notifications">
                {([{id:"all",label:"All",count:notifications.length},{id:"unread",label:"Unread",count:unreadCount},{id:"read",label:"Read",count:readCount}] as const).map(item=>
                  <button key={item.id} type="button" aria-pressed={filter===item.id} className={filter===item.id?"selected":""} onClick={()=>setFilter(item.id)}>{item.label}<span>{loading?"—":item.count}</span></button>
                )}
              </div>
              {loading ? <div className="notification-empty" role="status">Loading notifications...</div> : visible.length === 0 ? (
                <div className="notification-empty"><span className="notification-empty-icon"><AdminIcon name={filter==="unread"&&!search?"status":"notices"} size={26}/></span>
                  <h5>{error?"Unable to display notifications":search?"No matching notifications":filter==="unread"?"You're all caught up":filter==="read"?"No read notifications":"No Notifications"}</h5>
                  <p>{error?"Check the error above and refresh the page.":search?"Try searching with different keywords.":filter==="unread"?"You have no unread notifications.":filter==="read"?"Read notifications will appear here.":"New notifications will appear here."}</p>
                  {(search || filter!=="all") && <button type="button" className="btn btn-outline-secondary btn-sm" onClick={()=>{setSearch("");setFilter("all");}}>Clear Filters</button>}
                </div>
              ) : (
                <div className="notification-list">
                  {visible.map(notification=><article key={notification.id} className={`notification-item ${notification.is_read?"is-read":"is-unread"}`}>
                    <span className={`notification-type-icon tone-${notificationTone(notification.notification_type)}`}><AdminIcon name={notificationIcon(notification.notification_type)} size={21}/></span>
                    <div className="notification-copy">
                      <div className="notification-item-meta"><span className="notification-category">{formatUiLabel(notification.notification_type) || "General"}</span><span className={`notification-state ${notification.is_read?"read":"unread"}`}>{notification.is_read?<AdminIcon name="status" size={12}/>:<span className="notification-unread-dot"/>}{notification.is_read?"Read":"Unread"}</span></div>
                      <h4>{notification.title}</h4>
                      <p>{notification.message}</p>
                      <time dateTime={notification.created_at}><AdminIcon name="calendar" size={13}/>{formatDate(notification.created_at)}</time>
                    </div>
                    <div className="notification-item-actions">
                      {isValidCollegeAdminRoute(notification.related_url) && <Link className="btn btn-outline-primary btn-sm" href={notification.related_url || "#"}><AdminIcon name="view" size={15}/> Open</Link>}
                      {!notification.is_read && <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={()=>void markAsRead(notification.id)}><AdminIcon name="status" size={15}/> Mark as Read</button>}
                    </div>
                  </article>)}
                </div>
              )}
              {!loading && !error && <footer className="notification-inbox-footer">Showing {visible.length} of {notifications.length} notifications</footer>}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
