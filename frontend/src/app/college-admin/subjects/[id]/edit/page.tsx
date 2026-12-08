"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";
import SearchableSelect from "@/components/common/SearchableSelect";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";

import "../../../../teacher/dashboard/dashboard.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface Subject {
  id: number;
  name: string;
  code: string;
  class_id: number;
  class_name: string;
  academic_session_id: number;
  academic_session: string;
}

interface AcademicSession {
  id: number;
  name: string;
  is_active: boolean;
}

interface ClassRoom {
  id: number;
  name: string;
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

export default function EditSubjectPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [classId, setClassId] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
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

  const filteredClasses = useMemo(
    () =>
      classes.filter(
        (item) =>
          !sessionId ||
          item.academic_session_id === Number(sessionId)
      ),
    [classes, sessionId]
  );

  useEffect(() => {
    let isMounted = true;

    const load = async () => {
      const token = getToken();
      if (!token) {
        return;
      }

      try {
        const [subjectResponse, sessionsResponse, classesResponse] =
          await Promise.all([
            feedbackFetch(
              `${API_BASE}/api/academics/college-admin/subjects/${params.id}/`,
              {
                headers: {
                  Authorization: `Bearer ${token}`,
                },
              }, feedbackFormRef.current
            ),
            feedbackFetch(
              `${API_BASE}/api/academics/college-admin/academic-sessions/`,
              {
                headers: {
                  Authorization: `Bearer ${token}`,
                },
              }, feedbackFormRef.current
            ),
            feedbackFetch(
              `${API_BASE}/api/academics/college-admin/classes/`,
              {
                headers: {
                  Authorization: `Bearer ${token}`,
                },
              }, feedbackFormRef.current
            ),
          ]);

        if (
          subjectResponse.status === 401 ||
          sessionsResponse.status === 401 ||
          classesResponse.status === 401
        ) {
          clearSession();
          router.replace("/college-admin/login");
          return;
        }

        const subjectResult = await subjectResponse.json();
        const sessionsResult = await sessionsResponse.json();
        const classesResult = await classesResponse.json();

        if (!subjectResponse.ok) {
          throw new Error(subjectResult?.detail || "Unable to load subject.");
        }

        if (!sessionsResponse.ok) {
          throw new Error(
            sessionsResult?.detail || "Unable to load academic sessions."
          );
        }

        if (!classesResponse.ok) {
          throw new Error(classesResult?.detail || "Unable to load classes.");
        }

        const current = subjectResult.subject as Subject;

        if (isMounted) {
          setSubject(current);
          setName(current.name);
          setCode(current.code || "");
          setSessionId(String(current.academic_session_id));
          setClassId(String(current.class_id));
          setSessions(sessionsResult.academic_sessions || []);
          setClasses(classesResult.classes || []);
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

    void load();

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
        `${API_BASE}/api/academics/college-admin/subjects/${params.id}/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name,
            code,
            class_id: classId,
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
        setError(result?.detail || "Unable to update subject.");
        return;
      }

      router.replace("/college-admin/subjects");
    } catch {
      setError("Unable to connect to the server.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="teacher-dashboard">
      <CollegeAdminSidebar />
      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={admin.organization || ""}
        />
        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <div className="mb-4">
              <h2 className="fw-bold mb-1">Edit Subject</h2>
              <p className="text-muted mb-0">
                Update subject details and class.
              </p>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading subject...
                </div>
              </div>
            ) : subject ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body p-4">
                  <form ref={feedbackFormRef} onSubmit={handleSubmit}>
                    <div className="row g-3">
                      <div className="col-md-6">
                        <label className="form-label">Academic Session</label>
                        <SearchableSelect searchLabel="Search academic sessions"
                          className="form-select"
                          value={sessionId}
                          onChange={(event) => {
                            setSessionId(event.target.value);
                            setClassId("");
                          }}
                          required
                        >
                          <option value="">Select Academic Session</option>
                          {sessions.map((session) => (
                            <option key={session.id} value={session.id}>
                              {session.name}
                              {session.is_active ? " (Active)" : ""}
                            </option>
                          ))}
                        </SearchableSelect>
                      </div>
                      <div className="col-md-6">
                        <label className="form-label">Class</label>
                        <SearchableSelect name="class_id" searchLabel="Search classes"
                          className="form-select"
                          value={classId}
                          onChange={(event) =>
                            setClassId(event.target.value)
                          }
                          required
                        >
                          <option value="">Select Class</option>
                          {filteredClasses.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </SearchableSelect>
                      </div>
                      <div className="col-md-6">
                        <label className="form-label">Subject Name</label>
                        <input name="name"
                          className="form-control"
                          value={name}
                          onChange={(event) => setName(event.target.value)}
                          required
                        />
                      </div>
                      <div className="col-md-6">
                        <label className="form-label">Subject Code</label>
                        <input name="code"
                          className="form-control"
                          value={code}
                          onChange={(event) => setCode(event.target.value)}
                        />
                      </div>
                      <div className="col-12 d-flex gap-2">
                        <button
                          className="btn btn-primary"
                          type="submit"
                          disabled={saving}
                        >
                          {saving ? "Saving..." : "Save Changes"}
                        </button>
                        <button
                          className="btn btn-outline-secondary"
                          type="button"
                          onClick={() =>
                            router.push("/college-admin/subjects")
                          }
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
