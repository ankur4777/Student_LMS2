"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";
import SearchableSelect from "@/components/common/SearchableSelect";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";

import "../../../teacher/dashboard/dashboard.css";
import "../../students/students.css";
import AdminIcon from "@/components/college-admin/AdminIcon";
import { AccountSection, AccountField, AccountSetupGuide } from "@/components/college-admin/AccountCreateFields";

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

export default function CollegeAdminCreateLiveClassPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [teacherAssignmentId, setTeacherAssignmentId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [classDate, setClassDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [meetingLink, setMeetingLink] = useState("");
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
    const loadSetup = async () => {
      const token = getToken();
      if (!token) {
        return;
      }

      try {
        const response = await feedbackFetch(
          `${API_BASE}/api/live-classes/college-admin/setup/`,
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
          setAssignments(result.teacher_assignments || []);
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
    if (startTime && endTime && startTime >= endTime) {
      setError("Start time must be before end time.");
      return;
    }

    setSaving(true);
    setError("");
    const token = getToken();
    if (!token) {
      setSaving(false);
      return;
    }

    try {
      const response = await feedbackFetch(
        `${API_BASE}/api/live-classes/college-admin/classes/`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            teacher_assignment: teacherAssignmentId,
            title,
            description,
            class_date: classDate,
            start_time: startTime,
            end_time: endTime,
            meeting_link: meetingLink,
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
        setError(result?.detail || "Unable to schedule live class.");
        return;
      }
      router.replace("/college-admin/live-classes");
    } catch {
      setError("Unable to connect to the server.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="teacher-dashboard college-admin-students-ui student-create-redesign live-class-create-redesign">
      <CollegeAdminSidebar />
      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar name={admin.name || admin.username || "College Admin"} organization={admin.organization || ""} />
        <div className="teacher-dashboard-content student-management-page">
          <div className="container-fluid">
            <div className="student-page-header"><div>
              <button type="button" className="student-back-link mb-3" onClick={() => router.push("/college-admin/live-classes")}><AdminIcon name="back" size={17}/> Back to Live Classes</button>
              <div className="student-page-kicker">TEACHING &amp; LEARNING</div>
              <h1>Schedule Live Class</h1>
              <p>Create a live class from an active teacher assignment.</p>
            </div></div>
            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            {loading ? <div className="student-list-card"><div className="student-state-panel">Loading live class setup...</div></div> : (
              <form ref={feedbackFormRef} onSubmit={handleSubmit} className="student-form-shell">
                <div className="student-create-main">
                  <AccountSection title="Class & Schedule" description="Choose the teaching assignment and class timing." icon="calendar">
                    <div className="live-class-create-full">
                      <AccountField id="live-teacher-assignment" label="Teacher Assignment" required>
                        <SearchableSelect id="live-teacher-assignment" name="teacher_assignment" searchLabel="Search teacher, subject or class"
                          className="form-select"
                          value={teacherAssignmentId}
                          onChange={(event) =>
                            setTeacherAssignmentId(event.target.value)
                          }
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
                      </AccountField>
                    </div>
                    <AccountField id="live-title" label="Title" required>
                      <input id="live-title" name="title" placeholder="Enter class title" value={title} onChange={event => setTitle(event.target.value)} required/>
                    </AccountField>
                    <AccountField id="live-date" label="Date" required>
                      <input id="live-date" name="class_date" type="date" value={classDate} onChange={event => setClassDate(event.target.value)} required/>
                    </AccountField>
                    <AccountField id="live-start-time" label="Start Time" required>
                      <input id="live-start-time" name="start_time" type="time" value={startTime} onChange={event => setStartTime(event.target.value)} required/>
                    </AccountField>
                    <AccountField id="live-end-time" label="End Time" required>
                      <input id="live-end-time" name="end_time" type="time" value={endTime} onChange={event => setEndTime(event.target.value)} required/>
                    </AccountField>
                  </AccountSection>
                  <AccountSection title="Meeting Information" description="Add the online meeting link and class description." icon="live">
                    <div className="live-class-create-full">
                      <AccountField id="live-meeting-link" label="Meeting Link" help="Optional — enter the meeting URL if available.">
                        <input id="live-meeting-link" name="meeting_link" type="url" placeholder="https://..." value={meetingLink} onChange={event => setMeetingLink(event.target.value)} aria-describedby="live-meeting-link-help"/>
                      </AccountField>
                    </div>
                    <div className="live-class-create-full">
                      <AccountField id="live-description" label="Description">
                        <textarea id="live-description" name="description" rows={3} placeholder="Enter class details or instructions" value={description} onChange={event => setDescription(event.target.value)}/>
                      </AccountField>
                    </div>
                  </AccountSection>
                  <div className="student-form-card student-account-create-footer">
                    <div className="student-form-actions">
                      <button type="button" className="student-form-cancel" onClick={() => router.push("/college-admin/live-classes")}>Cancel</button>
                      <button type="submit" className="student-form-submit" disabled={saving}>{saving ? "Scheduling..." : "Schedule Live Class"}</button>
                    </div>
                  </div>
                </div>
                <AccountSetupGuide title="Live Class Setup" items={["Choose an active teacher assignment for the correct subject, class and section.","Set the class date, start time and end time. The end time must be after the start time.","Add a meeting link and any instructions if available.","Review the schedule before saving."]}/>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
