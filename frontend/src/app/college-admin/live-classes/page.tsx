"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";
import SearchableSelect from "@/components/common/SearchableSelect";

import { formatAdminDate as formatClassDate } from "@/utils/adminFormat";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import { formatTime12Hour } from "@/utils/time";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";

import "../../teacher/dashboard/dashboard.css";
import "../students/students.css";

const API_BASE = getApiBaseUrl();

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface TeacherAssignment {
  assignment_id: number;
  teacher_id: number;
  teacher_name: string;
  subject_id: number;
  subject_name: string;
}

interface LiveClass {
  id: number;
  title: string;
  teacher_name: string;
  teacher_id: number;
  subject_name: string;
  subject_id: number;
  class_name: string;
  section_name: string;
  class_date: string;
  start_time: string;
  end_time: string;
  meeting_link: string;
  status: string;
  can_edit: boolean;
  can_cancel: boolean;
  recording: {
    exists: boolean;
    is_available: boolean;
  };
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

function statusClass(status: string) {
  const tone = status === "live" || status === "completed" ? "active" : status === "scheduled" ? "scheduled" : status === "expired" || status === "cancelled" ? "danger" : "inactive";
  return `student-status-pill live-status-${status} ${tone}`;
}


function formatStatus(status: string) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export default function CollegeAdminLiveClassesPage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [classes, setClasses] = useState<LiveClass[]>([]);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [status, setStatus] = useState("");
  const [date, setDate] = useState("");
  const [teacher, setTeacher] = useState("");
  const [subject, setSubject] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const teachers = useMemo(() => {
    const items = new Map<number, string>();
    assignments.forEach((assignment) => {
      items.set(assignment.teacher_id, assignment.teacher_name);
    });
    return Array.from(items, ([id, name]) => ({ id, name }));
  }, [assignments]);

  const subjects = useMemo(() => {
    const items = new Map<number, string>();
    assignments.forEach((assignment) => {
      items.set(assignment.subject_id, assignment.subject_name);
    });
    return Array.from(items, ([id, name]) => ({ id, name }));
  }, [assignments]);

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
      throw new Error(result?.detail || "Unable to load live classes.");
    }
    return result;
  }, [clearSession, getToken, router]);

  const loadSetup = useCallback(async () => {
    const result = await fetchJson(
      `${API_BASE}/api/live-classes/college-admin/setup/`
    );
    setAssignments(result.teacher_assignments || []);
  }, [fetchJson]);

  const loadClasses = useCallback(async () => {
    const url = new URL(
      `${API_BASE}/api/live-classes/college-admin/classes/`, window.location.origin
    );
    if (status) {
      url.searchParams.set("status", status);
    }
    if (date) {
      url.searchParams.set("date", date);
    }
    if (teacher) {
      url.searchParams.set("teacher", teacher);
    }
    if (subject) {
      url.searchParams.set("subject", subject);
    }
    if (search.trim()) {
      url.searchParams.set("search", search.trim());
    }
    const result = await fetchJson(url.toString());
    setClasses(result.classes || []);
  }, [date, fetchJson, search, status, subject, teacher]);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        await Promise.all([
          loadSetup(),
          loadClasses(),
        ]);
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
  }, [loadClasses, loadSetup]);

  const applyFilters = async () => {
    setLoading(true);
    setError("");
    try {
      await loadClasses();
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const cancelClass = async (item: LiveClass) => {
    if (!window.confirm(`Cancel "${item.title}"?`)) return;
    setSaving(true);
    setError("");
    try {
      await fetchJson(
        `${API_BASE}/api/live-classes/college-admin/classes/${item.id}/cancel/`,
        {
          method: "POST",
        }
      );
      await loadClasses();
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div ref={feedbackScopeRef} className="teacher-dashboard college-admin-students-ui student-directory-redesign academic-directory-redesign academic-directory-live-classes">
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
                <div className="student-page-kicker">TEACHING &amp; LEARNING</div><h1>Live Classes</h1>
                <p className="academic-directory-description">
                  Manage scheduled live classes for your institution.
                </p>
              </div>
              <Link
                className="student-primary-action"
                href="/college-admin/live-classes/create"
              >
                <AdminIcon name="add" size={18}/> Schedule Live Class
              </Link>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            <div className="student-summary-grid">
              <div className="student-summary-card"><span className="student-summary-icon"><AdminIcon name="live" size={20}/></span><div><small>Live classes shown</small><strong>{loading?"—":classes.length}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon active"><AdminIcon name="status" size={20}/></span><div><small>Completed classes</small><strong>{loading?"—":classes.filter(item=>item.status==='completed').length}</strong></div></div>
              <div className="student-summary-card"><span className="student-summary-icon muted"><AdminIcon name="calendar" size={20}/></span><div><small>Scheduled or live</small><strong>{loading?"—":classes.filter(item=>item.status==='scheduled'||item.status==='live').length}</strong></div></div>
            </div>
            <section className="student-toolbar-card"><div className="academic-directory-live-filters">
                  <div className="academic-directory-filter-field">
                    <select
                      className="form-select" aria-label="Filter by status"
                      value={status}
                      onChange={(event) => setStatus(event.target.value)}
                    >
                      <option value="">All Status</option>
                      <option value="scheduled">Scheduled</option>
                      <option value="live">Live</option>
                      <option value="completed">Completed</option>
                      <option value="cancelled">Cancelled</option>
                      <option value="expired">Expired</option>
                    </select>
                  </div>
                  <div className="academic-directory-filter-field">
                    <input
                      className="form-control"
                      type="date" aria-label="Filter by date"
                      value={date}
                      onChange={(event) => setDate(event.target.value)}
                    />
                  </div>
                  <div className="academic-directory-filter-field">
                    <SearchableSelect searchLabel="Search teachers"
                      className="form-select"
                      value={teacher}
                      onChange={(event) => setTeacher(event.target.value)}
                    >
                      <option value="">All Teachers</option>
                      {teachers.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </SearchableSelect>
                  </div>
                  <div className="academic-directory-filter-field">
                    <SearchableSelect searchLabel="Search subjects"
                      className="form-select"
                      value={subject}
                      onChange={(event) => setSubject(event.target.value)}
                    >
                      <option value="">All Subjects</option>
                      {subjects.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </SearchableSelect>
                  </div>
                  <div className="academic-directory-filter-field">
                    <input
                      className="form-control"
                      placeholder="Search title" aria-label="Search live class title"
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                    />
                  </div>
                  <div className="academic-directory-filter-actions">
                    <button
                      type="button"
                      className="student-search-button"
                      onClick={applyFilters}
                    >
                      Filter
                    </button>
                    <button type="button" className="student-clear-button" disabled={!status && !date && !teacher && !subject && !search} onClick={() => {setStatus(""); setDate(""); setTeacher(""); setSubject(""); setSearch(""); setError("");}}>
                      Reset Filters
                    </button>
                  </div>
                </div></section>

            <section className="student-list-card">
              <div className="student-list-card-header"><div className="student-directory-title"><AdminIcon name="live" size={22}/><h2>Live Class Directory</h2><span className="student-directory-count" role="status">{loading?"Loading…":`${classes.length} records`}</span></div></div>
            {loading ? (
              <div className="academic-directory-state">
                <div className="student-state-panel">
                  Loading live classes...
                </div>
              </div>
            ) : classes.length === 0 ? (
              <div className="academic-directory-state">
                <div className="student-state-panel text-center">
                  <h5 className="fw-bold">{status || date || teacher || subject || search ? "No Matching Live Classes" : "No Live Classes"}</h5>
                  <p className="text-muted mb-0">
                    {status || date || teacher || subject || search ? "Try changing or clearing the filters." : "Scheduled live classes will appear here."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="academic-directory-table-region">
                <div className="student-directory-wrap">
                  <table className="table student-directory-table academic-directory-table align-middle mb-0" role="table" aria-label="Live Class Directory">
                    <thead role="rowgroup">
                      <tr role="row">
                        <th scope="col" role="columnheader">Title</th>
                        <th scope="col" role="columnheader">Teacher</th>
                        <th scope="col" role="columnheader">Subject</th>
                        <th scope="col" role="columnheader">Class / Section</th>
                        <th scope="col" role="columnheader">Date</th>
                        <th scope="col" role="columnheader">Time</th>
                        <th scope="col" role="columnheader">Status</th>
                        <th scope="col" role="columnheader">Recording</th>
                        <th scope="col" role="columnheader">Actions</th>
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {classes.map((item) => (
                        <tr key={item.id} role="row">
                          <td role="cell" className="academic-directory-first"><div className="academic-directory-identity"><span className="student-avatar academic-directory-avatar"><AdminIcon name="live" size={17}/></span><div className="academic-directory-identity-copy">
                            <div className="fw-semibold">{item.title}</div>
                            {item.meeting_link && (
                              <div className="text-muted small">
                                Meeting link set
                              </div>
                            )}
                          </div></div></td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Teacher</span>{item.teacher_name}</td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Subject</span>{item.subject_name}</td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Class / Section</span>
                            {item.class_name} / {item.section_name}
                          </td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Date</span>{formatClassDate(item.class_date)}</td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Time</span>
                            {item.start_time && item.end_time ? `${formatTime12Hour(item.start_time)} – ${formatTime12Hour(item.end_time)}` : "—"}
                          </td>
                          <td role="cell" className="academic-directory-status">
                            <span className={statusClass(item.status)}>
                              {formatStatus(item.status)}
                            </span>
                          </td>
                          <td role="cell"><span className="academic-directory-mobile-label" aria-hidden="true">Recording</span>
                            {item.recording.exists ? (
                              <span
                                className={
                                  item.recording.is_available
                                    ? "student-status-pill active"
                                    : "student-status-pill inactive"
                                }
                              >
                                {item.recording.is_available
                                  ? "Available"
                                  : "Unavailable"}
                              </span>
                            ) : (
                              <span className="student-status-pill inactive">
                                None
                              </span>
                            )}
                          </td>
                          <td role="cell" className="academic-directory-actions"><div className="academic-directory-action-row">
                            <div className="academic-directory-action-inner">
                              <Link
                                className="student-icon-action"
                                href={`/college-admin/live-classes/${item.id}`}
                              ><AdminIcon name="view" size={15}/><span>View</span></Link>
                              {item.can_edit && (
                                <Link
                                  className="student-icon-action"
                                  href={`/college-admin/live-classes/${item.id}/edit`}
                                ><AdminIcon name="edit" size={15}/><span>Edit</span></Link>
                              )}
                              {item.can_cancel && (
                                <button
                                  type="button"
                                  className="student-icon-action academic-directory-danger"
                                  disabled={saving}
                                  onClick={() => cancelClass(item)}
                                >
                                  Cancel
                                </button>
                              )}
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
