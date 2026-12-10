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

interface Enrollment {
  enrollment_id: number;
  academic_session_id: number;
  class_id: number;
  section_id: number;
  student_name: string;
  username: string;
  roll_number: string;
  classroom_name: string;
  section_name: string;
  academic_session: string;
  is_active: boolean;
}

interface AcademicSession {
  id: number;
  name: string;
}

interface ClassRoom {
  id: number;
  name: string;
  academic_session_id: number;
  roll_number_prefix: string;
  roll_number_digits: number;
  roll_number_start: number;
  next_roll_number: string;
}

interface Section {
  id: number;
  name: string;
  class_id: number;
  academic_session_id: number;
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

export default function EditEnrollmentPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const params = useParams<{ id: string }>();

  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [sessionId, setSessionId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [isActive, setIsActive] = useState(true);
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

  const filteredSections = useMemo(
    () =>
      sections.filter(
        (item) =>
          (!sessionId ||
            item.academic_session_id === Number(sessionId)) &&
          (!classId || item.class_id === Number(classId))
      ),
    [classId, sections, sessionId]
  );

  useEffect(() => {
    let isMounted = true;

    const load = async () => {
      const token = getToken();
      if (!token) {
        return;
      }
      try {
        const [enrollmentResponse, setupResponse] = await Promise.all([
          feedbackFetch(
            `${API_BASE}/api/accounts/college-admin/enrollments/${params.id}/`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }, feedbackFormRef.current
          ),
          feedbackFetch(
            `${API_BASE}/api/accounts/college-admin/enrollments/setup/`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }, feedbackFormRef.current
          ),
        ]);

        if (
          enrollmentResponse.status === 401 ||
          setupResponse.status === 401
        ) {
          clearSession();
          router.replace("/college-admin/login");
          return;
        }

        const enrollmentResult = await enrollmentResponse.json();
        const setupResult = await setupResponse.json();

        if (!enrollmentResponse.ok) {
          throw new Error(
            enrollmentResult?.detail || "Unable to load enrollment."
          );
        }

        if (!setupResponse.ok) {
          throw new Error(
            setupResult?.detail || "Unable to load setup data."
          );
        }

        const current = enrollmentResult.enrollment as Enrollment;

        if (isMounted) {
          setEnrollment(current);
          setRollNumber(current.roll_number || "");
          setIsActive(current.is_active);
          setSessions(setupResult.academic_sessions || []);
          setClasses(setupResult.classes || []);
          setSections(setupResult.sections || []);
          setSessionId(String(current.academic_session_id));
          setClassId(String(current.class_id));
          setSectionId(String(current.section_id));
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
        `${API_BASE}/api/accounts/college-admin/enrollments/${params.id}/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            section_id: sectionId,
            roll_number: rollNumber,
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
        setError(result?.detail || "Unable to update enrollment.");
        return;
      }
      router.replace("/college-admin/enrollments");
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
              <button type="button" className="student-back-link mb-3" onClick={()=>router.push("/college-admin/enrollments")}><AdminIcon name="back" size={17}/> Back</button>
              <div className="student-page-kicker">ACADEMIC SETUP</div>
              <h1>Edit Enrollment</h1>
              <p className="text-muted mb-0">
                Update class, section, roll number, and status.
              </p>
            </div></div>
            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading enrollment...
                </div>
              </div>
            ) : enrollment ? (
              <form ref={feedbackFormRef} onSubmit={handleSubmit} className="student-form-shell">
                <div className="student-create-main"><section className="student-form-card student-form-section">
                  <div className="student-section-heading"><span><AdminIcon name="enrollments" size={18}/></span><div><h2>Enrollment Information</h2><p>Review academic placement and roll number.</p></div></div>
                    <div className="student-form-grid college-edit-grid">
                      <div className="student-form-group">
                        <div className="text-muted small">Student</div>
                        <div className="fw-semibold">
                          {enrollment.student_name} ({enrollment.username})
                        </div>
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-enrollments-1">Academic Session <span className="student-required">*</span></label>
                        <SearchableSelect id="edit-enrollments-1" searchLabel="Search academic sessions"
                          className="form-select"
                          value={sessionId}
                          onChange={(event) => {
                            setSessionId(event.target.value);
                            setClassId("");
                            setSectionId("");
                            setRollNumber("");
                          }}
                          required
                        >
                          <option value="">Select Session</option>
                          {sessions.map((session) => (
                            <option key={session.id} value={session.id}>
                              {session.name}
                            </option>
                          ))}
                        </SearchableSelect>
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-enrollments-2">Class <span className="student-required">*</span></label>
                        <SearchableSelect id="edit-enrollments-2" searchLabel="Search classes"
                          className="form-select"
                          value={classId}
                          onChange={(event) => {
                            const nextClassId = event.target.value;
                            setClassId(nextClassId);
                            setSectionId("");

                            const selectedClass = classes.find(
                              (item) => item.id === Number(nextClassId)
                            );

                            setRollNumber(
                              selectedClass?.next_roll_number || ""
                            );
                          }}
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
                        <label className="form-label" htmlFor="edit-enrollments-3">Section <span className="student-required">*</span></label>
                        <SearchableSelect id="edit-enrollments-3" name="section_id" searchLabel="Search sections"
                          className="form-select"
                          value={sectionId}
                          onChange={(event) =>
                            setSectionId(event.target.value)
                          }
                          required
                        >
                          <option value="">Select Section</option>
                          {filteredSections.map((section) => (
                            <option key={section.id} value={section.id}>
                              {section.name}
                            </option>
                          ))}
                        </SearchableSelect>
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-enrollments-4">Roll Number</label>
                        <input id="edit-enrollments-4" name="roll_number"
                          className="form-control"
                          value={rollNumber}
                          onChange={(event) =>
                            setRollNumber(event.target.value)
                          }
                        />
                        <div className="form-text">
                          The class-based roll number is suggested automatically and remains editable.
                        </div>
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
                            Active Enrollment
                          </label></div>
                      </div>
                      </div></section><div className="student-form-card student-account-create-footer"><div className="student-form-actions college-edit-save-first">
                        <button
                          type="submit"
                          className="student-form-submit"
                          disabled={saving}
                        >
                          {saving ? "Saving..." : "Save Changes"}
                        </button>
                        <button
                          type="button"
                          className="student-form-cancel"
                          onClick={() =>
                            router.push("/college-admin/enrollments")
                          }
                        >
                          Cancel
                        </button>
                      </div></div>
                </div>
                <AccountSetupGuide title="Editing Guidance" items={["Select the session, class and section in order.","Review the information before saving your changes."]}/>
              </form>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
