"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, useCallback, useEffect, useState } from "react";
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

interface RollNumberDefaults {
  prefix: string;
  digits: number;
  start: number;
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

export default function CreateClassPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [name, setName] = useState("");
  const [academicSessionId, setAcademicSessionId] = useState("");
  const [rollNumberPrefix, setRollNumberPrefix] = useState("");
  const [rollNumberDigits, setRollNumberDigits] = useState("4");
  const [rollNumberStart, setRollNumberStart] = useState("1");
  const [prefixOptions, setPrefixOptions] = useState<string[]>([]);
  const [sections, setSections] = useState([""]);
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

    const loadSessions = async () => {
      const token = getToken();
      if (!token) {
        return;
      }

      try {
        const [sessionsResponse, classesResponse] =
          await Promise.all([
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
          sessionsResponse.status === 401 ||
          classesResponse.status === 401
        ) {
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
          throw new Error(
            classesResult?.detail || "Unable to load roll number settings."
          );
        }

        if (isMounted) {
          const defaults = (
            classesResult.roll_number_defaults || {}
          ) as Partial<RollNumberDefaults>;

          setSessions(sessionsResult.academic_sessions || []);
          setPrefixOptions(classesResult.roll_number_prefixes || []);
          setRollNumberPrefix(defaults.prefix || "");
          setRollNumberDigits(String(defaults.digits || 4));
          setRollNumberStart(String(defaults.start || 1));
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

    void loadSessions();

    return () => {
      isMounted = false;
    };
  }, [clearSession, getToken, router]);

  const addSection = () => {
    setSections((current) => [...current, ""]);
  };

  const updateSection = (index: number, value: string) => {
    setSections((current) =>
      current.map((section, sectionIndex) =>
        sectionIndex === index ? value : section
      )
    );
  };

  const removeSection = (index: number) => {
    setSections((current) => {
      if (current.length === 1) {
        return current;
      }

      return current.filter((_, sectionIndex) => sectionIndex !== index);
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");

    const sectionNames = sections
      .map((section) => section.trim())
      .filter(Boolean);

    if (sectionNames.length === 0) {
      setError("Add at least one section for this class.");
      setSaving(false);
      return;
    }

    const token = getToken();
    if (!token) {
      setSaving(false);
      return;
    }

    try {
      const response = await feedbackFetch(
        `${API_BASE}/api/academics/college-admin/classes/`,
        {
          method: "POST",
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
            sections: sectionNames,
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
        setError(result?.detail || "Unable to save class.");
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
              <button type="button" className="student-back-link mb-3" onClick={()=>router.push("/college-admin/classes")}><AdminIcon name="back" size={17}/> Back</button>
              <div className="student-page-kicker">ACADEMIC SETUP</div><h1>Add Class</h1><p>Create a class, its sections, and roll number settings in one step.</p>
            </div></div>
            {error && <div className="alert alert-danger">{error}</div>}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading academic sessions...
                </div>
              </div>
            ) : (
              <form ref={feedbackFormRef} onSubmit={handleSubmit} className="student-form-shell"><div className="student-create-main"><AccountSection title="Class Information" description="Enter the class name and academic session." icon="classes"><div className="college-create-full"><div className="row g-3 college-create-fields">
                      <div className="col-md-6">
                        <label className="form-label" htmlFor="create-classes-1">Class <span className="student-required">*</span></label>
                        <input id="create-classes-1" name="name"
                          className="form-control"
                          value={name}
                          onChange={(event) => setName(event.target.value)}
                          required
                        />
                      </div>
                      <div className="col-md-6">
                        <label className="form-label" htmlFor="create-classes-2">Academic Session <span className="student-required">*</span></label>
                        <select id="create-classes-2" name="academic_session_id"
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
                      </div></div></AccountSection><AccountSection title="Roll Number Settings" description="Configure the numbering sequence and preview." icon="enrollments"><div className="college-create-full"><div className="row g-3 college-create-fields"><div className="col-md-6">
                        <label className="form-label" htmlFor="create-class-roll-prefix">Roll Number Prefix <span className="student-required">*</span></label>
                        <input id="create-class-roll-prefix" name="roll_number_prefix"
                          className="form-control"
                          list="roll-prefix-options"
                          value={rollNumberPrefix}
                          onChange={(event) =>
                            setRollNumberPrefix(
                              event.target.value.toUpperCase()
                            )
                          }
                          placeholder="Example: CSE"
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
                      <div className="col-md-3">
                        <label className="form-label" htmlFor="create-classes-3">Number Digits <span className="student-required">*</span></label>
                        <input id="create-classes-3" name="roll_number_digits"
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
                      <div className="col-md-3">
                        <label className="form-label" htmlFor="create-classes-4">Starting Number <span className="student-required">*</span></label>
                        <input id="create-classes-4" name="roll_number_start"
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
                      <div className="col-12">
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
                      </div></div></AccountSection><AccountSection title="Class Sections" description="Add the sections for this class." icon="sections"><div className="college-create-full"><div className="row g-3 college-create-fields"><div className="col-12">
                        <div className="d-flex align-items-center justify-content-between gap-3 mb-2">
                          <div>
                            <label className="form-label mb-0">Sections</label>
                            <div className="form-text mt-1">
                              Create the sections for this class now. You can add more later from Sections.
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-outline-primary btn-sm"
                            onClick={addSection}
                          >
                            + Add Section
                          </button>
                        </div>

                        <div className="row g-2">
                          {sections.map((section, index) => (
                            <div className="col-md-6" key={index}>
                              <div className="input-group">
                                <span className="input-group-text">
                                  Section {index + 1}
                                </span>
                                <input
                                  className="form-control"
                                  value={section}
                                  onChange={(event) =>
                                    updateSection(index, event.target.value)
                                  }
                                  placeholder="Example: A"
                                  required
                                />
                                {sections.length > 1 && (
                                  <button
                                    className="btn btn-outline-danger"
                                    type="button"
                                    onClick={() => removeSection(index)}
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                      </div></div></AccountSection><div className="student-form-card student-account-create-footer"><div className="student-form-actions college-create-save-first">
                        <button
                          className="student-form-submit"
                          type="submit"
                          disabled={saving}
                        >
                          {saving ? "Saving..." : "Save Class"}
                        </button>
                        <button
                          className="student-form-cancel"
                          type="button"
                          onClick={() => router.push("/college-admin/classes")}
                        >
                          Cancel
                        </button>
                      </div></div></div><AccountSetupGuide title="Setup Guidance" items={["Select the academic session for this class.","Set the roll prefix, number of digits and starting number.","Use Add Section to create multiple sections before saving."]}/></form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
