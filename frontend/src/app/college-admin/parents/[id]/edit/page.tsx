"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, useCallback, useEffect, useState } from "react";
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

interface ParentProfile {
  phone: string;
  occupation: string;
}

interface Parent {
  first_name: string;
  last_name: string;
  username: string;
  email: string;
  is_active: boolean;
  profile: ParentProfile | null;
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

export default function CollegeAdminEditParentPage() {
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
  const [phone, setPhone] = useState("");
  const [occupation, setOccupation] = useState("");
  const [isActive, setIsActive] = useState(true);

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
    const loadParent = async () => {
      const token = getToken();
      if (!token) {
        return;
      }

      try {
        const response = await feedbackFetch(
          `${API_BASE}/api/accounts/college-admin/parents/${params.id}/`,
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
          throw new Error(result?.detail || "Unable to load parent.");
        }
        const parent = result.parent as Parent;
        if (isMounted) {
          setFirstName(parent.first_name || "");
          setLastName(parent.last_name || "");
          setUsername(parent.username || "");
          setEmail(parent.email || "");
          setPhone((parent.profile?.phone || "").replace(/[+\s().-]/g, ""));
          setOccupation(parent.profile?.occupation || "");
          setIsActive(parent.is_active);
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
    void loadParent();
    return () => {
      isMounted = false;
    };
  }, [clearSession, getToken, params.id, router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    try {
      setSaving(true);
      setError("");
      const token = getToken();
      if (!token) {
        return;
      }
      const response = await feedbackFetch(
        `${API_BASE}/api/accounts/college-admin/parents/${params.id}/`,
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
            phone,
            occupation,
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
        setError(result?.detail || "Unable to update parent.");
        return;
      }
      router.replace(`/college-admin/parents/${params.id}`);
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
              <button type="button" className="student-back-link mb-3" onClick={()=>router.push(`/college-admin/parents/${params.id}`)}><AdminIcon name="back" size={17}/> Back</button>
              <div className="student-page-kicker">PARENT MANAGEMENT</div>
              <h1>Edit Parent</h1>
              <p className="text-muted mb-0">
                Update safe parent account and profile fields.
              </p>
            </div></div>

            {error && <div className="alert alert-danger" role="alert">{error}</div>}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading parent...
                </div>
              </div>
            ) : (
              <form ref={feedbackFormRef} onSubmit={handleSubmit} className="student-form-shell">
                <div className="student-create-main"><section className="student-form-card student-form-section">
                  <div className="student-section-heading"><span><AdminIcon name="parents" size={18}/></span><div><h2>Parent Information</h2><p>Review contact details and login identity.</p></div></div>
                    <div className="student-form-grid college-edit-grid">
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-parents-1">First Name</label>
                        <input id="edit-parents-1" name="first_name"
                          className="form-control"
                          value={firstName}
                          onChange={(event) =>
                            setFirstName(event.target.value)
                          }
                        />
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-parents-2">Last Name</label>
                        <input id="edit-parents-2" name="last_name"
                          className="form-control"
                          value={lastName}
                          onChange={(event) =>
                            setLastName(event.target.value)
                          }
                        />
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-parents-3">Username <span className="student-required">*</span></label>
                        <input id="edit-parents-3" name="username"
                          className="form-control"
                          value={username}
                          onChange={(event) =>
                            setUsername(event.target.value)
                          }
                          required
                        />
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-parents-4">Email</label>
                        <input id="edit-parents-4" name="email"
                          className="form-control"
                          type="email"
                          value={email}
                          onChange={(event) => setEmail(event.target.value)}
                        />
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-parents-5">Phone</label>
                        <input id="edit-parents-5" name="phone"
                          className="form-control"
                          type="tel" inputMode="numeric" pattern="(?:[0-9]{10}|1[2-9][0-9]{2}[2-9][0-9]{6}|61[23478][0-9]{8}|91[1-9][0-9]{9})" maxLength={15} title="Enter 10 local digits, or include country code 91 (India), 1 (Canada/US), or 61 (Australia), without +." value={phone}
                          onChange={(event) => setPhone(event.target.value.replace(/[^0-9]/g, ""))}
                        />
                      </div>
                      <div className="student-form-group">
                        <label className="form-label" htmlFor="edit-parents-6">Occupation</label>
                        <input id="edit-parents-6" name="occupation"
                          className="form-control"
                          value={occupation}
                          onChange={(event) =>
                            setOccupation(event.target.value)
                          }
                        />
                      </div>
                      <div className="college-edit-full student-form-group">
                        <div className="college-edit-active college-edit-active-simple">
                          <input name="is_active"
                            className="form-check-input college-edit-switch"
                            id="is-active"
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
                            Active Parent Account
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
                            router.push(`/college-admin/parents/${params.id}`)
                          }
                        >
                          Cancel
                        </button>
                      </div></div>
                </div>
                <AccountSetupGuide title="Editing Guidance" items={["Changing the username affects the parent's login name.","Review the information before saving your changes."]}/>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
