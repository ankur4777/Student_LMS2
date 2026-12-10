"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import { AccountSetupGuide } from "@/components/college-admin/AccountCreateFields";

import "../../../../teacher/dashboard/dashboard.css";
import "../../../students/students.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface AcademicSession {
  id: number;
  name: string;
  start_date: string;
  end_date: string;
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

export default function EditAcademicSessionPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [session, setSession] = useState<AcademicSession | null>(null);
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [isActive, setIsActive] = useState(false);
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

  useEffect(() => {
    let isMounted = true;

    const loadSession = async () => {
      const token = getToken();
      if (!token) {
        return;
      }

      try {
        const response = await feedbackFetch(
          `${API_BASE}/api/academics/college-admin/academic-sessions/${params.id}/`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }, feedbackFormRef.current
        );

        if (response.status === 401) {
          clearSession();
          router.replace("/college-admin/login");
          return;
        }

        const result = await response.json();
        if (!response.ok) {
          throw new Error(
            result?.detail || "Unable to load academic session."
          );
        }

        const current = result.academic_session as AcademicSession;

        if (isMounted) {
          setSession(current);
          setName(current.name);
          setStartDate(current.start_date);
          setEndDate(current.end_date);
          setIsActive(current.is_active);
        }
      } catch (err) {
        if (isMounted && err instanceof Error) {
          setError(err.message);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void loadSession();

    return () => {
      isMounted = false;
    };
  }, [clearSession, getToken, params.id, router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");

    const token = getToken();
    if (!token) {
      setSaving(false);
      return;
    }

    try {
      const response = await feedbackFetch(
        `${API_BASE}/api/academics/college-admin/academic-sessions/${params.id}/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name,
            start_date: startDate,
            end_date: endDate,
            is_active: isActive,
          }),
        }, feedbackFormRef.current
      );

      if (response.status === 401) {
        clearSession();
        router.replace("/college-admin/login");
        return;
      }

      const result = await response.json();
      if (!response.ok) {
        setError(result?.detail || "Unable to update academic session.");
        return;
      }

      router.replace("/college-admin/academic-sessions");
    } catch {
      setError("Unable to connect to the server.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="teacher-dashboard college-admin-students-ui student-create-redesign college-edit-redesign">
      <CollegeAdminSidebar />
      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={admin.organization || ""}
        />
        <div className="teacher-dashboard-content student-management-page">
          <div className="container-fluid">
            <div className="student-page-header"><div>
              <button type="button" className="student-back-link mb-3" onClick={()=>router.push("/college-admin/academic-sessions")}><AdminIcon name="back" size={17}/> Back</button>
              <div className="student-page-kicker">ACADEMIC SETUP</div>
              <h1>Edit Academic Session</h1>
              <p className="text-muted mb-0">
                Update academic session details and status.
              </p>
            </div></div>

            {error && <div className="alert alert-danger" role="alert">{error}</div>}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading academic session...
                </div>
              </div>
            ) : session ? (
              <form ref={feedbackFormRef} onSubmit={handleSubmit} className="student-form-shell">
                <div className="student-create-main"><section className="student-form-card student-form-section">
                  <div className="student-section-heading"><span><AdminIcon name="calendar" size={18}/></span><div><h2>Session Information</h2><p>Review the academic date range and activation status.</p></div></div>
                    <div className="student-form-grid college-edit-grid">
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-academic-sessions-1">Academic Session <span className="student-required">*</span></label>
                        <input id="edit-academic-sessions-1" name="name"
                          className="form-control"
                          value={name}
                          onChange={(event) => setName(event.target.value)}
                          required
                        />
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-academic-sessions-2">Start Date <span className="student-required">*</span></label>
                        <input id="edit-academic-sessions-2" name="start_date"
                          className="form-control"
                          type="date"
                          value={startDate}
                          onChange={(event) =>
                            setStartDate(event.target.value)
                          }
                          required
                        />
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-academic-sessions-3">End Date <span className="student-required">*</span></label>
                        <input id="edit-academic-sessions-3" name="end_date"
                          className="form-control"
                          type="date"
                          value={endDate}
                          onChange={(event) =>
                            setEndDate(event.target.value)
                          }
                          required
                        />
                      </div>
                      <div className="college-edit-full student-form-group">
                        <div className="college-edit-active college-edit-active-simple">
                          <input name="is_active"
                            id="is-active"
                            className="form-check-input college-edit-switch"
                            type="checkbox"
                            checked={isActive}
                            onChange={(event) =>
                              setIsActive(event.target.checked)
                            }
                          />
                          <label
                            className="form-check-label"
                            htmlFor="is-active"
                          >
                            Active Session
                          </label></div>
                      </div>
                      </div></section><div className="student-form-card student-account-create-footer"><div className="student-form-actions college-edit-save-first">
                        <button
                          className="student-form-submit"
                          type="submit"
                          disabled={saving}
                        >
                          {saving ? "Saving..." : "Save Changes"}
                        </button>
                        <button
                          className="student-form-cancel"
                          type="button"
                          onClick={() =>
                            router.push("/college-admin/academic-sessions")
                          }
                        >
                          Cancel
                        </button>
                      </div></div>
                </div>
                <AccountSetupGuide title="Editing Guidance" items={["Existing activation and expiry rules still apply.","Review the information before saving your changes."]}/>
              </form>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
