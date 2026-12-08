"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { buildUsernameSuggestion } from "@/lib/username";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";

import "../../../teacher/dashboard/dashboard.css";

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

export default function CollegeAdminCreateParentPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [usernameManuallyEdited, setUsernameManuallyEdited] = useState(false);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [occupation, setOccupation] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const autoUsername = buildUsernameSuggestion(firstName, lastName);
  const displayedUsername = usernameManuallyEdited ? username : autoUsername;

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
      if (!token) {
        return;
      }
      const response = await feedbackFetch(
        `${API_BASE}/api/accounts/college-admin/parents/`,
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
            phone,
            occupation,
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
        setError(result?.detail || "Unable to create parent.");
        return;
      }
      router.replace("/college-admin/parents");
    } catch {
      setError("Unable to connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="teacher-dashboard">
      <CollegeAdminSidebar />
      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={admin.organization || ""}
        />
        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <div className="mb-4">
              <h2 className="fw-bold mb-1">Add Parent</h2>
              <p className="text-muted mb-0">
                Create a parent account for your institution.
              </p>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            <div className="card border-0 shadow-sm">
              <div className="card-body p-4">
                <form ref={feedbackFormRef} onSubmit={handleSubmit} autoComplete="off">
                  <div className="row g-3">
                    <div className="col-md-6">
                      <label className="form-label">First Name</label>
                      <input name="first_name"
                        className="form-control"
                        value={firstName}
                        onChange={(event) => setFirstName(event.target.value)}
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label">Last Name</label>
                      <input name="last_name"
                        className="form-control"
                        value={lastName}
                        onChange={(event) => setLastName(event.target.value)}
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label">Username</label>
                      <input
                        className="form-control"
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
                      <div className="form-text">
                        Auto generated from the parent's name. You can edit it before creating the account.
                      </div>
                    </div>
                    <div className="col-md-6">
                      <label className="form-label">Email</label>
                      <input name="email"
                        className="form-control"
                        type="email"
                        value={email}
                        required
                        onChange={(event) => setEmail(event.target.value)}
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label">Phone</label>
                      <input name="phone"
                        className="form-control"
                        type="tel" inputMode="numeric" pattern="(?:[0-9]{10}|1[2-9][0-9]{2}[2-9][0-9]{6}|61[23478][0-9]{8}|91[1-9][0-9]{9})" maxLength={15} title="Enter 10 local digits, or include country code 91 (India), 1 (Canada/US), or 61 (Australia), without +." value={phone}
                        onChange={(event) => setPhone(event.target.value.replace(/[^0-9]/g, ""))}
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label">Occupation</label>
                      <input name="occupation"
                        className="form-control"
                        value={occupation}
                        onChange={(event) =>
                          setOccupation(event.target.value)
                        }
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label">Password</label>
                      <input
                        className="form-control"
                        name="new-password"
                        type="password"
                        autoComplete="new-password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        required
                      />
                    </div>
                    <div className="col-md-6">
                      <label className="form-label">Confirm Password</label>
                      <input
                        className="form-control"
                        name="confirm-new-password"
                        type="password"
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(event) =>
                          setConfirmPassword(event.target.value)
                        }
                        required
                      />
                    </div>
                    <div className="col-12 d-flex gap-2">
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={loading}
                      >
                        {loading ? "Creating..." : "Create Parent"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={() => router.push("/college-admin/parents")}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
