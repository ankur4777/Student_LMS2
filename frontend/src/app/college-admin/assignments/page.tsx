"use client";
import DeadlineCountdown from "@/components/common/DeadlineCountdown";
import useNow from "@/hooks/useNow";
import { formatUiLabel } from "@/utils/uiLabel";
import SearchableSelect from "@/components/common/SearchableSelect";

import { formatAdminDate, formatAdminTime as formatTime } from "@/utils/adminFormat";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";

import "../../teacher/dashboard/dashboard.css";
import "../detail-pages.css";
import "../manage-pages.css";
import ManagementSummary from "@/components/college-admin/ManagementSummary";
import AdminIcon from "@/components/college-admin/AdminIcon";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface FilterOption {
  id: number;
  name: string;
  academic_session_name?: string;
}

interface SetupData {
  teachers: FilterOption[];
  subjects: FilterOption[];
  classes: FilterOption[];
  sections: FilterOption[];
}

interface Assignment {
  id: number;
  title: string;
  teacher_id: number;
  teacher_name: string;
  subject_id: number;
  subject_name: string;
  class_id: number;
  classroom_name: string;
  section_id: number;
  section_name: string;
  due_date: string;
  due_time: string | null;
  deadline_at?: string;
  status: string;
  total_eligible_students: number;
  submission_count: number;
  graded_count: number;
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


function statusClass(statusValue: string) {
  return statusValue === "published"
    ? "badge bg-success"
    : statusValue === "overdue" ? "badge bg-warning text-dark" : "badge bg-secondary";
}

export default function CollegeAdminAssignmentsPage() {
  const router = useRouter();
  const [serverOffset, setServerOffset] = useState(0);
  const now = useNow() + serverOffset;
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [setup, setSetup] = useState<SetupData>({
    teachers: [],
    subjects: [],
    classes: [],
    sections: [],
  });
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [teacher, setTeacher] = useState("");
  const [subject, setSubject] = useState("");
  const [classroom, setClassroom] = useState("");
  const [section, setSection] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const clearSession = useCallback(() => {
    localStorage.removeItem("college_admin_access_token");
    localStorage.removeItem("college_admin_refresh_token");
    localStorage.removeItem("college_admin_user");
  }, []);

  const fetchJson = useCallback(async (url: string) => {
    const token = localStorage.getItem("college_admin_access_token");
    if (!token) {
      router.replace("/college-admin/login");
      throw new Error("Unauthorized");
    }

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (response.status === 401) {
      clearSession();
      router.replace("/college-admin/login");
      throw new Error("Unauthorized");
    }

    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.detail || "Unable to load assignments.");
    }
    return result;
  }, [clearSession, router]);

  const buildUrl = useCallback(() => {
    const url = new URL(`${API_BASE}/api/assignments/college-admin/`, window.location.origin);
    if (teacher) {
      url.searchParams.set("teacher", teacher);
    }
    if (subject) {
      url.searchParams.set("subject", subject);
    }
    if (classroom) {
      url.searchParams.set("class", classroom);
    }
    if (section) {
      url.searchParams.set("section", section);
    }
    if (statusFilter) {
      url.searchParams.set("status", statusFilter);
    }
    if (search.trim()) {
      url.searchParams.set("search", search.trim());
    }
    return url.toString();
  }, [classroom, search, section, statusFilter, subject, teacher]);

  const loadAssignments = useCallback(async () => {
    const result = await fetchJson(buildUrl());
    setAssignments(result.assignments || []);
    if (result.server_now) setServerOffset(Date.parse(result.server_now) - Date.now());
  }, [buildUrl, fetchJson]);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        const setupResult = await fetchJson(
          `${API_BASE}/api/assignments/college-admin/setup/`
        );
        if (isMounted) {
          setSetup(setupResult);
        }
        await loadAssignments();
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
  }, [fetchJson, loadAssignments]);

  const applyFilters = async () => {
    setLoading(true);
    setError("");
    try {
      await loadAssignments();
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const submitted = assignments.reduce(
    (total, item) => total + item.submission_count,
    0
  );
  const eligible = assignments.reduce(
    (total, item) => total + item.total_eligible_students,
    0
  );

  return (
    <div className="teacher-dashboard college-detail-redesign college-manage-redesign manage-assignments">
      <CollegeAdminSidebar />
      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={admin.organization || ""}
        />
        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <div className="mb-4">
              <h2 className="fw-bold mb-1">Assignments</h2>
              <p className="text-muted mb-0">
                Monitor assignment activity across your institution.
              </p>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            <ManagementSummary items={[
 {label:"Assignments",value:assignments.length,icon:"assignments",tone:"blue"},
 {label:"Expected Submissions",value:eligible,icon:"students",tone:"purple"},
 {label:"Submissions",value:submitted,icon:"status",tone:"green"},
 {label:"Submission Progress",value:eligible ? `${Math.round((submitted/eligible)*100)}%` : "0%",icon:"results",tone:eligible && submitted>=eligible?"green":"blue"}
]}/>

            <div className="card border-0 shadow-sm mb-4 management-filter-card">
              <div className="card-body p-4">
                <h5 className="management-filter-heading"><AdminIcon name="search" size={17}/> Filters</h5><div className="management-filter-grid">
                  <div className="management-filter-field">
                    <SearchableSelect compactSearch searchLabel="Search teachers"
                      className="form-select"
                      value={teacher}
                      onChange={(event) => setTeacher(event.target.value)}
                    >
                      <option value="">All Teachers</option>
                      {setup.teachers.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </SearchableSelect>
                  </div>
                  <div className="management-filter-field">
                    <SearchableSelect compactSearch searchLabel="Search subjects"
                      className="form-select"
                      value={subject}
                      onChange={(event) => setSubject(event.target.value)}
                    >
                      <option value="">All Subjects</option>
                      {setup.subjects.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </SearchableSelect>
                  </div>
                  <div className="management-filter-field">
                    <SearchableSelect compactSearch searchLabel="Search classes"
                      className="form-select"
                      value={classroom}
                      onChange={(event) => setClassroom(event.target.value)}
                    >
                      <option value="">All Classes</option>
                      {setup.classes.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}{item.academic_session_name ? ` (${item.academic_session_name})` : ""}
                        </option>
                      ))}
                    </SearchableSelect>
                  </div>
                  <div className="management-filter-field">
                    <SearchableSelect compactSearch searchLabel="Search sections"
                      className="form-select"
                      value={section}
                      onChange={(event) => setSection(event.target.value)}
                    >
                      <option value="">All Sections</option>
                      {setup.sections.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </SearchableSelect>
                  </div>
                  <div className="management-filter-field">
                    <select aria-label="Filter by status" className="form-select" value={statusFilter}
                      onChange={(event) => setStatusFilter(event.target.value)}
                    >
                      <option value="">All Status</option>
                      <option value="published">Published</option>
                      <option value="draft">Draft</option>
                      <option value="overdue">Overdue</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                  <div className="management-filter-field">
                    <input
                      className="form-control"
                      aria-label="Search title" placeholder="Search title"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  </div>
                  <div className="management-filter-actions">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={applyFilters}
                    >
                      Apply Filters
                    </button>
                    <button type="button" className="btn btn-outline-secondary" onClick={()=>{setTeacher("");setSubject("");setClassroom("");setSection("");setStatusFilter("");setSearch("");setError("");}}>Reset Filters</button>
                  </div>
                </div>
              </div>
            </div>

            <div className="card border-0 shadow-sm management-list-card"><div className="manage-directory-heading"><h5 className="college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="assignments" size={17}/></span><span>Assignment Directory</span></h5></div>
              {loading ? (
                <div className="card-body py-5 text-center text-muted">
                  Loading assignments...
                </div>
              ) : assignments.length === 0 ? (
                <div className="card-body py-5 text-center text-muted">
                  No assignments found.
                </div>
              ) : (
                <div className="table-responsive">
                  <table className="table align-middle mb-0 college-detail-table">
                    <thead>
                      <tr>
                        <th scope="col">Assignment</th>
                        <th scope="col">Teacher</th>
                        <th scope="col">Subject</th>
                        <th scope="col">Class / Section</th>
                        <th scope="col">Due</th>
                        <th scope="col">Status</th>
                        <th scope="col">Progress</th>
                        <th scope="col">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assignments.map((assignment) => (
                        <tr key={assignment.id}>
                          <td className="fw-semibold">
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/assignments/${assignment.id}`}
                              title="Open assignment details"
                            >
                              {assignment.title}
                            </Link>
                          </td>
                          <td>
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/teachers/${assignment.teacher_id}`}
                              title="Open teacher details"
                            >
                              {assignment.teacher_name}
                            </Link>
                          </td>
                          <td>
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/subjects/${assignment.subject_id}/edit`}
                              title="Open subject"
                            >
                              {assignment.subject_name}
                            </Link>
                          </td>
                          <td>
                            <Link
                              className="lms-entity-link"
                              href={`/college-admin/classes/${assignment.class_id}/edit`}
                              title="Open class"
                            >
                              {assignment.classroom_name}
                            </Link>{" "}
                            /{" "}
                            <Link
                              className="lms-entity-link lms-entity-link-muted"
                              href={`/college-admin/classes/${assignment.class_id}/edit`}
                              title="Open class and section"
                            >
                              {assignment.section_name}
                            </Link>
                          </td>
                          <td>
                            {formatAdminDate(assignment.due_date)}
                            <div className="small text-muted">
                              {formatTime(assignment.due_time)}
                            </div>
                            {assignment.status !== "draft" && assignment.status !== "closed" && <DeadlineCountdown deadline={assignment.deadline_at} now={now} label="Original deadline in"/>}
                          </td>
                          <td>
                            <span className={statusClass(assignment.status)}>
                              {formatUiLabel(assignment.status)}
                            </span>
                          </td>
                          <td>
                            {assignment.submission_count} /{" "}
                            {assignment.total_eligible_students}
                            <div className="small text-muted">
                              {assignment.graded_count} graded
                            </div>
                          </td>
                          <td>
                            <Link
                              className="btn btn-outline-primary btn-sm"
                              href={`/college-admin/assignments/${assignment.id}`}
                            >
                              View
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
