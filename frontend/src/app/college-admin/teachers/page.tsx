"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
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

interface TeacherProfile {
  employee_id: string;
  phone: string;
  qualification: string;
}

interface Teacher {
  id: number;
  name: string;
  username: string;
  email: string;
  is_active: boolean;
  profile: TeacherProfile | null;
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
  const value = (name || username || "T").trim();
  const parts = value.split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : value.slice(0, 2)).toUpperCase();
}

export default function CollegeAdminTeachersPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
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

  const fetchJson = useCallback(async (url: string, options: RequestInit = {}) => {
    const token = getToken();
    if (!token) throw new Error("Unauthorized");

    const response = await feedbackFetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
    }, feedbackFormRef.current);

    if (response.status === 401) {
      clearSession();
      router.replace("/college-admin/login");
      throw new Error("Unauthorized");
    }

    const result = await response.json();
    if (!response.ok) {
      throw new Error(result?.detail || "Unable to load teachers.");
    }
    return result;
  }, [clearSession, getToken, router]);

  const loadTeachers = useCallback(async (query = "") => {
    const url = new URL(`${API_BASE}/api/accounts/college-admin/teachers/`, window.location.origin);
    if (query.trim()) url.searchParams.set("search", query.trim());
    const result = await fetchJson(url.toString());
    setTeachers(result.teachers || []);
  }, [fetchJson]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        await loadTeachers("");
      } catch (err) {
        if (mounted && err instanceof Error && err.message !== "Unauthorized") setError(err.message);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void load();
    return () => { mounted = false; };
  }, [loadTeachers]);

  const visibleTeachers = useMemo(() => {
    if (statusFilter === "active") return teachers.filter((teacher) => teacher.is_active);
    if (statusFilter === "inactive") return teachers.filter((teacher) => !teacher.is_active);
    return teachers;
  }, [statusFilter, teachers]);

  const stats = useMemo(() => ({
    total: teachers.length,
    active: teachers.filter((teacher) => teacher.is_active).length,
    inactive: teachers.filter((teacher) => !teacher.is_active).length,
  }), [teachers]);

  const handleSearch = async (event?: FormEvent) => {
    event?.preventDefault();
    try {
      setError("");
      setLoading(true);
      await loadTeachers(search);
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
      await loadTeachers("");
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const toggleStatus = async (teacher: Teacher) => {
    try {
      setSaving(true);
      setError("");
      await fetchJson(`${API_BASE}/api/accounts/college-admin/teachers/${teacher.id}/`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_active: !teacher.is_active }),
      });
      await loadTeachers(search);
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="teacher-dashboard college-admin-students-ui student-directory-redesign account-directory-six teacher-directory-redesign">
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
                <div className="student-page-kicker">FACULTY MANAGEMENT</div>
                <h1>Teachers</h1>
                <p>Manage faculty accounts, professional profiles, assignments and account status.</p>
              </div>
              <Link className="student-primary-action" href="/college-admin/teachers/create">
                <AdminIcon name="add" size={18} />
                <span>Add Teacher</span>
              </Link>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            <div className="student-summary-grid">
              <div className="student-summary-card">
                <span className="student-summary-icon"><AdminIcon name="teachers" size={20} /></span>
                <div><small>Teachers shown</small><strong>{stats.total}</strong></div>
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
                    aria-label="Search teachers"
                    placeholder="Search by name, username, or email"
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
                  <AdminIcon name="teachers" size={22}/>
                  <h2>Faculty Directory</h2>
                  <span className="student-directory-count" role="status">{visibleTeachers.length} {visibleTeachers.length === 1 ? "Teacher" : "Teachers"}</span>
                </div>
              </div>

              {loading ? (
                <div className="student-state-panel">Loading teachers...</div>
              ) : visibleTeachers.length === 0 ? (
                <div className="student-empty-state">
                  <span><AdminIcon name="teachers" size={28} /></span>
                  <h3>No Teachers Found</h3>
                  <p>Try another search or add a new teacher account.</p>
                  <Link href="/college-admin/teachers/create">Add Teacher</Link>
                </div>
              ) : (
                <div className="student-directory-wrap">
                  <table className="table student-directory-table align-middle mb-0" role="table" aria-label="Faculty directory">
                    <thead role="rowgroup">
                      <tr role="row">
                        {["Teacher","Username","Contact","Qualification","Status","Actions"].map(label=><th key={label} scope="col" role="columnheader">{label}</th>)}
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {visibleTeachers.map((teacher) => (
                        <tr key={teacher.id} role="row">
                          <td role="cell" className="student-directory-person">
                            <div className="student-person-cell">
                              <span className="student-avatar">{initials(teacher.name, teacher.username)}</span>
                              <div>
                                <strong>
                                  <Link
                                    className="lms-entity-link"
                                    href={`/college-admin/teachers/${teacher.id}`}
                                    title="Open teacher details"
                                  >
                                    {teacher.name || teacher.username}
                                  </Link>
                                </strong>
                                <small>
                                  Employee ID{" "}
                                  {teacher.profile?.employee_id ? (
                                    <Link
                                      className="lms-entity-link lms-entity-link-muted"
                                      href={`/college-admin/teachers/${teacher.id}`}
                                    >
                                      {teacher.profile.employee_id}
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
                              href={`/college-admin/teachers/${teacher.id}`}
                              title="Open teacher details"
                            >
                              @{teacher.username}
                            </Link>
                          </td>
                          <td role="cell" className="student-directory-contact">
                            <div className="student-contact-cell">
                              <span className="student-contact-line"><AdminIcon name="mail" size={14}/><span aria-label="Email">{teacher.email || "—"}</span></span>
                              <span className="student-contact-line"><AdminIcon name="phone" size={14}/><span aria-label="Phone">{teacher.profile?.phone || "—"}</span></span>
                            </div>
                          </td>
                          <td role="cell" className="account-directory-extra">
                            <span className="student-directory-mobile-label" aria-hidden="true">Qualification</span>
                            <span>{teacher.profile?.qualification || "-"}</span>
                          </td>
                          <td role="cell" className="student-directory-status">
                            <span className={`student-status-pill ${teacher.is_active ? "active" : "inactive"}`}>
                              <i />{teacher.is_active ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td role="cell" className="student-directory-actions">
                            <div className="student-row-actions">
                              <Link
                                className="student-icon-action"
                                href={`/college-admin/teachers/${teacher.id}`}
                                title="View teacher"
                              >
                                <AdminIcon name="view" size={17} />
                                <span>View</span>
                              </Link>
                              <Link
                                className="student-icon-action"
                                href={`/college-admin/teachers/${teacher.id}/edit`}
                                title="Edit teacher"
                              >
                                <AdminIcon name="edit" size={17} />
                                <span>Edit</span>
                              </Link>
                              <button
                                type="button"
                                className="student-status-action"
                                disabled={saving}
                                onClick={() => void toggleStatus(teacher)}
                              >
                                {teacher.is_active ? "Deactivate" : "Activate"}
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
