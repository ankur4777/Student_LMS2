"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import {
  buildEmployeeIdSuggestion,
  buildUsernameSuggestion,
} from "@/lib/username";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";

import "../../../teacher/dashboard/dashboard.css";
import "../teachers.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

function getSavedAdmin() {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem("college_admin_user") || "{}");
  } catch {
    return {};
  }
}

export default function CollegeAdminCreateTeacherPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [usernameManuallyEdited, setUsernameManuallyEdited] = useState(false);
  const [email, setEmail] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [employeeIdManuallyEdited, setEmployeeIdManuallyEdited] =
    useState(false);
  const [phone, setPhone] = useState("");
  const [qualification, setQualification] = useState("");
  const [joiningDate, setJoiningDate] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const autoUsername = buildUsernameSuggestion(firstName, lastName);
  const displayedUsername = usernameManuallyEdited ? username : autoUsername;
  const autoEmployeeId = buildEmployeeIdSuggestion(firstName, lastName);
  const displayedEmployeeId = employeeIdManuallyEdited
    ? employeeId
    : autoEmployeeId;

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

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      const token = getToken();
      if (!token) return;

      const response = await feedbackFetch(
        `${API_BASE}/api/accounts/college-admin/teachers/`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            first_name: firstName,
            last_name: lastName,
            username: displayedUsername,
            username_auto: !usernameManuallyEdited,
            email,
            employee_id: displayedEmployeeId,
            employee_id_auto: !employeeIdManuallyEdited,
            phone,
            qualification,
            joining_date: joiningDate || null,
            password,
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
        setError(result?.detail || "Unable to create teacher.");
        return;
      }

      router.replace("/college-admin/teachers");
    } catch {
      setError("Unable to connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="teacher-dashboard college-admin-teachers-ui">
      <CollegeAdminSidebar />

      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={admin.organization || ""}
        />

        <div className="teacher-dashboard-content teacher-management-page">
          <div className="container-fluid">
            <div className="teacher-page-header">
              <div>
                <button
                  type="button"
                  className="teacher-back-link mb-3"
                  onClick={() => router.push("/college-admin/teachers")}
                >
                  <AdminIcon name="back" size={17} />
                  Back to Teachers
                </button>
                <div className="teacher-page-kicker">FACULTY MANAGEMENT</div>
                <h1>Add Teacher</h1>
                <p>Create a faculty account and professional profile for your institution.</p>
              </div>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            <form ref={feedbackFormRef} onSubmit={handleSubmit} className="teacher-form-shell" autoComplete="off">
              <div className="teacher-form-card">
                <section className="teacher-form-section">
                  <div className="teacher-section-heading">
                    <span><AdminIcon name="teachers" size={18} /></span>
                    <div>
                      <h2>Personal Information</h2>
                      <p>Basic identity and contact details for the teacher.</p>
                    </div>
                  </div>

                  <div className="teacher-form-grid">
                    <div className="teacher-form-group">
                      <label htmlFor="first-name">First Name</label>
                      <input name="first_name" id="first-name" value={firstName} onChange={(event) => setFirstName(event.target.value)} />
                    </div>
                    <div className="teacher-form-group">
                      <label htmlFor="last-name">Last Name</label>
                      <input name="last_name" id="last-name" value={lastName} onChange={(event) => setLastName(event.target.value)} />
                    </div>
                    <div className="teacher-form-group">
                      <label htmlFor="email">Email</label>
                      <input name="email" id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
                    </div>
                    <div className="teacher-form-group">
                      <label htmlFor="phone">Phone *</label>
                      <input name="phone" id="phone" type="tel" inputMode="numeric" pattern="(?:[0-9]{10}|1[2-9][0-9]{2}[2-9][0-9]{6}|61[23478][0-9]{8}|91[1-9][0-9]{9})" maxLength={15} title="Enter 10 local digits, or include country code 91 (India), 1 (Canada/US), or 61 (Australia), without +." value={phone} required onChange={(event) => setPhone(event.target.value.replace(/[^0-9]/g, ""))} />
                    </div>
                  </div>
                </section>

                <section className="teacher-form-section">
                  <div className="teacher-section-heading">
                    <span><AdminIcon name="documents" size={18} /></span>
                    <div>
                      <h2>Professional Information</h2>
                      <p>Employee identity, qualification and joining details.</p>
                    </div>
                  </div>

                  <div className="teacher-form-grid">
                    <div className="teacher-form-group">
                      <label htmlFor="employee-id">Employee ID</label>
                      <input name="employee_id"
                        id="employee-id"
                        value={displayedEmployeeId}
                        onChange={(event) => {
                          setEmployeeId(event.target.value);
                          setEmployeeIdManuallyEdited(true);
                        }}
                        required
                      />
                      <small>
                        Auto generated from the teacher&apos;s name. You can
                        edit it before creating the account.
                      </small>
                    </div>
                    <div className="teacher-form-group">
                      <label htmlFor="qualification">Qualification</label>
                      <input name="qualification" id="qualification" value={qualification} onChange={(event) => setQualification(event.target.value)} />
                    </div>
                    <div className="teacher-form-group">
                      <label htmlFor="joining-date">Joining Date</label>
                      <input name="joining_date" id="joining-date" type="date" value={joiningDate} onChange={(event) => setJoiningDate(event.target.value)} />
                    </div>
                  </div>
                </section>

                <section className="teacher-form-section">
                  <div className="teacher-section-heading">
                    <span><AdminIcon name="enrollments" size={18} /></span>
                    <div>
                      <h2>Login Account</h2>
                      <p>Credentials the teacher will use to access the Teacher Portal.</p>
                    </div>
                  </div>

                  <div className="teacher-form-grid">
                    <div className="teacher-form-group">
                      <label htmlFor="username">Username</label>
                      <input
                        id="username"
                        value={displayedUsername}
                        name="generated-username"
                        autoComplete="off"
                        data-lpignore="true"
                        data-1p-ignore="true"
                        onChange={(event) => {
                          setUsername(event.target.value);
                          setUsernameManuallyEdited(true);
                        }}
                        required
                      />
                      <small>
                        Auto generated from the teacher's name. You can edit it before creating the account.
                      </small>
                    </div>
                    <div className="teacher-form-group">
                      <label htmlFor="password">Password</label>
                      <input id="password" name="new-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
                    </div>
                    <div className="teacher-form-group">
                      <label htmlFor="confirm-password">Confirm Password</label>
                      <input id="confirm-password" name="confirm-new-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
                    </div>
                  </div>
                </section>

                <div className="teacher-form-actions">
                  <button type="button" className="teacher-form-cancel" onClick={() => router.push("/college-admin/teachers")}>
                    Cancel
                  </button>
                  <button type="submit" className="teacher-form-submit" disabled={loading}>
                    {loading ? "Creating..." : "Create Teacher"}
                  </button>
                </div>
              </div>

              <aside className="teacher-side-card">
                <h3>Before You Create the Account</h3>
                <ul>
                  <li>Use a unique username and employee ID.</li>
                  <li>Qualification and joining date can be updated later.</li>
                  <li>Subject and section assignments are managed separately.</li>
                  <li>The teacher will sign in with the username and password.</li>
                </ul>
              </aside>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
