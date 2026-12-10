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

interface ClassRoom {
  id: number;
  name: string;
  academic_session_id: number;
  academic_session: string;
  roll_number_prefix: string;
  roll_number_digits: number;
  roll_number_start: number;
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

export default function CollegeAdminClassesPage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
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
      throw new Error(result?.detail || "Unable to load classes.");
    }

    return result;
  }, [clearSession, getToken, router]);

  const loadClasses = useCallback(async (query = "") => {
    const url = new URL(
      `${API_BASE}/api/academics/college-admin/classes/`,
      window.location.origin
    );

    if (query.trim()) {
      url.searchParams.set("search", query.trim());
    }

    const result = await fetchJson(url.toString());
    setClasses(result.classes || []);
  }, [fetchJson]);

  useEffect(() => {
    let isMounted = true;

    const load = async () => {
      try {
        await loadClasses("");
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
  }, [loadClasses]);

  const removeClass = async (item: ClassRoom) => {
    if (!window.confirm(`Delete unused class "${item.name}"? This is blocked if it has sections, subjects, or fee records.`)) return;
    setError("");
    try {
      await fetchJson(`${API_BASE}/api/academics/college-admin/classes/${item.id}/`, { method: "DELETE" });
      await loadClasses(search);
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") setError(err.message);
    }
  };

  const handleSearch = async () => {
    setLoading(true);
    setError("");

    try {
      await loadClasses(search);
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div ref={feedbackScopeRef} className="teacher-dashboard college-admin-students-ui student-directory-redesign academic-directory-redesign academic-directory-classes">
      <CollegeAdminSidebar />
      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={admin.organization || ""}
        />
        <div className="teacher-dashboard-content student-management-page">
          <div className="container-fluid">
            <div className="student-page-header">
              <div>
                <div className="student-page-kicker">ACADEMIC SETUP</div><h1>Classes</h1>
                <p className="academic-directory-description">
                  Manage classes for your institution.
                </p>
              </div>
              <Link
                className="student-primary-action"
                href="/college-admin/classes/create"
              >
                <AdminIcon name="add" size={18}/> Add Class
              </Link>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            <div className="student-summary-grid">
              <div className="student-summary-card"><span className="student-summary-icon"><AdminIcon name="classes" size={20}/></span><div><small>Classes shown</small><strong>{loading?"—":classes.length}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon active"><AdminIcon name="calendar" size={20}/></span><div><small>Academic sessions</small><strong>{loading?"—":new Set(classes.map(item=>item.academic_session_id)).size}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon muted"><AdminIcon name="documents" size={20}/></span><div><small>With roll prefix</small><strong>{loading?"—":classes.filter(item=>Boolean(item.roll_number_prefix)).length}</strong></div></div>
            </div>
            <section className="student-toolbar-card"><form className="student-search-form academic-directory-search" onSubmit={event=>{event.preventDefault();void handleSearch();}}>
              <div className="student-search-field"><AdminIcon name="search" size={18}/><input aria-label="Search class or academic session" placeholder="Search class or academic session" value={search} onChange={event=>setSearch(event.target.value)}/></div>
              <button type="submit" className="student-search-button"><AdminIcon name="search" size={17}/> Search</button>
              
            </form></section>
            <section className="student-list-card">
              <div className="student-list-card-header"><div className="student-directory-title"><AdminIcon name="classes" size={22}/><h2>Class Directory</h2><span className="student-directory-count" role="status">{loading?"Loading…":`${classes.length} records`}</span></div></div>
            {loading ? (
              <div className="academic-directory-state">
                <div className="student-state-panel">
                  Loading classes...
                </div>
              </div>
            ) : classes.length === 0 ? (
              <div className="academic-directory-state">
                <div className="student-state-panel text-center">
                  <h5 className="fw-bold">No Classes</h5>
                  <p className="text-muted mb-0">
                    Classes will appear here.
                  </p>
                </div>
              </div>
            ) : (
              <div className="academic-directory-table-region">
                <div className="student-directory-wrap">
                  <table className="table student-directory-table academic-directory-table align-middle mb-0" role="table" aria-label="Class Directory">
                    <thead role="rowgroup">
                      <tr role="row">
                        <th scope="col" role="columnheader">Class</th>
                        <th scope="col" role="columnheader">Academic Session</th>
                        <th scope="col" role="columnheader">Roll Prefix</th>
                        <th scope="col" role="columnheader">Actions</th>
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {classes.map((item) => (
                        <tr key={item.id} role="row">
                          <td role="cell" className="fw-semibold academic-directory-first"><div className="academic-directory-identity"><span className="student-avatar academic-directory-avatar"><AdminIcon name="classes" size={17}/></span><div className="academic-directory-identity-copy">
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/classes/${item.id}/edit`}
                              title="Open class and assigned students"
                            >
                              {item.name}
                            </Link>
                          </div></div></td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Academic Session</span>
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/academic-sessions/${item.academic_session_id}/edit`}
                              title="Open academic session"
                            >
                              {item.academic_session}
                            </Link>
                          </td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Roll Prefix</span>
                            <Link
                              className="lms-entity-link-pill"
                              href={`/college-admin/classes/${item.id}/edit`}
                              title="Open roll number settings"
                            >
                              {item.roll_number_prefix || "No Prefix"}
                            </Link>
                          </td>
                          <td role="cell" className="academic-directory-actions"><div className="academic-directory-action-row">
                            <Link className="student-icon-action" href={`/college-admin/classes/${item.id}/edit#class-students`}><AdminIcon name="students" size={15}/><span>View Students</span></Link>
                            <Link
                              className="student-icon-action"
                              href={`/college-admin/classes/${item.id}/edit`}
                            ><AdminIcon name="edit" size={15}/><span>Edit</span></Link>
                            <button type="button" className="student-icon-action academic-directory-danger" onClick={() => void removeClass(item)}>
                              Delete
                            </button>
                          </div></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
