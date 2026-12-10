"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";
import SearchableSelect from "@/components/common/SearchableSelect";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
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

interface Section {
  id: number;
  name: string;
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

export default function EditSectionPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [section, setSection] = useState<Section | null>(null);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [classId, setClassId] = useState("");
  const [name, setName] = useState("");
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
        const [sectionResponse, sessionsResponse, classesResponse] =
          await Promise.all([
            feedbackFetch(
              `${API_BASE}/api/academics/college-admin/sections/${params.id}/`,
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
          sectionResponse.status === 401 ||
          sessionsResponse.status === 401 ||
          classesResponse.status === 401
        ) {
          clearSession();
          router.replace("/college-admin/login");
          return;
        }

        const sectionResult = await sectionResponse.json();
        const sessionsResult = await sessionsResponse.json();
        const classesResult = await classesResponse.json();

        if (!sectionResponse.ok) {
          throw new Error(sectionResult?.detail || "Unable to load section.");
        }

        if (!sessionsResponse.ok) {
          throw new Error(
            sessionsResult?.detail || "Unable to load academic sessions."
          );
        }

        if (!classesResponse.ok) {
          throw new Error(classesResult?.detail || "Unable to load classes.");
        }

        const current = sectionResult.section as Section;

        if (isMounted) {
          setSection(current);
          setName(current.name);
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
        `${API_BASE}/api/academics/college-admin/sections/${params.id}/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name,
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
        setError(result?.detail || "Unable to update section.");
        return;
      }

      router.replace("/college-admin/sections");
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
              <button type="button" className="student-back-link mb-3" onClick={()=>router.push("/college-admin/sections")}><AdminIcon name="back" size={17}/> Back</button>
              <div className="student-page-kicker">ACADEMIC SETUP</div>
              <h1>Edit Section</h1>
              <p className="text-muted mb-0">
                Update section name and class.
              </p>
            </div></div>

            {error && <div className="alert alert-danger" role="alert">{error}</div>}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading section...
                </div>
              </div>
            ) : section ? (
              <form ref={feedbackFormRef} onSubmit={handleSubmit} className="student-form-shell">
                <div className="student-create-main"><section className="student-form-card student-form-section">
                  <div className="student-section-heading"><span><AdminIcon name="sections" size={18}/></span><div><h2>Section Information</h2><p>Review the class and section details.</p></div></div>
                    <div className="student-form-grid college-edit-grid">
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-sections-1">Academic Session <span className="student-required">*</span></label>
                        <SearchableSelect id="edit-sections-1" searchLabel="Search academic sessions"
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
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-sections-2">Class <span className="student-required">*</span></label>
                        <SearchableSelect id="edit-sections-2" name="class_id" searchLabel="Search classes"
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
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-section-name">Section Name <span className="student-required">*</span></label>
                        <label className="form-check mb-2"><input type="checkbox" className="form-check-input" checked={["DEFAULT", "NA", "N/A"].includes(name.toUpperCase())} onChange={event => setName(event.target.checked ? "DEFAULT" : "")} /> <span className="form-check-label">No Section / Default</span></label>
                        <input id="edit-section-name" name="name"
                          className="form-control"
                          value={name}
                          onChange={(event) => setName(event.target.value.toUpperCase())}
                          required
                        />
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
                            router.push("/college-admin/sections")
                          }
                        >
                          Cancel
                        </button>
                      </div></div>
                </div>
                <AccountSetupGuide title="Editing Guidance" items={["Use No Section / Default when a separate section is not needed.","Review the information before saving your changes."]}/>
              </form>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
