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
import PasswordField from "@/components/auth/PasswordField";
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
    <div className="teacher-dashboard college-admin-students-ui student-create-redesign">
      <CollegeAdminSidebar/>
      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar name={admin.name || admin.username || "College Admin"} organization={admin.organization || ""}/>
        <div className="teacher-dashboard-content student-management-page">
          <div className="container-fluid">
            <div className="student-page-header"><div>
              <button type="button" className="student-back-link mb-3" onClick={()=>router.push("/college-admin/teachers")}><AdminIcon name="back" size={17}/> Back to Teachers</button>
              <div className="student-page-kicker">FACULTY MANAGEMENT</div>
              <h1>Add Teacher</h1><p>Create a faculty account and professional profile for your institution.</p>
            </div></div>
            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            <form ref={feedbackFormRef} onSubmit={handleSubmit} className="student-form-shell" autoComplete="off">
              <div className="student-create-main">
                <AccountSection title="Personal Information" description="Basic identity and contact details for the teacher." icon="teachers">
                  <AccountField id="first-name" label="First Name"><input id="first-name" name="first_name" placeholder="Enter first name" value={firstName} onChange={event=>setFirstName(event.target.value)}/></AccountField>
<AccountField id="last-name" label="Last Name"><input id="last-name" name="last_name" placeholder="Enter last name" value={lastName} onChange={event=>setLastName(event.target.value)}/></AccountField>
                  <AccountField id="email" label="Email" icon="mail" required><input id="email" name="email" type="email" placeholder="Enter email address" value={email} onChange={event=>setEmail(event.target.value)} required/></AccountField>
<AccountField id="phone" label="Phone" icon="phone" required><input id="phone" name="phone" type="tel" inputMode="numeric" pattern="(?:[0-9]{10}|1[2-9][0-9]{2}[2-9][0-9]{6}|61[23478][0-9]{8}|91[1-9][0-9]{9})" maxLength={15} title="Enter 10 local digits, or include country code 91 (India), 1 (Canada/US), or 61 (Australia), without +." placeholder="Enter phone number" value={phone} onChange={event=>setPhone(event.target.value.replace(/[^0-9]/g, ""))} required/></AccountField>
                  
                </AccountSection>
                <AccountSection title="Professional Information" description="Employee identity, qualification and joining details." icon="documents">
 <AccountField id="employee-id" label="Employee ID" icon="documents" required help="Auto generated from the teacher's name. You can edit it before creating the account."><input id="employee-id" name="employee_id" placeholder="Enter employee ID" value={displayedEmployeeId} onChange={event=>{setEmployeeId(event.target.value);setEmployeeIdManuallyEdited(true);}} required aria-describedby="employee-id-help"/></AccountField>
 <AccountField id="qualification" label="Qualification" icon="documents"><input id="qualification" name="qualification" placeholder="Enter qualification" value={qualification} onChange={event=>setQualification(event.target.value)}/></AccountField>
 <AccountField id="joining-date" label="Joining Date"><input id="joining-date" name="joining_date" type="date" value={joiningDate} onChange={event=>setJoiningDate(event.target.value)}/></AccountField>
 </AccountSection>
                <AccountSection title="Login Account" description="Credentials for accessing the Teacher Portal." icon="enrollments">
                  <AccountField id="username" label="Username" icon="teachers" required help="Auto generated from the teacher's name. You can edit it before creating the account."><input id="username" name="generated-username" placeholder="Enter username" value={displayedUsername} autoComplete="off" data-lpignore="true" data-1p-ignore="true" onChange={event=>{setUsername(event.target.value);setUsernameManuallyEdited(true);}} required aria-describedby="username-help"/></AccountField>
                  <PasswordField id="password" name="new-password" label="Password" placeholder="Enter password" value={password} onChange={setPassword} autoComplete="new-password" className="student-form-group" iconToggle/>
<PasswordField id="confirm-password" name="confirm-new-password" label="Confirm Password" placeholder="Confirm password" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" className="student-form-group" iconToggle/>
                </AccountSection>
                <div className="student-form-card student-account-create-footer">
                  <div className="student-form-actions">
                    <button type="button" className="student-form-cancel" onClick={()=>router.push("/college-admin/teachers")}>Cancel</button>
                    <button type="submit" className="student-form-submit" disabled={loading}>{loading?"Creating...":"Create Teacher"}</button>
                  </div>
                </div>
              </div>
              <AccountSetupGuide title="Teacher Account Setup" items={["Use a unique username and employee ID.","Qualification and joining date can be updated later.","Subject and section assignments are managed separately.","The teacher will sign in with the username and password."]}/>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
