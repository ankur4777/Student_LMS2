"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";

import "../../teacher/dashboard/dashboard.css";
import "./students.css";

const API_BASE = getApiBaseUrl();

interface CollegeAdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface StudentProfile {
  admission_number: string;
  phone: string;
  address: string;
}

interface Student {
  id: number;
  name: string;
  username: string;
  email: string;
  is_active: boolean;
  profile: StudentProfile | null;
}

function getSavedAdmin() {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem("college_admin_user") || "{}");
  } catch {
    return {};
  }
}

function initials(name: string, username: string) {
  const value = (name || username || "S").trim();
  const parts = value.split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : value.slice(0, 2)).toUpperCase();
}

export default function CollegeAdminStudentsPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const [admin] = useState<CollegeAdminUser>(getSavedAdmin);
  const [students, setStudents] = useState<Student[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [deletingId, setDeletingId] = useState<number | null>(null);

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

  const fetchJson = useCallback(async (url: string, options: RequestInit = {}) => {
    const token = getToken();
    if (!token) throw new Error("Unauthorized");

    const response = await feedbackFetch(url, {
      ...options,
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
      cache: "no-store",
    }, feedbackFormRef.current);

    if (response.status === 401) {
      clearSession();
      router.replace("/college-admin/login");
      throw new Error("Unauthorized");
    }

    const contentType = response.headers.get("content-type") || "";

    if (!contentType.includes("application/json")) {
      throw new Error(
        "Student data is temporarily unavailable. Please refresh after the server update."
      );
    }

    const result = await response.json();
    if (!response.ok) {
      throw new Error(result?.detail || "Unable to load students.");
    }
    return result;
  }, [clearSession, getToken, router]);

  const loadStudents = useCallback(async (query = "") => {
    const url = new URL(`${API_BASE}/api/accounts/college-admin/students/`, window.location.origin);
    if (query.trim()) url.searchParams.set("search", query.trim());
    const result = await fetchJson(url.toString());
    setStudents(result.students || []);
  }, [fetchJson]);

  useEffect(() => {
    const createdMessage = sessionStorage.getItem("college_admin_student_created");
    if (createdMessage) {
      setMessage(createdMessage);
      sessionStorage.removeItem("college_admin_student_created");
    }
    let mounted = true;
    const load = async () => {
      try {
        await loadStudents("");
      } catch (err) {
        if (mounted && err instanceof Error && err.message !== "Unauthorized") {
          setError(err.message);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void load();
    return () => { mounted = false; };
  }, [loadStudents]);

  const visibleStudents = useMemo(() => {
    if (statusFilter === "active") return students.filter((student) => student.is_active);
    if (statusFilter === "inactive") return students.filter((student) => !student.is_active);
    return students;
  }, [statusFilter, students]);

  const stats = useMemo(() => ({
    total: students.length,
    active: students.filter((student) => student.is_active).length,
    inactive: students.filter((student) => !student.is_active).length,
  }), [students]);

  const handleSearch = async (event?: FormEvent) => {
    event?.preventDefault();
    try {
      setError("");
      setLoading(true);
      await loadStudents(search);
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const clearSearch = async () => {
    setSearch("");
    setStatusFilter("all");
    try {
      setLoading(true);
      await loadStudents("");
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const toggleStatus = async (student: Student) => {
    try {
      setSaving(true);
      setError("");
      await fetchJson(`${API_BASE}/api/accounts/college-admin/students/${student.id}/`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !student.is_active }),
      });
      await loadStudents(search);
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteStudent = async (student: Student) => {
    if (saving || deletingId !== null) return;
    if (!window.confirm(`Permanently delete ${student.name || student.username} (@${student.username})? This cannot be undone. Parent accounts will be retained. Students with academic or financial history cannot be deleted.`)) return;
    setDeletingId(student.id);
    setError("");
    setMessage("");
    try {
      await fetchJson(`${API_BASE}/api/accounts/college-admin/students/${student.id}/`, { method: "DELETE" });
      setStudents(current => current.filter(item => item.id !== student.id));
      setMessage("Student deleted successfully.");
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="teacher-dashboard college-admin-students-ui student-directory-redesign">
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
                <div className="student-page-kicker">STUDENT MANAGEMENT</div>
                <h1>Students</h1>
                <p>Manage student accounts, profiles, enrollment access and account status.</p>
              </div>
              <Link className="student-primary-action" href="/college-admin/students/create">
                <AdminIcon name="add" size={18} />
                <span>Add Student</span>
              </Link>
            </div>

            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            {message && <div className="alert alert-success" role="status">{message}</div>}

            <div className="student-summary-grid">
              <div className="student-summary-card">
                <span className="student-summary-icon"><AdminIcon name="students" size={20} /></span>
                <div><small>Students shown</small><strong>{stats.total}</strong></div>
              </div>
              <div className="student-summary-card">
                <span className="student-summary-icon active"><AdminIcon name="status" size={20} /></span>
                <div><small>Active accounts</small><strong>{stats.active}</strong></div>
              </div>
              <div className="student-summary-card">
                <span className="student-summary-icon muted"><AdminIcon name="pending" size={20} /></span>
                <div><small>Inactive accounts</small><strong>{stats.inactive}</strong></div>
              </div>
            </div>

            <section className="student-toolbar-card">
              <form ref={feedbackFormRef} className="student-search-form" onSubmit={handleSearch}>
                <div className="student-search-field">
                  <AdminIcon name="search" size={18} />
                  <input
                    aria-label="Search students"
                    placeholder="Search by name, username, email, or address"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </div>

                <select
                  className="student-status-filter"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                  aria-label="Filter by account status"
                >
                  <option value="all">All Status</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>

                <button type="submit" className="student-search-button">
                  <AdminIcon name="search" size={17} />
                  Search
                </button>

                {(search || statusFilter !== "all") && (
                  <button type="button" className="student-clear-button" onClick={() => void clearSearch()}>
                    Clear
                  </button>
                )}
              </form>
            </section>

            <section className="student-list-card">
              <div className="student-list-card-header">
                <div className="student-directory-title">
                  <AdminIcon name="students" size={22}/>
                  <h2>Student Directory</h2>
                  <span className="student-directory-count" role="status">{visibleStudents.length} {visibleStudents.length === 1 ? "Student" : "Students"}</span>
                </div>
              </div>

              {loading ? (
                <div className="student-state-panel">Loading students...</div>
              ) : visibleStudents.length === 0 ? (
                <div className="student-empty-state">
                  <span><AdminIcon name="students" size={28} /></span>
                  <h3>No Students Found</h3>
                  <p>Try another search or add a new student account.</p>
                  <Link href="/college-admin/students/create">Add Student</Link>
                </div>
              ) : (
                <div className="student-directory-wrap">
                  <table className="table student-directory-table align-middle mb-0" role="table" aria-label="Student directory">
                    <thead role="rowgroup">
                      <tr role="row">
                        <th scope="col" role="columnheader">Student</th>
                        <th scope="col" role="columnheader">Username</th>
                        <th scope="col" role="columnheader">Contact &amp; Address</th>
                        <th scope="col" role="columnheader">Status</th>
                        <th scope="col" role="columnheader">Actions</th>
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {visibleStudents.map((student) => (
                        <tr key={student.id} role="row">
                          <td role="cell" className="student-directory-person">
                            <div className="student-person-cell">
                              <span className="student-avatar">{initials(student.name, student.username)}</span>
                              <div>
                                <strong>
                                  <Link
                                    className="lms-entity-link"
                                    href={`/college-admin/students/${student.id}`}
                                    title="Open student details"
                                  >
                                    {student.name || student.username}
                                  </Link>
                                </strong>
                                <small>
                                  Admission No.{" "}
                                  {student.profile?.admission_number ? (
                                    <Link
                                      className="lms-entity-link lms-entity-link-muted"
                                      href={`/college-admin/students/${student.id}`}
                                    >
                                      {student.profile.admission_number}
                                    </Link>
                                  ) : "-"}
                                </small>
                              </div>
                            </div>
                          </td>
                          <td role="cell" className="student-directory-username">
                            <span className="student-directory-mobile-label" aria-hidden="true">Username</span>
                            <Link
                              className="student-username lms-entity-link"
                              href={`/college-admin/students/${student.id}`}
                              title="Open student details"
                            >
                              @{student.username}
                            </Link>
                          </td>
                          <td role="cell" className="student-directory-contact">
                            <div className="student-contact-cell">
                              <span className="student-contact-line"><AdminIcon name="mail" size={14}/><span aria-label="Email">{student.email || "—"}</span></span>
                              <span className="student-contact-line"><AdminIcon name="phone" size={14}/><span aria-label="Phone">{student.profile?.phone || "—"}</span></span>
                              <span className="student-contact-line"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg><span>Address: {student.profile?.address || "—"}</span></span>
                            </div>
                          </td>
                          <td role="cell" className="student-directory-status">
                            <span className={`student-status-pill ${student.is_active ? "active" : "inactive"}`}>
                              <i />{student.is_active ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td role="cell" className="student-directory-actions">
                            <div className="student-row-actions">
                              <Link
                                className="student-icon-action"
                                href={`/college-admin/students/${student.id}`}
                                title="View student"
                              >
                                <AdminIcon name="view" size={17} />
                                <span>View</span>
                              </Link>
                              <Link
                                className="student-icon-action"
                                href={`/college-admin/students/${student.id}/edit`}
                                title="Edit student"
                              >
                                <AdminIcon name="edit" size={17} />
                                <span>Edit</span>
                              </Link>
                              <button
                                type="button"
                                className="student-status-action"
                                disabled={saving || deletingId !== null}
                                onClick={() => void toggleStatus(student)}
                              >
                                {student.is_active ? "Deactivate" : "Activate"}
                              </button>
                              <button type="button" className="student-status-action student-delete-action" disabled={saving || deletingId !== null} onClick={() => void deleteStudent(student)} aria-label={`Delete ${student.name || student.username}`}>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>
                                {deletingId === student.id ? "Deleting..." : "Delete"}
                              </button>
                            </div>
                          </td>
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
