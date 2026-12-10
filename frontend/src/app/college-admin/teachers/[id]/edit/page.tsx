"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";

import "../../../../teacher/dashboard/dashboard.css";
import "../../../students/students.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface TeacherProfile {
  employee_id: string;
  phone: string;
  qualification: string;
  joining_date: string | null;
}

interface Teacher {
  first_name: string;
  last_name: string;
  username: string;
  email: string;
  is_active: boolean;
  profile: TeacherProfile | null;
}

function getSavedAdmin() {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem("college_admin_user") || "{}");
  } catch {
    return {};
  }
}

function initials(name: string, username: string) {
  const value = (name || username || "T").trim();
  const parts = value.split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : value.slice(0, 2)).toUpperCase();
}

export default function CollegeAdminEditTeacherPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [phone, setPhone] = useState("");
  const [qualification, setQualification] = useState("");
  const [joiningDate, setJoiningDate] = useState("");
  const [isActive, setIsActive] = useState(true);

  const displayName = useMemo(
    () => [firstName, lastName].filter(Boolean).join(" ").trim() || username || "Teacher",
    [firstName, lastName, username]
  );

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

    const loadTeacher = async () => {
      const token = getToken();
      if (!token) return;

      try {
        const response = await feedbackFetch(
          `${API_BASE}/api/accounts/college-admin/teachers/${params.id}/`,
          { headers: { Authorization: `Bearer ${token}` } }, feedbackFormRef.current
        );

        if (response.status === 401) {
          clearSession();
          router.replace("/college-admin/login");
          return;
        }

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result?.detail || "Unable to load teacher.");
        }

        const teacher = result.teacher as Teacher;

        if (isMounted) {
          setFirstName(teacher.first_name || "");
          setLastName(teacher.last_name || "");
          setUsername(teacher.username || "");
          setEmail(teacher.email || "");
          setEmployeeId(teacher.profile?.employee_id || "");
          setPhone((teacher.profile?.phone || "").replace(/[+\s().-]/g, ""));
          setQualification(teacher.profile?.qualification || "");
          setJoiningDate(teacher.profile?.joining_date || "");
          setIsActive(teacher.is_active);
        }
      } catch (err) {
        if (isMounted && err instanceof Error) setError(err.message);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    void loadTeacher();
    return () => { isMounted = false; };
  }, [clearSession, getToken, params.id, router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    try {
      setSaving(true);
      setError("");

      const token = getToken();
      if (!token) return;

      const response = await feedbackFetch(
        `${API_BASE}/api/accounts/college-admin/teachers/${params.id}/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            first_name: firstName,
            last_name: lastName,
            username,
            email,
            employee_id: employeeId,
            phone,
            qualification,
            joining_date: joiningDate || null,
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
        setError(result?.detail || "Unable to update teacher.");
        return;
      }

      router.replace(`/college-admin/teachers/${params.id}`);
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
            <div className="student-page-header">
              <div>
                <button
                  type="button"
                  className="student-back-link mb-3"
                  onClick={() => router.push(`/college-admin/teachers/${params.id}`)}
                >
                  <AdminIcon name="back" size={17} />
                  Back to Teacher
                </button>
                <div className="student-page-kicker">FACULTY MANAGEMENT</div>
                <h1>Edit Teacher</h1>
                <p>Update faculty account and professional profile information.</p>
              </div>
            </div>

            {error && <div className="alert alert-danger" role="alert">{error}</div>}

            {loading ? (
              <div className="student-state-panel student-list-card">Loading teacher...</div>
            ) : (
              <>
                <section className="student-profile-hero">
                  <div className="student-profile-identity">
                    <span className="student-profile-avatar">{initials(displayName, username)}</span>
                    <div>
                      <h1>{displayName}</h1>
                      <p>@{username || "teacher"} · Employee ID {employeeId || "-"}</p>
                      <div className="student-profile-meta">
                        <span className={`student-status-pill ${isActive ? "active" : "inactive"}`}>
                          <i />{isActive ? "Active account" : "Inactive account"}
                        </span>
                      </div>
                    </div>
                  </div>
                </section>

                <form ref={feedbackFormRef} onSubmit={handleSubmit} className="student-form-shell">
                  <div className="student-create-main">
                    <section className="student-form-section student-form-card">
                      <div className="student-section-heading">
                        <span><AdminIcon name="teachers" size={18} /></span>
                        <div>
                          <h2>Personal Information</h2>
                          <p>Update the teacher&apos;s identity and contact details.</p>
                        </div>
                      </div>

                      <div className="student-form-grid">
                        <div className="student-form-group">
                          <label htmlFor="first-name">First Name</label>
                          <input name="first_name" id="first-name" value={firstName} onChange={(event) => setFirstName(event.target.value)} />
                        </div>
                        <div className="student-form-group">
                          <label htmlFor="last-name">Last Name</label>
                          <input name="last_name" id="last-name" value={lastName} onChange={(event) => setLastName(event.target.value)} />
                        </div>
                        <div className="student-form-group">
                          <label htmlFor="email">Email</label>
                          <div className="student-create-input-icon"><AdminIcon name="mail" size={16}/><input name="email" id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></div>
                        </div>
                        <div className="student-form-group">
                          <label htmlFor="phone">Phone {isActive && <span className="student-required">*</span>}</label>
                          <div className="student-create-input-icon"><AdminIcon name="phone" size={16}/><input name="phone" id="phone" type="tel" inputMode="numeric" pattern="(?:[0-9]{10}|1[2-9][0-9]{2}[2-9][0-9]{6}|61[23478][0-9]{8}|91[1-9][0-9]{9})" maxLength={15} title="Enter 10 local digits, or include country code 91 (India), 1 (Canada/US), or 61 (Australia), without +." value={phone} required={isActive} onChange={(event) => setPhone(event.target.value.replace(/[^0-9]/g, ""))} /></div>
                        </div>
                      </div>
                    </section>

                    <section className="student-form-section student-form-card">
                      <div className="student-section-heading">
                        <span><AdminIcon name="documents" size={18} /></span>
                        <div>
                          <h2>Professional Information</h2>
                          <p>Update employee identity, qualification and joining information.</p>
                        </div>
                      </div>

                      <div className="student-form-grid">
                        <div className="student-form-group">
                          <label htmlFor="employee-id">Employee ID <span className="student-required">*</span></label>
                          <div className="student-create-input-icon"><AdminIcon name="documents" size={16}/><input name="employee_id"
                            id="employee-id"
                            value={employeeId}
                            onChange={(event) =>
                              setEmployeeId(event.target.value)
                            }
                            required
                          /></div>
                          <small>
                            Employee ID is editable. Keep it unique for this
                            teacher.
                          </small>
                        </div>
                        <div className="student-form-group">
                          <label htmlFor="qualification">Qualification</label>
                          <div className="student-create-input-icon"><AdminIcon name="documents" size={16}/><input name="qualification" id="qualification" value={qualification} onChange={(event) => setQualification(event.target.value)} /></div>
                        </div>
                        <div className="student-form-group">
                          <label htmlFor="joining-date">Joining Date</label>
                          <input name="joining_date" id="joining-date" type="date" value={joiningDate} onChange={(event) => setJoiningDate(event.target.value)} />
                        </div>
                      </div>
                    </section>

                    <section className="student-form-section student-form-card">
                      <div className="student-section-heading">
                        <span><AdminIcon name="enrollments" size={18} /></span>
                        <div>
                          <h2>Account Access</h2>
                          <p>Update login identity and control Teacher Portal access.</p>
                        </div>
                      </div>

                      <div className="student-form-grid mb-3">
                        <div className="student-form-group">
                          <label htmlFor="username">Username <span className="student-required">*</span></label>
                          <div className="student-create-input-icon"><AdminIcon name="teachers" size={16}/><input name="username" id="username" value={username} onChange={(event) => setUsername(event.target.value)} required /></div>
                        </div>
                      </div>

                      <div className="student-active-switch college-edit-active">
                        <div>
                          <strong><label htmlFor="is-active">Active teacher account</label></strong>
                          <small>Inactive teachers cannot use the account until it is reactivated.</small>
                        </div>
                        <div className="form-check form-switch mb-0">
                          <input name="is_active"
                            className="form-check-input college-edit-switch"
                            id="is-active"
                            type="checkbox"
                            checked={isActive}
                            onChange={(event) => setIsActive(event.target.checked)}
                          />
                        </div>
                      </div>
                    </section>

                    <div className="student-form-card student-account-create-footer"><div className="student-form-actions">
                      <button
                        type="button"
                        className="student-form-cancel"
                        onClick={() => router.push(`/college-admin/teachers/${params.id}`)}
                      >
                        Cancel
                      </button>
                      <button type="submit" className="student-form-submit" disabled={saving}>
                        {saving ? "Saving..." : "Save Changes"}
                      </button>
                    </div></div>
                  </div>

                  <aside className="student-side-card">
                    <h3><span className="student-create-info-icon" aria-hidden="true">i</span>Editing Guidance</h3>
                    <ul>
                      <li>Changing username affects the teacher&apos;s login name.</li>
                      <li>Employee ID should remain unique to this teacher.</li>
                      <li>Teaching assignments are managed from Teacher Assignments.</li>
                      <li>Use the account switch only when portal access should be disabled.</li>
                    </ul>

                    <button
                      type="button"
                      className="student-secondary-action w-100 mt-3"
                      onClick={() => router.push(`/college-admin/teachers/${params.id}`)}
                    >
                      <AdminIcon name="view" size={16} />
                      View Teacher Profile
                    </button>
                  </aside>
                </form>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
