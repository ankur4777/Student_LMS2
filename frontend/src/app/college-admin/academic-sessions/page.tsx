"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";

import { formatAdminDate } from "@/utils/adminFormat";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";

import "../../teacher/dashboard/dashboard.css";
import "../students/students.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface AcademicSession {
  id: number;
  name: string;
  start_date: string;
  end_date: string;
  is_active: boolean;
  is_expired?: boolean;
  activation_required?: boolean;
}

function getSavedAdmin() {
  if (typeof window === "undefined") {
    return {};
  }

  const saved = localStorage.getItem("college_admin_user");

  if (!saved) {
    return {};
  }

  try {
    return JSON.parse(saved);
  } catch {
    return {};
  }
}

export default function CollegeAdminAcademicSessionsPage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const visibleSessions = sessions.filter(session => (!filter || (filter === "expired" ? session.is_expired : filter === "active" ? session.is_active && !session.is_expired : !session.is_active && !session.is_expired)) && `${session.name} ${session.start_date} ${session.end_date} ${formatAdminDate(session.start_date)} ${formatAdminDate(session.end_date)}`.toLowerCase().includes(query.trim().toLowerCase()));
  const [error, setError] = useState("");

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
    }, feedbackScopeRef.current);

    if (response.status === 401) {
      clearSession();
      router.replace("/college-admin/login");
      throw new Error("Unauthorized");
    }

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result?.detail || "Unable to load academic sessions."
      );
    }

    return result;
  }, [clearSession, getToken, router]);

  const loadSessions = useCallback(async () => {
    const result = await fetchJson(
      `${API_BASE}/api/academics/college-admin/academic-sessions/`
    );
    setSessions(result.academic_sessions || []);
  }, [fetchJson]);

  useEffect(() => {
    let isMounted = true;

    const load = async () => {
      try {
        await loadSessions();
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

    void load();

    return () => {
      isMounted = false;
    };
  }, [loadSessions]);

  const toggleStatus = async (session: AcademicSession) => {
    setSaving(true);
    setError("");

    try {
      await fetchJson(
        `${API_BASE}/api/academics/college-admin/academic-sessions/${session.id}/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            is_active: !session.is_active,
          }),
        }
      );
      await loadSessions();
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const activeCount = sessions.filter(session => session.is_active && !session.is_expired).length;
  const expiredCount = sessions.filter(session => session.is_expired).length;
  const inactiveCount = sessions.length - activeCount - expiredCount;

  return (
    <div ref={feedbackScopeRef} className="teacher-dashboard college-admin-students-ui student-directory-redesign academic-session-redesign">
      <CollegeAdminSidebar/>
      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar name={admin.name || admin.username || "College Admin"} organization={admin.organization || ""}/>
        <div className="teacher-dashboard-content student-management-page">
          <div className="container-fluid">
            <div className="student-page-header">
              <div><div className="student-page-kicker">ACADEMIC SETUP</div><h1>Academic Sessions</h1><p>Manage academic sessions for your institution.</p></div>
              <Link className="student-primary-action" href="/college-admin/academic-sessions/create"><AdminIcon name="add" size={18}/> Add Academic Session</Link>
            </div>
            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            <div className="student-summary-grid academic-session-stats">
              <div className="student-summary-card"><span className="student-summary-icon"><AdminIcon name="calendar" size={20}/></span><div><small>Total sessions</small><strong>{loading?"—":sessions.length}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon active"><AdminIcon name="status" size={20}/></span><div><small>Active sessions</small><strong>{loading?"—":activeCount}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon muted"><AdminIcon name="pending" size={20}/></span><div><small>Inactive sessions</small><strong>{loading?"—":inactiveCount}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon academic-session-expired-icon"><AdminIcon name="calendar" size={20}/></span><div><small>Expired sessions</small><strong>{loading?"—":expiredCount}</strong></div></div>
            </div>
            <section className="student-toolbar-card">
              <div className="student-search-form academic-session-search">
                <div className="student-search-field"><AdminIcon name="search" size={18}/><input aria-label="Search academic sessions" placeholder="Search by session name or date" value={query} onChange={e=>setQuery(e.target.value)}/></div>
                <select className="student-status-filter" aria-label="Filter by status" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All Status</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="expired">Expired</option></select>
                <button type="button" className="student-clear-button" onClick={()=>{setQuery("");setFilter("");}}>Reset Filters</button>
              </div>
            </section>
            <section className="student-list-card">
              <div className="student-list-card-header"><div className="student-directory-title"><AdminIcon name="calendar" size={22}/><h2>Academic Session Directory</h2><span className="student-directory-count" role="status">{loading?"Loading…":`${visibleSessions.length} ${visibleSessions.length===1?"Session":"Sessions"}`}</span></div></div>
              {loading ? <div className="student-state-panel">Loading academic sessions...</div> : visibleSessions.length===0 ? (
                <div className="student-empty-state"><span><AdminIcon name="calendar" size={28}/></span><h3>No Academic Sessions</h3><p>{sessions.length?"No sessions match your filters.":"Academic sessions will appear here."}</p>{sessions.length?<button className="student-clear-button" type="button" onClick={()=>{setQuery("");setFilter("");}}>Reset Filters</button>:<Link href="/college-admin/academic-sessions/create">Add Academic Session</Link>}</div>
              ) : (
                <div className="student-directory-wrap">
                  <table className="table student-directory-table align-middle mb-0" role="table" aria-label="Academic session directory">
                    <thead role="rowgroup"><tr role="row">{["Academic Session","Start Date","End Date","Status","Actions"].map(label=><th key={label} scope="col" role="columnheader">{label}</th>)}</tr></thead>
                    <tbody role="rowgroup">
                      {visibleSessions.map(session=>{
                        const status=session.is_expired?"expired":session.is_active?"active":"inactive";
                        return <tr key={session.id} role="row">
                          <td role="cell" className="student-directory-person"><div className="student-person-cell"><span className="student-avatar academic-session-avatar"><AdminIcon name="calendar" size={17}/></span><div><strong>{session.name}</strong></div></div></td>
                          <td role="cell" className="academic-session-start"><span className="student-directory-mobile-label" aria-hidden="true">Start Date</span><span className="academic-session-date">{formatAdminDate(session.start_date)}</span></td>
                          <td role="cell" className="academic-session-end"><span className="student-directory-mobile-label" aria-hidden="true">End Date</span><span className="academic-session-date">{formatAdminDate(session.end_date)}</span></td>
                          <td role="cell" className="student-directory-status"><span className={`student-status-pill ${status}`}><i/>{status==="expired"?"Expired":status==="active"?"Active":"Inactive"}</span>{session.activation_required && <small className="academic-session-activation">In date range — activate when ready</small>}</td>
                          <td role="cell" className="student-directory-actions"><div className="student-row-actions">
                            <Link className="student-icon-action" href={`/college-admin/academic-sessions/${session.id}/edit`} title="Edit academic session"><AdminIcon name="edit" size={17}/><span>Edit</span></Link>
                            {!session.is_expired && <button type="button" className="student-status-action" disabled={saving} onClick={()=>void toggleStatus(session)}>{session.is_active?"Deactivate":"Activate"}</button>}
                          </div></td>
                        </tr>;
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
