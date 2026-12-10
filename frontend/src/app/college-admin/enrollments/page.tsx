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

import { getApiBaseUrl } from "@/lib/apiBaseUrl";
const API_BASE = getApiBaseUrl();

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface Enrollment {
  enrollment_id: number;
  student_id: number;
  student_user_id: number;
  academic_session_id: number;
  class_id: number;
  section_id: number;
  student_name: string;
  username: string;
  roll_number: string;
  classroom_name: string;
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

export default function CollegeAdminEnrollmentsPage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [roleConflicts, setRoleConflicts] = useState<(Enrollment & {reason: string})[]>([]);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState({query:""});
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
        result?.detail || "Unable to load enrollments."
      );
    }

    return result;
  }, [clearSession, getToken, router]);

  const loadEnrollments = useCallback(async () => {
    const query = appliedSearch.query;
    const url = new URL(
      `${API_BASE}/api/accounts/college-admin/enrollments/`, window.location.origin
    );

    if (query.trim()) {
      url.searchParams.set("search", query.trim());
    }

    const result = await fetchJson(url.toString());
    return result;
  }, [fetchJson, appliedSearch]);

  useEffect(() => {
    let isMounted = true;

    const load = async () => {
      try {
        setLoading(true);
        setError("");
        const result = await loadEnrollments();
        if (isMounted) {
          setEnrollments(result.enrollments || []);
          setRoleConflicts(Array.isArray(result.role_conflicts) ? result.role_conflicts : []);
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

    void load();

    return () => {
      isMounted = false;
    };
  }, [loadEnrollments]);

  const toggleStatus = async (enrollment: Enrollment) => {
    try {
      setSaving(true);
      setError("");
      await fetchJson(
        `${API_BASE}/api/accounts/college-admin/enrollments/${enrollment.enrollment_id}/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            is_active: !enrollment.is_active,
          }),
        }
      );
      setAppliedSearch(current=>({...current}));
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSearch = () => setAppliedSearch({query:search});
  const resetFilters = () => { setSearch(""); setAppliedSearch({query:""}); };

  return (
    <div ref={feedbackScopeRef} className="teacher-dashboard college-admin-students-ui student-directory-redesign academic-directory-redesign academic-directory-enrollments">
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
                <div className="student-page-kicker">ACADEMIC SETUP</div><h1>Student Enrollments</h1>
                <p className="academic-directory-description">
                  Assign students to their academic class and section.
                </p>
              </div>
              <Link
                className="student-primary-action"
                href="/college-admin/enrollments/create"
              >
                <AdminIcon name="add" size={18}/> Enroll Student
              </Link>
            </div>

            {error && (
              <div className="alert alert-danger">
                {error}
              </div>
            )}

            <div className="student-summary-grid">
              <div className="student-summary-card"><span className="student-summary-icon"><AdminIcon name="enrollments" size={20}/></span><div><small>Enrollments shown</small><strong>{loading?"—":enrollments.length}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon active"><AdminIcon name="status" size={20}/></span><div><small>Active enrollments</small><strong>{loading?"—":enrollments.filter(item=>item.is_active).length}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon muted"><AdminIcon name="pending" size={20}/></span><div><small>Inactive enrollments</small><strong>{loading?"—":enrollments.filter(item=>!item.is_active).length}</strong></div></div>
            </div>
            <section className="student-toolbar-card"><form className="student-search-form academic-directory-search" onSubmit={event=>{event.preventDefault();void handleSearch();}}>
              <div className="student-search-field"><AdminIcon name="search" size={18}/><input aria-label="Search student or roll number" placeholder="Search student or roll number" value={search} onChange={event=>setSearch(event.target.value)}/></div>
              <button type="submit" className="student-search-button"><AdminIcon name="search" size={17}/> Search</button>
              <button type="button" className="student-clear-button" onClick={resetFilters}>Reset Filters</button>
            </form></section>
            {roleConflicts.length > 0 && <div className="alert alert-warning" role="alert"><h5 className="fw-semibold">Enrollment Role Conflicts</h5><p>Review these active enrollments. Shared email addresses may indicate separate accounts for the same person. Correct the email or deactivate the student enrollment after checking the records. No records are deleted automatically.</p><div className="table-responsive"><table className="table table-sm mb-0"><thead><tr><th>Student</th><th>Enrollment ID</th><th>Reason</th></tr></thead><tbody>{roleConflicts.map(item => <tr key={item.enrollment_id}><td>{item.student_name} (@{item.username})</td><td>{item.enrollment_id}</td><td>{item.reason}</td></tr>)}</tbody></table></div></div>}
            <section className="student-list-card">
              <div className="student-list-card-header"><div className="student-directory-title"><AdminIcon name="enrollments" size={22}/><h2>Enrollment Directory</h2><span className="student-directory-count" role="status">{loading?"Loading…":`${enrollments.length} records`}</span></div></div>
            {loading ? (
              <div className="academic-directory-state">
                <div className="student-state-panel">
                  Loading enrollments...
                </div>
              </div>
            ) : enrollments.length === 0 ? (
              <div className="academic-directory-state">
                <div className="student-state-panel text-center">
                  <h5 className="fw-bold">
                    No Enrollments
                  </h5>
                  <p className="text-muted mb-0">
                    Student enrollments will appear here.
                  </p>
                </div>
              </div>
            ) : (
              <div className="academic-directory-table-region">
                <div className="student-directory-wrap">
                  <table className="table student-directory-table academic-directory-table align-middle mb-0" role="table" aria-label="Enrollment Directory">
                    <thead role="rowgroup">
                      <tr role="row">
                        <th scope="col" role="columnheader">Student</th>
                        <th scope="col" role="columnheader">Roll Number</th>
                        <th scope="col" role="columnheader">Academic Session</th>
                        <th scope="col" role="columnheader">Class</th>
                        <th scope="col" role="columnheader">Section</th>
                        <th scope="col" role="columnheader">Status</th>
                        <th scope="col" role="columnheader">Actions</th>
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {enrollments.map((enrollment) => (
                        <tr key={enrollment.enrollment_id} role="row">
                          <td role="cell" className="academic-directory-first"><div className="academic-directory-identity"><span className="student-avatar academic-directory-avatar"><AdminIcon name="enrollments" size={17}/></span><div className="academic-directory-identity-copy">
                            <div className="fw-semibold">
                              <Link
                                className="lms-entity-link"
                                href={`/college-admin/students/${enrollment.student_user_id}`}
                                title="Open student details"
                              >
                                {enrollment.student_name}
                              </Link>
                            </div>
                            <div className="text-muted small">
                              <Link
                                className="lms-entity-link lms-entity-link-muted"
                                href={`/college-admin/students/${enrollment.student_user_id}`}
                                title="Open student details"
                              >
                                @{enrollment.username}
                              </Link>
                            </div>
                          </div></div></td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Roll Number</span>
                            {enrollment.roll_number ? (
                              <Link
                                className="lms-entity-link"
                                href={`/college-admin/enrollments/${enrollment.enrollment_id}/edit`}
                                title="Open enrollment"
                              >
                                {enrollment.roll_number}
                              </Link>
                            ) : "-"}
                          </td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Academic Session</span>
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/academic-sessions/${enrollment.academic_session_id}/edit`}
                              title="Open academic session"
                            >
                              {enrollment.academic_session}
                            </Link>
                          </td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Class</span>
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/classes/${enrollment.class_id}/edit`}
                              title="Open class"
                            >
                              {enrollment.classroom_name}
                            </Link>
                          </td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Section</span>
                            <Link
                              className="lms-entity-link lms-entity-link-muted"
                              href={`/college-admin/classes/${enrollment.class_id}/edit`}
                              title="Open class and sections"
                            >
                              {enrollment.section_name}
                            </Link>
                          </td>
                          <td role="cell" className="academic-directory-status">
                            <span
                              className={`student-status-pill ${enrollment.is_active?"active":"inactive"}`}
                            >
                              {enrollment.is_active
                                ? "Active"
                                : "Inactive"}
                            </span>
                          </td>
                          <td role="cell" className="academic-directory-actions"><div className="academic-directory-action-row">
                            <div className="academic-directory-action-inner">
                              <Link
                                className="student-icon-action"
                                href={`/college-admin/enrollments/${enrollment.enrollment_id}/edit`}
                              ><AdminIcon name="edit" size={15}/><span>View/Edit</span></Link>
                              <button
                                type="button"
                                className="student-icon-action"
                                disabled={saving}
                                onClick={() => toggleStatus(enrollment)}
                              >
                                {enrollment.is_active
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
