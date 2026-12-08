"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";

import "../../teacher/dashboard/dashboard.css";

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
    <div ref={feedbackScopeRef} className="teacher-dashboard">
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
                  Student Enrollments
                </h2>
                <p className="text-muted mb-0">
                  Assign students to their academic class and section.
                </p>
              </div>
              <Link
                className="btn btn-primary"
                href="/college-admin/enrollments/create"
              >
                Enroll Student
              </Link>
            </div>

            {error && (
              <div className="alert alert-danger">
                {error}
              </div>
            )}

            <div className="card border-0 shadow-sm mb-4">
              <div className="card-body p-4">
                <div className="row g-2">
                  <div className="col-md-8">
                    <input
                      className="form-control"
                      placeholder="Search student or roll number"
                      value={search}
                      onChange={(event) =>
                        setSearch(event.target.value)
                      }
                    />
                  </div>
                  <div className="col-md-2 d-grid">
                    <button
                      type="button"
                      className="btn btn-outline-primary"
                      onClick={handleSearch}
                    >
                      Search
                    </button>
                  </div>
                  <div className="col-md-2 d-grid"><button type="button" className="btn btn-outline-secondary" onClick={resetFilters}>Reset Filters</button></div>
                </div>
              </div>
            </div>

            {roleConflicts.length > 0 && <div className="alert alert-warning" role="alert"><h5 className="fw-semibold">Enrollment Role Conflicts</h5><p>Review these active enrollments. Shared email addresses may indicate separate accounts for the same person. Correct the email or deactivate the student enrollment after checking the records. No records are deleted automatically.</p><div className="table-responsive"><table className="table table-sm mb-0"><thead><tr><th>Student</th><th>Enrollment ID</th><th>Reason</th></tr></thead><tbody>{roleConflicts.map(item => <tr key={item.enrollment_id}><td>{item.student_name} (@{item.username})</td><td>{item.enrollment_id}</td><td>{item.reason}</td></tr>)}</tbody></table></div></div>}
            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading enrollments...
                </div>
              </div>
            ) : enrollments.length === 0 ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center">
                  <h5 className="fw-bold">
                    No Enrollments
                  </h5>
                  <p className="text-muted mb-0">
                    Student enrollments will appear here.
                  </p>
                </div>
              </div>
            ) : (
              <div className="card border-0 shadow-sm">
                <div className="table-responsive">
                  <table className="table align-middle mb-0">
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>Roll Number</th>
                        <th>Academic Session</th>
                        <th>Class</th>
                        <th>Section</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {enrollments.map((enrollment) => (
                        <tr key={enrollment.enrollment_id}>
                          <td>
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
                          </td>
                          <td>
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
                          <td>
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/academic-sessions/${enrollment.academic_session_id}/edit`}
                              title="Open academic session"
                            >
                              {enrollment.academic_session}
                            </Link>
                          </td>
                          <td>
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/classes/${enrollment.class_id}/edit`}
                              title="Open class"
                            >
                              {enrollment.classroom_name}
                            </Link>
                          </td>
                          <td>
                            <Link
                              className="lms-entity-link lms-entity-link-muted"
                              href={`/college-admin/classes/${enrollment.class_id}/edit`}
                              title="Open class and sections"
                            >
                              {enrollment.section_name}
                            </Link>
                          </td>
                          <td>
                            <span
                              className={
                                enrollment.is_active
                                  ? "badge bg-success"
                                  : "badge bg-secondary"
                              }
                            >
                              {enrollment.is_active
                                ? "Active"
                                : "Inactive"}
                            </span>
                          </td>
                          <td>
                            <div className="d-flex flex-wrap gap-2">
                              <Link
                                className="btn btn-outline-primary btn-sm"
                                href={`/college-admin/enrollments/${enrollment.enrollment_id}/edit`}
                              >
                                View/Edit
                              </Link>
                              <button
                                type="button"
                                className="btn btn-outline-secondary btn-sm"
                                disabled={saving}
                                onClick={() => toggleStatus(enrollment)}
                              >
                                {enrollment.is_active
                                  ? "Deactivate"
                                  : "Activate"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
