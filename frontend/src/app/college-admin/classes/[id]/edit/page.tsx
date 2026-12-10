"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import ClassStudentRoster from "@/components/college-admin/ClassStudentRoster";
import { AccountSetupGuide } from "@/components/college-admin/AccountCreateFields";

import "../../../../teacher/dashboard/dashboard.css";
import "../../../students/students.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface ClassRoom {
  id: number;
  name: string;
  academic_session_id: number;
  academic_session: string;
  roll_number_prefix: string;
  roll_number_digits: number;
  roll_number_start: number;
}

interface AcademicSession {
  id: number;
  name: string;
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

export default function EditClassPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [classroom, setClassroom] = useState<ClassRoom | null>(null);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [name, setName] = useState("");
  const [academicSessionId, setAcademicSessionId] = useState("");
  const [rollNumberPrefix, setRollNumberPrefix] = useState("");
  const [rollNumberDigits, setRollNumberDigits] = useState("4");
  const [rollNumberStart, setRollNumberStart] = useState("1");
  const [prefixOptions, setPrefixOptions] = useState<string[]>([]);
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

    const load = async () => {
      const token = getToken();
      if (!token) {
        return;
      }

      try {
        const [classResponse, sessionsResponse, classesResponse] =
          await Promise.all([
            feedbackFetch(
              `${API_BASE}/api/academics/college-admin/classes/${params.id}/`,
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
          classResponse.status === 401 ||
          sessionsResponse.status === 401 ||
          classesResponse.status === 401
        ) {
          clearSession();
          router.replace("/college-admin/login");
          return;
        }

        const classResult = await classResponse.json();
        const sessionsResult = await sessionsResponse.json();
        const classesResult = await classesResponse.json();

        if (!classResponse.ok) {
          throw new Error(classResult?.detail || "Unable to load class.");
        }

        if (!sessionsResponse.ok) {
          throw new Error(
            sessionsResult?.detail || "Unable to load academic sessions."
          );
        }

        if (!classesResponse.ok) {
          throw new Error(
            classesResult?.detail || "Unable to load roll number settings."
          );
        }

        const current = classResult.class as ClassRoom;

        if (isMounted) {
          setClassroom(current);
          setName(current.name);
          setAcademicSessionId(String(current.academic_session_id));
          setRollNumberPrefix(current.roll_number_prefix || "");
          setRollNumberDigits(String(current.roll_number_digits || 4));
          setRollNumberStart(String(current.roll_number_start || 1));
          setPrefixOptions(classesResult.roll_number_prefixes || []);
          setSessions(sessionsResult.academic_sessions || []);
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
        `${API_BASE}/api/academics/college-admin/classes/${params.id}/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name,
            academic_session_id: academicSessionId,
            roll_number_prefix: rollNumberPrefix,
            roll_number_digits: Number(rollNumberDigits),
            roll_number_start: Number(rollNumberStart),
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
        setError(result?.detail || "Unable to update class.");
        return;
      }

      router.replace("/college-admin/classes");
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
              <button type="button" className="student-back-link mb-3" onClick={()=>router.push("/college-admin/classes")}><AdminIcon name="back" size={17}/> Back</button>
              <div className="student-page-kicker">ACADEMIC SETUP</div>
              <h1>{classroom ? classroom.name : "Class Details"}</h1>
              <p className="text-muted mb-0">
                View assigned students and manage class, academic session, and roll number settings.
              </p>
            </div></div>

            {error && <div className="alert alert-danger" role="alert">{error}</div>}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading class...
                </div>
              </div>
            ) : classroom ? (
              <>
              <ClassStudentRoster key={classroom.id} classId={classroom.id} className={classroom.name} academicSession={classroom.academic_session}/>
              <form ref={feedbackFormRef} onSubmit={handleSubmit} className="student-form-shell">
                <div className="student-create-main"><section className="student-form-card student-form-section">
                  <div className="student-section-heading"><span><AdminIcon name="classes" size={18}/></span><div><h2>Class Information</h2><p>Review the class and roll number configuration.</p></div></div>
                    <div className="student-form-grid college-edit-grid">
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-classes-1">Class <span className="student-required">*</span></label>
                        <input id="edit-classes-1" name="name"
                          className="form-control"
                          value={name}
                          onChange={(event) => setName(event.target.value)}
                          required
                        />
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-classes-2">Academic Session <span className="student-required">*</span></label>
                        <select id="edit-classes-2" name="academic_session_id"
                          className="form-select"
                          value={academicSessionId}
                          onChange={(event) =>
                            setAcademicSessionId(event.target.value)
                          }
                          required
                        >
                          <option value="">Select Academic Session</option>
                          {sessions.map((session) => (
                            <option key={session.id} value={session.id}>
                              {session.name}
                              {session.is_active ? " (Active)" : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-classes-3">Roll Number Prefix <span className="student-required">*</span></label>
                        <input id="edit-classes-3" name="roll_number_prefix"
                          className="form-control"
                          list="roll-prefix-options"
                          value={rollNumberPrefix}
                          onChange={(event) =>
                            setRollNumberPrefix(
                              event.target.value.toUpperCase()
                            )
                          }
                          maxLength={20}
                          required
                        />
                        <datalist id="roll-prefix-options">
                          {prefixOptions.map((prefix) => (
                            <option key={prefix} value={prefix} />
                          ))}
                        </datalist>
                        <div className="form-text">
                          Select an existing prefix or type a new one for this class.
                        </div>
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-classes-4">Number Digits <span className="student-required">*</span></label>
                        <input id="edit-classes-4" name="roll_number_digits"
                          className="form-control"
                          type="number"
                          min="1"
                          max="10"
                          value={rollNumberDigits}
                          onChange={(event) =>
                            setRollNumberDigits(event.target.value)
                          }
                          required
                        />
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-classes-5">Starting Number <span className="student-required">*</span></label>
                        <input id="edit-classes-5" name="roll_number_start"
                          className="form-control"
                          type="number"
                          min="1"
                          value={rollNumberStart}
                          onChange={(event) =>
                            setRollNumberStart(event.target.value)
                          }
                          required
                        />
                      </div>
                      <div className="college-edit-full student-form-group">
                        <div className="alert alert-light border mb-0">
                          Roll number preview:{" "}
                          <strong>
                            {rollNumberPrefix || "ROLL"}-
                            {String(
                              Math.max(1, Number(rollNumberStart) || 1)
                            ).padStart(
                              Math.max(
                                1,
                                Math.min(
                                  10,
                                  Number(rollNumberDigits) || 4
                                )
                              ),
                              "0"
                            )}
                          </strong>
                        </div>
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
                          onClick={() => router.push("/college-admin/classes")}
                        >
                          Cancel
                        </button>
                      </div></div>
                </div>
                <AccountSetupGuide title="Editing Guidance" items={["Check the academic session and roll number settings.","Review the information before saving your changes."]}/>
              </form>
              </>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
