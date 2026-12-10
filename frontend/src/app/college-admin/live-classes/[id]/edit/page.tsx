"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";
import SearchableSelect from "@/components/common/SearchableSelect";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import { AccountSetupGuide } from "@/components/college-admin/AccountCreateFields";

import "../../../../teacher/dashboard/dashboard.css";
import "../../../students/students.css";

import { getApiBaseUrl } from "@/lib/apiBaseUrl";
const API_BASE = getApiBaseUrl();

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface TeacherAssignment {
  assignment_id: number;
  teacher_name: string;
  subject_name: string;
  class_name: string;
  section_name: string;
  academic_session: string;
}

interface LiveClass {
  teacher_assignment_id: number;
  title: string;
  description: string;
  class_date: string;
  start_time: string;
  end_time: string;
  meeting_link: string;
  status: string;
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

function formatTimeInput(value: string) {
  return value ? value.slice(0, 5) : "";
}

export default function CollegeAdminEditLiveClassPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [teacherAssignmentId, setTeacherAssignmentId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [classDate, setClassDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [meetingLink, setMeetingLink] = useState("");
  const [classStatus, setClassStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isCompleted = classStatus === "completed";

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
    }, feedbackFormRef.current);
    if (response.status === 401) {
      clearSession();
      router.replace("/college-admin/login");
      throw new Error("Unauthorized");
    }
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result?.detail || "Unable to load live class.");
    }
    return result;
  }, [clearSession, getToken, router]);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        const [setupResult, classResult] = await Promise.all([
          fetchJson(`${API_BASE}/api/live-classes/college-admin/setup/`),
          fetchJson(
            `${API_BASE}/api/live-classes/college-admin/classes/${params.id}/`
          ),
        ]);
        const liveClass = classResult.class as LiveClass;
        if (isMounted) {
          setAssignments(setupResult.teacher_assignments || []);
          setTeacherAssignmentId(String(liveClass.teacher_assignment_id));
          setTitle(liveClass.title || "");
          setDescription(liveClass.description || "");
          setClassDate(liveClass.class_date || "");
          setStartTime(formatTimeInput(liveClass.start_time));
          setEndTime(formatTimeInput(liveClass.end_time));
          setMeetingLink(liveClass.meeting_link || "");
          setClassStatus(liveClass.status || "");
        }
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
  }, [fetchJson, params.id]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isCompleted && startTime && endTime && startTime >= endTime) {
      setError("Start time must be before end time.");
      return;
    }

    setSaving(true);
    setError("");

    const body = isCompleted
      ? {
          title,
          description,
          meeting_link: meetingLink,
        }
      : {
          teacher_assignment: teacherAssignmentId,
          title,
          description,
          class_date: classDate,
          start_time: startTime,
          end_time: endTime,
          meeting_link: meetingLink,
        };

    try {
      await fetchJson(
        `${API_BASE}/api/live-classes/college-admin/classes/${params.id}/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        }
      );
      router.replace(`/college-admin/live-classes/${params.id}`);
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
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
              <button type="button" className="student-back-link mb-3" onClick={()=>router.push(`/college-admin/live-classes/${params.id}`)}><AdminIcon name="back" size={17}/> Back</button>
              <div className="student-page-kicker">TEACHING &amp; LEARNING</div>
              <h1>Edit Live Class</h1>
              <p className="text-muted mb-0">
                Update safe scheduling fields for this live class.
              </p>
            </div></div>

            {error && <div className="alert alert-danger" role="alert">{error}</div>}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading live class...
                </div>
              </div>
            ) : (
              <form ref={feedbackFormRef} onSubmit={handleSubmit} className="student-form-shell">
                <div className="student-create-main"><section className="student-form-card student-form-section">
                  <div className="student-section-heading"><span><AdminIcon name="live" size={18}/></span><div><h2>Live Class Information</h2><p>Review scheduling and meeting details.</p></div></div>
                    <div className="student-form-grid college-edit-grid">
                      <div className="college-edit-full student-form-group">
                        <label className="form-label" htmlFor="edit-live-classes-1">Teacher Assignment <span className="student-required">*</span></label>
                        <SearchableSelect id="edit-live-classes-1" searchLabel="Search teacher, subject or class"
                          className="form-select"
                          value={teacherAssignmentId}
                          onChange={(event) =>
                            setTeacherAssignmentId(event.target.value)
                          }
                          disabled={isCompleted}
                          required
                        >
                          <option value="">Select Teacher Assignment</option>
                          {assignments.map((assignment) => (
                            <option
                              key={assignment.assignment_id}
                              value={assignment.assignment_id}
                            >
                              {assignment.teacher_name} -{" "}
                              {assignment.subject_name} -{" "}
                              {assignment.class_name} /{" "}
                              {assignment.section_name}
                              {assignment.academic_session
                                ? ` (${assignment.academic_session})`
                                : ""}
                            </option>
                          ))}
                        </SearchableSelect>
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-live-classes-2">Title <span className="student-required">*</span></label>
                        <input id="edit-live-classes-2"
                          className="form-control"
                          value={title}
                          onChange={(event) => setTitle(event.target.value)}
                          required
                        />
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-live-classes-3">Date <span className="student-required">*</span></label>
                        <input id="edit-live-classes-3"
                          className="form-control"
                          type="date"
                          value={classDate}
                          onChange={(event) =>
                            setClassDate(event.target.value)
                          }
                          disabled={isCompleted}
                          required
                        />
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-live-classes-4">Start Time <span className="student-required">*</span></label>
                        <input id="edit-live-classes-4"
                          className="form-control"
                          type="time"
                          value={startTime}
                          onChange={(event) =>
                            setStartTime(event.target.value)
                          }
                          disabled={isCompleted}
                          required
                        />
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-live-classes-5">End Time <span className="student-required">*</span></label>
                        <input id="edit-live-classes-5"
                          className="form-control"
                          type="time"
                          value={endTime}
                          onChange={(event) =>
                            setEndTime(event.target.value)
                          }
                          disabled={isCompleted}
                          required
                        />
                      </div>
                      <div className="college-edit-full student-form-group">
                        <label className="form-label" htmlFor="edit-live-classes-6">Meeting Link</label>
                        <input id="edit-live-classes-6"
                          className="form-control"
                          type="url"
                          value={meetingLink}
                          onChange={(event) =>
                            setMeetingLink(event.target.value)
                          }
                        />
                      </div>
                      <div className="college-edit-full student-form-group">
                        <label className="form-label" htmlFor="edit-live-classes-7">Description</label>
                        <textarea id="edit-live-classes-7"
                          className="form-control"
                          rows={4}
                          value={description}
                          onChange={(event) =>
                            setDescription(event.target.value)
                          }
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
                            router.push(
                              `/college-admin/live-classes/${params.id}`
                            )
                          }
                        >
                          Cancel
                        </button>
                      </div></div>
                </div>
                <AccountSetupGuide title="Editing Guidance" items={["Completed classes retain their existing scheduling restrictions.","Review the information before saving your changes."]}/>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
