"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";
import SearchableSelect from "@/components/common/SearchableSelect";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";

import "../../../teacher/dashboard/dashboard.css";
import "../../students/students.css";
import AdminIcon from "@/components/college-admin/AdminIcon";
import { AccountSection, AccountSetupGuide } from "@/components/college-admin/AccountCreateFields";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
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

export default function CreateSubjectPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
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
        const [sessionsResponse, classesResponse] = await Promise.all([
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

        if (sessionsResponse.status === 401 || classesResponse.status === 401) {
          clearSession();
          router.replace("/college-admin/login");
          return;
        }

        const sessionsResult = await sessionsResponse.json();
        const classesResult = await classesResponse.json();

        if (!sessionsResponse.ok) {
          throw new Error(
            sessionsResult?.detail || "Unable to load academic sessions."
          );
        }

        if (!classesResponse.ok) {
          throw new Error(classesResult?.detail || "Unable to load classes.");
        }

        if (isMounted) {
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
  }, [clearSession, getToken, router]);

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
        `${API_BASE}/api/academics/college-admin/subjects/`,
        {
          method: "POST",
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
        setError(result?.detail || "Unable to save subject.");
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
    <div className="teacher-dashboard college-admin-students-ui student-create-redesign college-create-standard">
      <CollegeAdminSidebar />
      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={admin.organization || ""}
        />
        <div className="teacher-dashboard-content student-management-page">
          <div className="container-fluid">
            <div className="student-page-header"><div>
              <button type="button" className="student-back-link mb-3" onClick={()=>router.push("/college-admin/subjects")}><AdminIcon name="back" size={17}/> Back</button>
              <div className="student-page-kicker">ACADEMIC SETUP</div><h1>Add Subject</h1><p>Create a subject for a class.</p>
            </div></div>
            {error && <div className="alert alert-danger">{error}</div>}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading classes...
                </div>
              </div>
            ) : (
              <form ref={feedbackFormRef} onSubmit={handleSubmit} className="student-form-shell"><div className="student-create-main"><AccountSection title="Subject Information" description="Set up a subject for the selected class." icon="subjects"><div className="college-create-full"><div className="row g-3 college-create-fields">
                      <div className="col-md-6">
                        <label className="form-label" htmlFor="create-subjects-1">Academic Session <span className="student-required">*</span></label>
                        <SearchableSelect compactSearch id="create-subjects-1" searchLabel="Search academic sessions"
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
                        <label className="form-label" htmlFor="create-subjects-2">Class <span className="student-required">*</span></label>
                        <SearchableSelect compactSearch id="create-subjects-2" name="class_id" searchLabel="Search classes"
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
                        <label className="form-label" htmlFor="create-subjects-3">Subject Name <span className="student-required">*</span></label>
                        <input id="create-subjects-3" name="name"
                          className="form-control"
                          value={name}
                          onChange={(event) => setName(event.target.value)}
                          required
                        />
                      </div>
                      <div className="col-md-6">
                        <label className="form-label" htmlFor="create-subjects-4">Subject Code</label>
                        <input id="create-subjects-4" name="code"
                          className="form-control"
                          value={code}
                          onChange={(event) => setCode(event.target.value)}
                        />
                      </div>
                      <div className="col-12">
                        <div className="alert alert-light border mb-0">
                          <strong>Student assignment:</strong>{" "}
                          This subject will initially apply to all students in
                          the selected class. After saving, use{" "}
                          <strong>Manage Students</strong> on the Subjects page
                          to exclude students or make it an optional subject.
                        </div>
                      </div>
                      </div></div></AccountSection><div className="student-form-card student-account-create-footer"><div className="student-form-actions college-create-save-first">
                        <button
                          className="student-form-submit"
                          type="submit"
                          disabled={saving}
                        >
                          {saving ? "Saving..." : "Save Subject"}
                        </button>
                        <button
                          className="student-form-cancel"
                          type="button"
                          onClick={() =>
                            router.push("/college-admin/subjects")
                          }
                        >
                          Cancel
                        </button>
                      </div></div></div><AccountSetupGuide title="Setup Guidance" items={["Choose the academic session and class.","Enter the subject name and a code if needed.","Manage student access from the Subjects directory after saving."]}/></form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
