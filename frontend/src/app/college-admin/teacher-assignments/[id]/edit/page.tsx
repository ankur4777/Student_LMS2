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

interface TeacherAssignment {
  assignment_id: number;
  teacher_id: number;
  subject_id: number;
  section_id: number;
  class_id: number;
  academic_session_id: number;
  is_active: boolean;
}

interface Teacher {
  id: number;
  name: string;
  username: string;
}

interface AcademicSession {
  id: number;
  name: string;
}

interface ClassRoom {
  id: number;
  name: string;
  academic_session_id: number;
}

interface Section {
  id: number;
  name: string;
  class_id: number;
  academic_session_id: number;
}

interface Subject {
  id: number;
  name: string;
  code: string;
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

export default function EditTeacherAssignmentPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [assignment, setAssignment] =
    useState<TeacherAssignment | null>(null);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teacherId, setTeacherId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [sectionId, setSectionId] = useState("");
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

  const filteredSubjects = useMemo(
    () =>
      subjects.filter(
        (item) =>
          (!sessionId ||
            item.academic_session_id === Number(sessionId)) &&
          (!classId || item.class_id === Number(classId))
      ),
    [classId, subjects, sessionId]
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
        const [assignmentResponse, setupResponse] = await Promise.all([
          feedbackFetch(
            `${API_BASE}/api/accounts/college-admin/teacher-assignments/${params.id}/`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }, feedbackFormRef.current
          ),
          feedbackFetch(
            `${API_BASE}/api/accounts/college-admin/teacher-assignments/setup/`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }, feedbackFormRef.current
          ),
        ]);

        if (
          assignmentResponse.status === 401 ||
          setupResponse.status === 401
        ) {
          clearSession();
          router.replace("/college-admin/login");
          return;
        }

        const assignmentContentType =
          assignmentResponse.headers.get("content-type") || "";
        const setupContentType =
          setupResponse.headers.get("content-type") || "";

        if (
          !assignmentContentType.includes("application/json") ||
          !setupContentType.includes("application/json")
        ) {
          throw new Error(
            "Teacher assignment service is temporarily unavailable."
          );
        }

        const assignmentResult = await assignmentResponse.json();
        const setupResult = await setupResponse.json();

        if (!assignmentResponse.ok) {
          throw new Error(
            assignmentResult?.detail ||
              "Unable to load teacher assignment."
          );
        }

        if (!setupResponse.ok) {
          throw new Error(
            setupResult?.detail || "Unable to load setup data."
          );
        }

        const current =
          assignmentResult.assignment as TeacherAssignment;

        if (isMounted) {
          setAssignment(current);
          setTeachers(setupResult.teachers || []);
          setSessions(setupResult.academic_sessions || []);
          setClasses(setupResult.classes || []);
          setSections(setupResult.sections || []);
          setSubjects(setupResult.subjects || []);
          setTeacherId(String(current.teacher_id));
          setSessionId(String(current.academic_session_id));
          setClassId(String(current.class_id));
          setSubjectId(String(current.subject_id));
          setSectionId(String(current.section_id));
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
        `${API_BASE}/api/accounts/college-admin/teacher-assignments/${params.id}/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            teacher_id: teacherId,
            subject_id: subjectId,
            section_id: sectionId,
            is_active: isActive,
          }),
        }, feedbackFormRef.current
      );

      if (response.status === 401) {
        clearSession();
        router.replace("/college-admin/login");
        return;
      }

      const contentType = response.headers.get("content-type") || "";

      if (!contentType.includes("application/json")) {
        setError("Teacher assignment service is temporarily unavailable.");
        return;
      }

      const result = await response.json();
      if (!response.ok) {
        setError(result?.detail || "Unable to update teacher assignment.");
        return;
      }

      router.replace("/college-admin/teacher-assignments");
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
              <button type="button" className="student-back-link mb-3" onClick={()=>router.push("/college-admin/teacher-assignments")}><AdminIcon name="back" size={17}/> Back</button>
              <div className="student-page-kicker">ACADEMIC SETUP</div>
              <h1>Edit Teacher Assignment</h1>
              <p className="text-muted mb-0">
                Update teacher, subject, section, and status.
              </p>
            </div></div>
            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading teacher assignment...
                </div>
              </div>
            ) : assignment ? (
              <form ref={feedbackFormRef} onSubmit={handleSubmit} className="student-form-shell">
                <div className="student-create-main"><section className="student-form-card student-form-section">
                  <div className="student-section-heading"><span><AdminIcon name="assignments" size={18}/></span><div><h2>Assignment Information</h2><p>Review teacher allocation and status.</p></div></div>
                    <div className="student-form-grid college-edit-grid">
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-teacher-assignments-1">Teacher <span className="student-required">*</span></label>
                        <SearchableSelect id="edit-teacher-assignments-1" name="teacher_id" searchLabel="Search teachers" alwaysSearch
                          className="form-select"
                          value={teacherId}
                          onChange={(event) =>
                            setTeacherId(event.target.value)
                          }
                          required
                        >
                          <option value="">Select Teacher</option>
                          {teachers.map((teacher) => (
                            <option key={teacher.id} value={teacher.id}>
                              {teacher.name} ({teacher.username})
                            </option>
                          ))}
                        </SearchableSelect>
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-teacher-assignments-2">Academic Session <span className="student-required">*</span></label>
                        <SearchableSelect id="edit-teacher-assignments-2" searchLabel="Search academic sessions"
                          className="form-select"
                          value={sessionId}
                          onChange={(event) => {
                            setSessionId(event.target.value);
                            setClassId("");
                            setSubjectId("");
                            setSectionId("");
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
                        <label className="form-label" htmlFor="edit-teacher-assignments-3">Class <span className="student-required">*</span></label>
                        <SearchableSelect id="edit-teacher-assignments-3" searchLabel="Search classes"
                          className="form-select"
                          value={classId}
                          onChange={(event) => {
                            setClassId(event.target.value);
                            setSubjectId("");
                            setSectionId("");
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
                        <label className="form-label" htmlFor="edit-teacher-assignments-4">Subject <span className="student-required">*</span></label>
                        <SearchableSelect id="edit-teacher-assignments-4" name="subject_id" searchLabel="Search subjects"
                          className="form-select"
                          value={subjectId}
                          onChange={(event) =>
                            setSubjectId(event.target.value)
                          }
                          required
                        >
                          <option value="">Select Subject</option>
                          {filteredSubjects.map((subject) => (
                            <option key={subject.id} value={subject.id}>
                              {subject.name}
                              {subject.code ? ` (${subject.code})` : ""}
                            </option>
                          ))}
                        </SearchableSelect>
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-teacher-assignments-5">Section <span className="student-required">*</span></label>
                        <SearchableSelect id="edit-teacher-assignments-5" name="section_id" searchLabel="Search sections"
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
                            Active Assignment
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
                            router.push(
                              "/college-admin/teacher-assignments"
                            )
                          }
                        >
                          Cancel
                        </button>
                      </div></div>
                </div>
                <AccountSetupGuide title="Editing Guidance" items={["Check the teacher, session, class, subject and section.","Review the information before saving your changes."]}/>
              </form>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
