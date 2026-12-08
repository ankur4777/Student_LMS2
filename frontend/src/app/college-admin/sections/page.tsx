"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";

import "../../teacher/dashboard/dashboard.css";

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

  const loadSections = useCallback(async (query = search) => {
    const url = new URL(
      `${API_BASE}/api/academics/college-admin/sections/`
    );

    if (query.trim()) {
      url.searchParams.set("search", query.trim());
    }

    const result = await fetchJson(url.toString());
    setSections(result.sections || []);
  }, [fetchJson, search]);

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
                <h2 className="fw-bold mb-1">Sections</h2>
                <p className="text-muted mb-0">
                  Manage class sections for your institution.
                </p>
              </div>
              <Link
                className="btn btn-primary"
                href="/college-admin/sections/create"
              >
                Add Section
              </Link>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            <div className="card border-0 shadow-sm mb-4">
              <div className="card-body p-4">
                <div className="row g-2">
                  <div className="col-md-10">
                    <input
                      className="form-control"
                      placeholder="Search section, class or session"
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
                </div>
              </div>
            </div>

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading sections...
                </div>
              </div>
            ) : error ? null : sections.length === 0 ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center">
                  <h5 className="fw-bold">No Sections</h5>
                  <p className="text-muted mb-0">
                    Sections will appear here.
                  </p>
                </div>
              </div>
            ) : (
              <div className="card border-0 shadow-sm">
                <div className="table-responsive">
                  <table className="table align-middle mb-0">
                    <thead>
                      <tr>
                        <th>Section</th>
                        <th>Class</th>
                        <th>Academic Session</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sections.map((section) => (
                        <tr key={section.id}>
                          <td className="fw-semibold">{section.is_default ? "Default (no section)" : section.name}</td>
                          <td>{section.class_name}</td>
                          <td>{section.academic_session}</td>
                          <td>
                            <div className="d-flex gap-2 flex-wrap">
                              <Link
                                className="btn btn-outline-primary btn-sm"
                                href={`/college-admin/sections/${section.id}/edit`}
                              >
                                Edit
                              </Link>
                              <button
                                type="button"
                                className="btn btn-outline-danger btn-sm"
                                disabled={deletingId === section.id}
                                onClick={() => handleRemove(section)}
                              >
                                {deletingId === section.id
                                  ? "Removing..."
                                  : "Remove"}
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
