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

interface Student {
  id: number;
  name: string;
  username: string;
  admission_number?: string;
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

export default function CreateEnrollmentPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);

  const [students, setStudents] = useState<Student[]>([]);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [sections, setSections] = useState<Section[]>([]);

  const [studentId, setStudentId] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [rollNumber, setRollNumber] = useState("");
  const [rollNumberManuallyEdited, setRollNumberManuallyEdited] = useState(false);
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

    const loadSetup = async () => {
      const token = getToken();
      if (!token) {
        return;
      }
      try {
        const initialStudentId = new URLSearchParams(
          window.location.search
        ).get("student_id");
        const response = await feedbackFetch(
          `${API_BASE}/api/accounts/college-admin/enrollments/setup/`,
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
          throw new Error(result?.detail || "Unable to load setup data.");
        }
        if (isMounted) {
          setStudents(result.students || []);
          setSessions(result.academic_sessions || []);
          setClasses(result.classes || []);
          setSections(result.sections || []);
          setStudentId(initialStudentId || "");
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

    void loadSetup();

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
        `${API_BASE}/api/accounts/college-admin/enrollments/`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            student_id: studentId,
            section_id: sectionId,
            roll_number: rollNumber,
            roll_number_auto: !rollNumberManuallyEdited,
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
        setError(result?.detail || "Unable to save enrollment.");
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
              <button type="button" className="student-back-link mb-3" onClick={()=>router.push("/college-admin/enrollments")}><AdminIcon name="back" size={17}/> Back</button>
              <div className="student-page-kicker">ACADEMIC SETUP</div><h1>Enroll Student</h1><p>Assign a student to a class and section.</p>
            </div></div>
            {error && <div className="alert alert-danger">{error}</div>}
            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading enrollment setup...
                </div>
              </div>
            ) : (
              <form ref={feedbackFormRef} onSubmit={handleSubmit} className="student-form-shell"><div className="student-create-main"><AccountSection title="Enrollment Information" description="Choose a student and their academic placement." icon="enrollments"><div className="college-create-full"><div className="row g-3 college-create-fields">
                      <div className="col-md-6">
                        <label className="form-label" htmlFor="create-enrollments-1">Student <span className="student-required">*</span></label>
                        <SearchableSelect compactSearch id="create-enrollments-1" name="student_id" searchLabel="Search students by name, username or admission number" alwaysSearch
                          className="form-select"
                          value={studentId}
                          onChange={(event) =>
                            setStudentId(event.target.value)
                          }
                          required
                        >
                          <option value="">Select Student</option>
                          {students.map((student) => (
                            <option key={student.id} value={student.id}>
                              {student.name} ({student.username}){student.admission_number ? ` · ${student.admission_number}` : ""}
                            </option>
                          ))}
                        </SearchableSelect>
                      </div>
                      <div className="col-md-6">
                        <label className="form-label" htmlFor="create-enrollments-2">Academic Session <span className="student-required">*</span></label>
                        <SearchableSelect compactSearch id="create-enrollments-2" searchLabel="Search academic sessions"
                          className="form-select"
                          value={sessionId}
                          onChange={(event) => {
                            const nextSessionId = event.target.value;
                            setSessionId(nextSessionId);
                            setClassId("");
                            setSectionId("");

                            setRollNumber("");
                            setRollNumberManuallyEdited(false);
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
                      <div className="col-md-6">
                        <label className="form-label" htmlFor="create-enrollments-3">Class <span className="student-required">*</span></label>
                        <SearchableSelect compactSearch id="create-enrollments-3" searchLabel="Search classes"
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
                            setRollNumberManuallyEdited(false);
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
                      <div className="col-md-6">
                        <label className="form-label" htmlFor="create-enrollments-4">Section <span className="student-required">*</span></label>
                        <SearchableSelect compactSearch id="create-enrollments-4" name="section_id" searchLabel="Search sections"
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
                      <div className="col-md-6">
                        <label className="form-label" htmlFor="create-enrollments-5">Roll Number <span className="student-required">*</span></label>
                        <input id="create-enrollments-5" name="roll_number"
                          className="form-control"
                          value={rollNumber}
                          onChange={(event) => {
                            setRollNumber(event.target.value);
                            setRollNumberManuallyEdited(true);
                          }}
                          required
                        />
                        <div className="form-text">
                          Auto generated from the selected class prefix and class sequence. You can edit it before saving.
                        </div>
                      </div>
                      </div></div></AccountSection><div className="student-form-card student-account-create-footer"><div className="student-form-actions college-create-save-first">
                        <button
                          className="student-form-submit"
                          type="submit"
                          disabled={saving}
                        >
                          {saving ? "Saving..." : "Save Enrollment"}
                        </button>
                        <button
                          className="student-form-cancel"
                          type="button"
                          onClick={() =>
                            router.push("/college-admin/enrollments")
                          }
                        >
                          Cancel
                        </button>
                      </div></div></div><AccountSetupGuide title="Setup Guidance" items={["Select the student, session, class and section.","Review the automatically suggested roll number; you can edit it before saving."]}/></form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
