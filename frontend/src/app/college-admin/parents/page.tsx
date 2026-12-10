"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";

import "../../teacher/dashboard/dashboard.css";
import "../students/students.css";

const API_BASE = getApiBaseUrl();

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface ParentProfile {
  phone: string;
  occupation: string;
}

interface Parent {
  review_fields?: string[];
  id: number;
  name: string;
  username: string;
  email: string;
  is_active: boolean;
  linked_students_count: number;
  profile: ParentProfile | null;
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

function initials(name: string, username: string) {
  const value = (name || username || "P").trim();
  const parts = value.split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : value.slice(0,2)).toUpperCase();
}

export default function CollegeAdminParentsPage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [parents, setParents] = useState<Parent[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [applied, setApplied] = useState({search:"",status:""});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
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
      throw new Error(result?.detail || "Unable to load parents.");
    }
    return result;
  }, [clearSession, getToken, router]);

  const loadParents = useCallback(async () => {
    const query = applied.search;
    const url = new URL(
      `${API_BASE}/api/accounts/college-admin/parents/`,
      window.location.origin
    );
    if (query.trim()) {
      url.searchParams.set("search", query.trim());
    }
    if (applied.status) url.searchParams.set("status", applied.status);
    return fetchJson(url.toString());
  }, [fetchJson, applied]);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        setLoading(true);
        setError("");
        const result = await loadParents();
        if (isMounted) setParents(result.parents || []);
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
  }, [loadParents]);

  const handleSearch = () => setApplied({search,status});
  const resetFilters = () => {
    setSearch(""); setStatus(""); setApplied({search:"",status:""});
  };

  const toggleStatus = async (parent: Parent) => {
    try {
      setSaving(true);
      setError("");
      await fetchJson(
        `${API_BASE}/api/accounts/college-admin/parents/${parent.id}/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            is_active: !parent.is_active,
          }),
        }
      );
      setApplied(current => ({...current}));
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const stats = {
    total: parents.length,
    active: parents.filter(parent => parent.is_active).length,
    inactive: parents.filter(parent => !parent.is_active).length,
  };

  return (
    <div ref={feedbackScopeRef} className="teacher-dashboard college-admin-students-ui student-directory-redesign account-directory-six parent-directory-redesign">
      <CollegeAdminSidebar/>
      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar name={admin.name || admin.username || "College Admin"} organization={admin.organization || ""}/>
        <div className="teacher-dashboard-content student-management-page">
          <div className="container-fluid">
            <div className="student-page-header">
              <div><div className="student-page-kicker">PARENT MANAGEMENT</div><h1>Parents</h1><p>Manage parent and guardian accounts, linked students and account status.</p></div>
              <Link className="student-primary-action" href="/college-admin/parents/create"><AdminIcon name="add" size={18}/><span>Add Parent</span></Link>
            </div>
            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            <div className="student-summary-grid">
              <div className="student-summary-card"><span className="student-summary-icon"><AdminIcon name="parents" size={20}/></span><div><small>Parents shown</small><strong>{stats.total}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon active"><AdminIcon name="status" size={20}/></span><div><small>Active accounts</small><strong>{stats.active}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon muted"><AdminIcon name="pending" size={20}/></span><div><small>Inactive accounts</small><strong>{stats.inactive}</strong></div></div>
            </div>
            <section className="student-toolbar-card">
              <form className="student-search-form" onSubmit={event=>{event.preventDefault();handleSearch();}}>
                <div className="student-search-field"><AdminIcon name="search" size={18}/><input aria-label="Search parents" placeholder="Search by name, username, email, or phone" value={search} onChange={event=>setSearch(event.target.value)}/></div>
                <select className="student-status-filter" aria-label="Filter by account status" value={status} onChange={event=>setStatus(event.target.value)}><option value="">All Status</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
                <button type="submit" className="student-search-button"><AdminIcon name="search" size={17}/>Search</button>
                {(search || status || applied.search || applied.status) && <button type="button" className="student-clear-button" onClick={resetFilters}>Clear</button>}
              </form>
            </section>
            <section className="student-list-card">
              <div className="student-list-card-header"><div className="student-directory-title"><AdminIcon name="parents" size={22}/><h2>Parent Directory</h2><span className="student-directory-count" role="status">{parents.length} {parents.length===1?"Parent":"Parents"}</span></div></div>
              {loading ? <div className="student-state-panel">Loading parents...</div> : !parents.length ? (
                <div className="student-empty-state"><span><AdminIcon name="parents" size={28}/></span><h3>No Parents Found</h3><p>{applied.search || applied.status ? "No matching parents. Reset filters to see all parents." : "Parents created for this college will appear here."}</p><Link href="/college-admin/parents/create">Add Parent</Link></div>
              ) : (
                <div className="student-directory-wrap">
                  <table className="table student-directory-table align-middle mb-0" role="table" aria-label="Parent directory">
                    <thead role="rowgroup"><tr role="row">{["Parent","Username","Contact","Linked Students","Status","Actions"].map(label=><th key={label} scope="col" role="columnheader">{label}</th>)}</tr></thead>
                    <tbody role="rowgroup">
                      {parents.map(parent=>(
                        <tr key={parent.id} role="row">
                          <td role="cell" className="student-directory-person"><div className="student-person-cell"><span className="student-avatar">{initials(parent.name,parent.username)}</span><div><strong><Link className="lms-entity-link" href={`/college-admin/parents/${parent.id}`} title="Open parent details">{parent.name || parent.username}</Link></strong><small>{parent.profile?.occupation || "—"}</small></div></div></td>
                          <td role="cell" className="student-directory-username"><span className="student-directory-mobile-label" aria-hidden="true">Username</span><Link className="student-username lms-entity-link" href={`/college-admin/parents/${parent.id}`} title="Open parent details">@{parent.username.trim()}</Link></td>
                          <td role="cell" className="student-directory-contact">
                            <div className="student-contact-cell">
                              <span className="student-contact-line"><AdminIcon name="mail" size={14}/><span aria-label="Email">{parent.email || "—"}</span></span>
                              <span className="student-contact-line"><AdminIcon name="phone" size={14}/><span aria-label="Phone">{parent.profile?.phone || "—"}</span></span>
                              {!!parent.review_fields?.length && <Link href={`/college-admin/parents/${parent.id}/edit`} className="account-directory-review">Needs review: {parent.review_fields.join(", ")}</Link>}
                            </div>
                          </td>
                          <td role="cell" className="account-directory-extra"><span className="student-directory-mobile-label" aria-hidden="true">Linked Students</span><Link className="lms-entity-link-pill account-directory-linked" href={`/college-admin/parents/${parent.id}`} title="View linked students">{parent.linked_students_count} linked</Link></td>
                          <td role="cell" className="student-directory-status"><span className={`student-status-pill ${parent.is_active?"active":"inactive"}`}><i/>{parent.is_active?"Active":"Inactive"}</span></td>
                          <td role="cell" className="student-directory-actions"><div className="student-row-actions">
                            <Link className="student-icon-action" href={`/college-admin/parents/${parent.id}`} title="View parent"><AdminIcon name="view" size={17}/><span>View</span></Link>
                            <Link className="student-icon-action" href={`/college-admin/parents/${parent.id}/edit`} title="Edit parent"><AdminIcon name="edit" size={17}/><span>Edit</span></Link>
                            <button type="button" className="student-status-action" disabled={saving} onClick={()=>void toggleStatus(parent)}>{parent.is_active?"Deactivate":"Activate"}</button>
                          </div></td>
                        </tr>
                      ))}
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
