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

interface Subject {
  has_active_teacher?: boolean;
  duplicate_code?: boolean;
  id: number;
  name: string;
  code: string;
  class_id: number;
  class_name: string;
  academic_session_id: number;
  academic_session: string;
  student_assignment_mode: "all" | "selected";
  student_assignment_mode_label: string;
  eligible_student_count: number;
  class_student_count: number;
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

export default function CollegeAdminSubjectsPage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [subjects, setSubjects] = useState<Subject[]>([]);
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
      throw new Error(result?.detail || "Unable to load subjects.");
    }

    return result;
  }, [clearSession, getToken, router]);

  const loadSubjects = useCallback(async (query = "") => {
    const url = new URL(
      `${API_BASE}/api/academics/college-admin/subjects/`
    );

    if (query.trim()) {
      url.searchParams.set("search", query.trim());
    }

    const result = await fetchJson(url.toString());
    setSubjects(result.subjects || []);
  }, [fetchJson]);

  useEffect(() => {
    let isMounted = true;

    const load = async () => {
      try {
        await loadSubjects("");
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
  }, [loadSubjects]);

  const handleSearch = async () => {
    setLoading(true);
    setError("");

    try {
      await loadSubjects(search);
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div ref={feedbackScopeRef} className="teacher-dashboard college-admin-students-ui student-directory-redesign academic-directory-redesign academic-directory-subjects">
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
                <div className="student-page-kicker">ACADEMIC SETUP</div><h1>Subjects</h1>
                <p className="academic-directory-description">
                  Manage subjects offered by your institution.
                </p>
              </div>
              <Link
                className="student-primary-action"
                href="/college-admin/subjects/create"
              >
                <AdminIcon name="add" size={18}/> Add Subject
              </Link>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            <div className="student-summary-grid">
              <div className="student-summary-card"><span className="student-summary-icon"><AdminIcon name="subjects" size={20}/></span><div><small>Subjects shown</small><strong>{loading?"—":subjects.length}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon academic-summary-warning"><AdminIcon name="teachers" size={20}/></span><div><small>Unassigned teachers</small><strong>{loading?"—":subjects.filter(item=>item.has_active_teacher===false).length}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon academic-summary-danger"><AdminIcon name="documents" size={20}/></span><div><small>Duplicate codes</small><strong>{loading?"—":subjects.filter(item=>item.duplicate_code).length}</strong></div></div>
            </div>
            <section className="student-toolbar-card"><form className="student-search-form academic-directory-search" onSubmit={event=>{event.preventDefault();void handleSearch();}}>
              <div className="student-search-field"><AdminIcon name="search" size={18}/><input aria-label="Search subject, code, class or session" placeholder="Search subject, code, class or session" value={search} onChange={event=>setSearch(event.target.value)}/></div>
              <button type="submit" className="student-search-button"><AdminIcon name="search" size={17}/> Search</button>
              
            </form></section>
            <section className="student-list-card">
              <div className="student-list-card-header"><div className="student-directory-title"><AdminIcon name="subjects" size={22}/><h2>Subject Directory</h2><span className="student-directory-count" role="status">{loading?"Loading…":`${subjects.length} records`}</span></div></div>
            {loading ? (
              <div className="academic-directory-state">
                <div className="student-state-panel">
                  Loading subjects...
                </div>
              </div>
            ) : subjects.length === 0 ? (
              <div className="academic-directory-state">
                <div className="student-state-panel text-center">
                  <h5 className="fw-bold">No Subjects</h5>
                  <p className="text-muted mb-0">
                    Subjects will appear here.
                  </p>
                </div>
              </div>
            ) : (
              <div className="academic-directory-table-region">
                <div className="student-directory-wrap">
                  <table className="table student-directory-table academic-directory-table align-middle mb-0" role="table" aria-label="Subject Directory">
                    <thead role="rowgroup">
                      <tr role="row">
                        <th scope="col" role="columnheader">Subject</th>
                        <th scope="col" role="columnheader">Code</th>
                        <th scope="col" role="columnheader">Class</th>
                        <th scope="col" role="columnheader">Academic Session</th>
                        <th scope="col" role="columnheader">Students</th>
                        <th scope="col" role="columnheader">Actions</th>
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {subjects.map((subject) => (
                        <tr key={subject.id} role="row">
                          <td role="cell" className="fw-semibold academic-directory-first"><div className="academic-directory-identity"><span className="student-avatar academic-directory-avatar"><AdminIcon name="subjects" size={17}/></span><div className="academic-directory-identity-copy">
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/subjects/${subject.id}/edit`}
                              title="Open subject"
                            >
                              {subject.name}
                            </Link>
                            {subject.has_active_teacher === false && <Link href="/college-admin/teacher-assignments" className="d-block small text-warning">Unassigned Teacher</Link>}
                          </div></div></td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Code</span>
                            <Link
                              className="lms-entity-link lms-entity-link-muted"
                              href={`/college-admin/subjects/${subject.id}/edit`}
                            >
                              {subject.code || "-"}
                            </Link>
                            {subject.duplicate_code && <small className="d-block text-danger">Duplicate code — edit to resolve</small>}
                          </td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Class</span>
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/classes/${subject.class_id}/edit`}
                            >
                              {subject.class_name}
                            </Link>
                          </td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Academic Session</span>
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/academic-sessions/${subject.academic_session_id}/edit`}
                            >
                              {subject.academic_session}
                            </Link>
                          </td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Students</span>
                            <div className="fw-semibold">
                              {subject.eligible_student_count} /{" "}
                              {subject.class_student_count}
                            </div>
                            <small className="text-muted">
                              {subject.student_assignment_mode_label}
                            </small>
                          </td>
                          <td role="cell" className="academic-directory-actions"><div className="academic-directory-action-row">
                            <div className="academic-directory-action-inner">
                              <Link
                                className="student-icon-action"
                                href={`/college-admin/subjects/${subject.id}/students`}
                              ><AdminIcon name="students" size={15}/><span>Manage Students</span></Link>
                              <Link
                                className="student-icon-action"
                                href={`/college-admin/subjects/${subject.id}/edit`}
                              ><AdminIcon name="edit" size={15}/><span>Edit</span></Link>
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
