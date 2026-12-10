"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, useCallback, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import { AccountSection, AccountField, AccountSetupGuide } from "@/components/college-admin/AccountCreateFields";

import "../../../teacher/dashboard/dashboard.css";
import "../../students/students.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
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

export default function CreateAcademicSessionPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [isActive, setIsActive] = useState(false);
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
        `${API_BASE}/api/academics/college-admin/academic-sessions/`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name,
            start_date: startDate,
            end_date: endDate,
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
        setError(result?.detail || "Unable to save academic session.");
        return;
      }

      router.replace("/college-admin/academic-sessions");
    } catch {
      setError("Unable to connect to the server.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="teacher-dashboard college-admin-students-ui student-create-redesign academic-session-create">
      <CollegeAdminSidebar/>
      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar name={admin.name || admin.username || "College Admin"} organization={admin.organization || ""}/>
        <div className="teacher-dashboard-content student-management-page">
          <div className="container-fluid">
            <div className="student-page-header"><div>
              <button type="button" className="student-back-link mb-3" onClick={()=>router.push("/college-admin/academic-sessions")}><AdminIcon name="back" size={17}/> Back to Academic Sessions</button>
              <div className="student-page-kicker">ACADEMIC SETUP</div>
              <h1>Add Academic Session</h1>
              <p>Create an academic session for your institution.</p>
            </div></div>
            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            <form ref={feedbackFormRef} onSubmit={handleSubmit} className="student-form-shell">
              <div className="student-create-main">
                <AccountSection title="Session Information" description="Enter the session name and its academic date range." icon="calendar">
                  <div className="academic-session-name-field">
                    <AccountField id="session-name" label="Academic Session" icon="classes" required help="Use a recognizable name, such as 2026-2027 or Fall Session.">
                      <input id="session-name" name="name" placeholder="Enter academic session name" aria-describedby="session-name-help" value={name} onChange={event=>setName(event.target.value)} required/>
                    </AccountField>
                  </div>
                  <AccountField id="start-date" label="Start Date" required>
                    <input id="start-date" name="start_date" type="date" value={startDate} onChange={event=>setStartDate(event.target.value)} required/>
                  </AccountField>
                  <AccountField id="end-date" label="End Date" required>
                    <input id="end-date" name="end_date" type="date" value={endDate} onChange={event=>setEndDate(event.target.value)} required/>
                  </AccountField>
                  <div className="academic-session-active-field">
                    <label className="academic-session-active-label" htmlFor="is-active">
                      <span className="academic-session-active-copy"><strong>Active Session</strong><small id="active-session-help">Choose whether to request activation when saving this session.</small></span>
                      <input id="is-active" name="is_active" type="checkbox" className="academic-session-switch" checked={isActive} aria-describedby="active-session-help" onChange={event=>setIsActive(event.target.checked)}/>
                    </label>
                  </div>
                </AccountSection>
                <div className="student-form-card student-account-create-footer">
                  <div className="student-form-actions">
                    <button type="button" className="student-form-cancel" onClick={()=>router.push("/college-admin/academic-sessions")}>Cancel</button>
                    <button type="submit" className="student-form-submit" disabled={saving}>{saving?"Saving...":"Save Academic Session"}</button>
                  </div>
                </div>
              </div>
              <AccountSetupGuide title="Academic Session Setup" items={["Enter a clear session name for easy identification.","Choose the start and end dates for the academic period.","Select Active Session if you want to request activation. Session date and activation rules still apply.","Use the Academic Sessions directory to edit or manage the status of saved sessions."]}/>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
