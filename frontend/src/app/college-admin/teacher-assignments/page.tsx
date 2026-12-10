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

interface TeacherAssignment {
  assignment_id: number;
  teacher_id: number;
  subject_id: number;
  section_id: number;
  class_id: number;
  academic_session_id: number;
  teacher_name: string;
  subject_name: string;
  subject_code: string;
  class_name: string;
  section_name: string;
  academic_session: string;
  is_active: boolean;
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

export default function CollegeAdminTeacherAssignmentsPage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [search, setSearch] = useState("");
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
      throw new Error(
        result?.detail || "Unable to load teacher assignments."
      );
    }

    return result;
  }, [clearSession, getToken, router]);

  const loadAssignments = useCallback(async (query = "") => {
    const url = new URL(
      `${API_BASE}/api/accounts/college-admin/teacher-assignments/`
    );

    if (query.trim()) {
      url.searchParams.set("search", query.trim());
    }

    const result = await fetchJson(url.toString());
    setAssignments(result.assignments || []);
  }, [fetchJson]);

  useEffect(() => {
    let isMounted = true;

    const load = async () => {
      try {
        await loadAssignments("");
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
  }, [loadAssignments]);

  const handleSearch = async () => {
    setLoading(true);
    setError("");

    try {
      await loadAssignments(search);
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const toggleStatus = async (assignment: TeacherAssignment) => {
    setSaving(true);
    setError("");

    try {
      await fetchJson(
        `${API_BASE}/api/accounts/college-admin/teacher-assignments/${assignment.assignment_id}/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            is_active: !assignment.is_active,
          }),
        }
      );
      await loadAssignments(search);
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div ref={feedbackScopeRef} className="teacher-dashboard college-admin-students-ui student-directory-redesign academic-directory-redesign academic-directory-teacher-assignments">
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
                <div className="student-page-kicker">ACADEMIC SETUP</div><h1>Teacher Assignments</h1>
                <p className="academic-directory-description">
                  Assign teachers to subjects, classes and sections.
                </p>
              </div>
              <Link
                className="student-primary-action"
                href="/college-admin/teacher-assignments/create"
              >
                <AdminIcon name="add" size={18}/> Add Assignment
              </Link>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            <div className="student-summary-grid">
              <div className="student-summary-card"><span className="student-summary-icon"><AdminIcon name="assignments" size={20}/></span><div><small>Assignments shown</small><strong>{loading?"—":assignments.length}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon active"><AdminIcon name="status" size={20}/></span><div><small>Active assignments</small><strong>{loading?"—":assignments.filter(item=>item.is_active).length}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon muted"><AdminIcon name="pending" size={20}/></span><div><small>Inactive assignments</small><strong>{loading?"—":assignments.filter(item=>!item.is_active).length}</strong></div></div>
            </div>
            <section className="student-toolbar-card"><form className="student-search-form academic-directory-search" onSubmit={event=>{event.preventDefault();void handleSearch();}}>
              <div className="student-search-field"><AdminIcon name="search" size={18}/><input aria-label="Search teacher, subject, class or section" placeholder="Search teacher, subject, class or section" value={search} onChange={event=>setSearch(event.target.value)}/></div>
              <button type="submit" className="student-search-button"><AdminIcon name="search" size={17}/> Search</button>
              
            </form></section>
            <section className="student-list-card">
              <div className="student-list-card-header"><div className="student-directory-title"><AdminIcon name="assignments" size={22}/><h2>Teacher Assignment Directory</h2><span className="student-directory-count" role="status">{loading?"Loading…":`${assignments.length} records`}</span></div></div>
            {loading ? (
              <div className="academic-directory-state">
                <div className="student-state-panel">
                  Loading teacher assignments...
                </div>
              </div>
            ) : assignments.length === 0 ? (
              <div className="academic-directory-state">
                <div className="student-state-panel text-center">
                  <h5 className="fw-bold">No Teacher Assignments</h5>
                  <p className="text-muted mb-0">
                    Teacher assignments will appear here.
                  </p>
                </div>
              </div>
            ) : (
              <div className="academic-directory-table-region">
                <div className="student-directory-wrap">
                  <table className="table student-directory-table academic-directory-table align-middle mb-0" role="table" aria-label="Teacher Assignment Directory">
                    <thead role="rowgroup">
                      <tr role="row">
                        <th scope="col" role="columnheader">Teacher</th>
                        <th scope="col" role="columnheader">Subject</th>
                        <th scope="col" role="columnheader">Class</th>
                        <th scope="col" role="columnheader">Section</th>
                        <th scope="col" role="columnheader">Academic Session</th>
                        <th scope="col" role="columnheader">Status</th>
                        <th scope="col" role="columnheader">Actions</th>
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {assignments.map((assignment) => (
                        <tr key={assignment.assignment_id} role="row">
                          <td role="cell" className="academic-directory-first"><div className="academic-directory-identity"><span className="student-avatar academic-directory-avatar"><AdminIcon name="assignments" size={17}/></span><div className="academic-directory-identity-copy">
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/teachers/${assignment.teacher_id}`}
                              title="Open teacher details"
                            >
                              {assignment.teacher_name}
                            </Link>
                          </div></div></td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Subject</span>
                            <div className="fw-semibold">
                              <Link
                                className="lms-entity-link"
                                href={`/college-admin/subjects/${assignment.subject_id}/edit`}
                                title="Open subject"
                              >
                                {assignment.subject_name}
                              </Link>
                            </div>
                            {assignment.subject_code && (
                              <div className="text-muted small">
                                <Link
                                  className="lms-entity-link lms-entity-link-muted"
                                  href={`/college-admin/subjects/${assignment.subject_id}/edit`}
                                >
                                  {assignment.subject_code}
                                </Link>
                              </div>
                            )}
                          </td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Class</span>
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/classes/${assignment.class_id}/edit`}
                              title="Open class"
                            >
                              {assignment.class_name}
                            </Link>
                          </td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Section</span>
                            <Link
                              className="lms-entity-link lms-entity-link-muted"
                              href={`/college-admin/classes/${assignment.class_id}/edit`}
                              title="Open class and section"
                            >
                              {assignment.section_name}
                            </Link>
                          </td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Academic Session</span>
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/academic-sessions/${assignment.academic_session_id}/edit`}
                              title="Open academic session"
                            >
                              {assignment.academic_session}
                            </Link>
                          </td>
                          <td role="cell" className="academic-directory-status">
                            <span
                              className={`student-status-pill ${assignment.is_active?"active":"inactive"}`}
                            >
                              {assignment.is_active
                                ? "Active"
                                : "Inactive"}
                            </span>
                          </td>
                          <td role="cell" className="academic-directory-actions"><div className="academic-directory-action-row">
                            <div className="academic-directory-action-inner">
                              <Link
                                className="student-icon-action"
                                href={`/college-admin/teacher-assignments/${assignment.assignment_id}/edit`}
                              ><AdminIcon name="edit" size={15}/><span>Edit</span></Link>
                              <button
                                type="button"
                                className="student-icon-action"
                                disabled={saving}
                                onClick={() => toggleStatus(assignment)}
                              >
                                {assignment.is_active
                                  ? "Deactivate"
                                  : "Activate"}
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
