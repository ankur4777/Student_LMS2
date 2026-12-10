"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";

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

interface Section {
  is_default?: boolean;
  id: number;
  name: string;
  class_id: number;
  class_name: string;
  academic_session_id: number;
  academic_session: string;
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

export default function CollegeAdminSectionsPage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [sections, setSections] = useState<Section[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<number | null>(null);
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

    const contentType = response.headers.get("content-type") || "";

    if (!contentType.includes("application/json")) {
      throw new Error(
        "Sections are temporarily unavailable. Please refresh the page."
      );
    }

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result?.detail || "Unable to load sections.");
    }

    return result;
  }, [clearSession, getToken, router]);

  const loadSections = useCallback(async (query = "") => {
    const url = new URL(
      `${API_BASE}/api/academics/college-admin/sections/`
    );

    if (query.trim()) {
      url.searchParams.set("search", query.trim());
    }

    const result = await fetchJson(url.toString());
    setSections(result.sections || []);
  }, [fetchJson]);

  useEffect(() => {
    let isMounted = true;

    const load = async () => {
      try {
        await loadSections("");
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
  }, [loadSections]);

  const handleSearch = async () => {
    setLoading(true);
    setError("");

    try {
      await loadSections(search);
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRemove = async (section: Section) => {
    const confirmed = window.confirm(
      `Remove section "${section.name}" from class "${section.class_name}"?\n\nThis is only allowed when the section has no students, teacher assignments, attendance, exams/results, or notices.`
    );

    if (!confirmed) {
      return;
    }

    setDeletingId(section.id);
    setError("");

    try {
      await fetchJson(
        `${API_BASE}/api/academics/college-admin/sections/${section.id}/`,
        {
          method: "DELETE",
        }
      );

      setSections((current) =>
        current.filter((item) => item.id !== section.id)
      );
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div ref={feedbackScopeRef} className="teacher-dashboard college-admin-students-ui student-directory-redesign academic-directory-redesign academic-directory-sections">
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
                <div className="student-page-kicker">ACADEMIC SETUP</div><h1>Sections</h1>
                <p className="academic-directory-description">
                  Manage class sections for your institution.
                </p>
              </div>
              <Link
                className="student-primary-action"
                href="/college-admin/sections/create"
              >
                <AdminIcon name="add" size={18}/> Add Section
              </Link>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            <div className="student-summary-grid">
              <div className="student-summary-card"><span className="student-summary-icon"><AdminIcon name="sections" size={20}/></span><div><small>Sections shown</small><strong>{loading?"—":sections.length}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon active"><AdminIcon name="classes" size={20}/></span><div><small>Classes represented</small><strong>{loading?"—":new Set(sections.map(item=>item.class_id)).size}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon muted"><AdminIcon name="calendar" size={20}/></span><div><small>Academic sessions</small><strong>{loading?"—":new Set(sections.map(item=>item.academic_session_id)).size}</strong></div></div>
            </div>
            <section className="student-toolbar-card"><form className="student-search-form academic-directory-search" onSubmit={event=>{event.preventDefault();void handleSearch();}}>
              <div className="student-search-field"><AdminIcon name="search" size={18}/><input aria-label="Search section, class or session" placeholder="Search section, class or session" value={search} onChange={event=>setSearch(event.target.value)}/></div>
              <button type="submit" className="student-search-button"><AdminIcon name="search" size={17}/> Search</button>
              
            </form></section>
            <section className="student-list-card">
              <div className="student-list-card-header"><div className="student-directory-title"><AdminIcon name="sections" size={22}/><h2>Section Directory</h2><span className="student-directory-count" role="status">{loading?"Loading…":`${sections.length} records`}</span></div></div>
            {loading ? (
              <div className="academic-directory-state">
                <div className="student-state-panel">
                  Loading sections...
                </div>
              </div>
            ) : error ? null : sections.length === 0 ? (
              <div className="academic-directory-state">
                <div className="student-state-panel text-center">
                  <h5 className="fw-bold">No Sections</h5>
                  <p className="text-muted mb-0">
                    Sections will appear here.
                  </p>
                </div>
              </div>
            ) : (
              <div className="academic-directory-table-region">
                <div className="student-directory-wrap">
                  <table className="table student-directory-table academic-directory-table align-middle mb-0" role="table" aria-label="Section Directory">
                    <thead role="rowgroup">
                      <tr role="row">
                        <th scope="col" role="columnheader">Section</th>
                        <th scope="col" role="columnheader">Class</th>
                        <th scope="col" role="columnheader">Academic Session</th>
                        <th scope="col" role="columnheader">Actions</th>
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {sections.map((section) => (
                        <tr key={section.id} role="row">
                          <td role="cell" className="fw-semibold academic-directory-first"><div className="academic-directory-identity"><span className="student-avatar academic-directory-avatar"><AdminIcon name="sections" size={17}/></span><div className="academic-directory-identity-copy">{section.is_default ? "Default (no section)" : section.name}</div></div></td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Class</span>{section.class_name}</td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Academic Session</span>{section.academic_session}</td>
                          <td role="cell" className="academic-directory-actions"><div className="academic-directory-action-row">
                            <div className="academic-directory-action-inner">
                              <Link
                                className="student-icon-action"
                                href={`/college-admin/sections/${section.id}/edit`}
                              ><AdminIcon name="edit" size={15}/><span>Edit</span></Link>
                              <button
                                type="button"
                                className="student-icon-action academic-directory-danger"
                                disabled={deletingId === section.id}
                                onClick={() => handleRemove(section)}
                              >
                                {deletingId === section.id
                                  ? "Removing..."
                                  : "Remove"}
                              </button>
                            </div>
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
