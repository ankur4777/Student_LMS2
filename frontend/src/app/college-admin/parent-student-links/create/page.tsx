"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";
import SearchableSelect from "@/components/common/SearchableSelect";

import Link from "next/link";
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

interface ParentOption {
  parent_profile_id: number;
  parent_id: number;
  name: string;
  username: string;
  email: string;
}

interface StudentOption {
  student_profile_id: number;
  student_id: number;
  name: string;
  username: string;
  admission_number: string;
}

interface RelationshipOption {
  value: string;
  label: string;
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

export default function CreateParentStudentLinkPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [parents, setParents] = useState<ParentOption[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [relationships, setRelationships] = useState<RelationshipOption[]>([]);
  const [parentProfileId, setParentProfileId] = useState("");
  const [studentProfileId, setStudentProfileId] = useState("");
  const [relationship, setRelationship] = useState("guardian");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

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
      throw new Error(result?.detail || "Unable to save link.");
    }
    return result;
  }, [clearSession, getToken, router]);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        const result = await fetchJson(
          `${API_BASE}/api/accounts/college-admin/parent-student-links/setup/`
        );
        if (isMounted) {
          setParents(result.parents || []);
          setStudents(result.students || []);
          setRelationships(result.relationships || []);
          setRelationship(result.relationships?.[0]?.value || "guardian");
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
  }, [fetchJson]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!parentProfileId || !studentProfileId) {
      setError("Select both a parent and a student.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      setMessage("");
      await fetchJson(
        `${API_BASE}/api/accounts/college-admin/parent-student-links/`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            parent_profile_id: parentProfileId,
            student_profile_id: studentProfileId,
            relationship,
          }),
        }
      );
      setMessage("Parent-student link created successfully.");
      router.replace("/college-admin/parent-student-links");
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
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
              <button type="button" className="student-back-link mb-3" onClick={()=>router.push("/college-admin/parent-student-links")}><AdminIcon name="back" size={17}/> Back</button>
              <div className="student-page-kicker">PEOPLE</div><h1>Create Parent-Student Link</h1><p>Link a parent to a student in this institution.</p>
            </div></div>
            {message && <div className="alert alert-success">{message}</div>}
            {error && <div className="alert alert-danger">{error}</div>}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading options...
                </div>
              </div>
            ) : (
              <form ref={feedbackFormRef} onSubmit={handleSubmit} className="student-form-shell"><div className="student-create-main"><AccountSection title="Parent &amp; Student Information" description="Connect an existing parent to a student." icon="parents"><div className="college-create-full"><div className="row g-3 college-create-fields">
                      <div className="col-md-6">
                        <label className="form-label" htmlFor="create-parent-student-links-1">Parent <span className="student-required">*</span></label>
                        <SearchableSelect compactSearch id="create-parent-student-links-1" name="parent_profile_id" searchLabel="Search parents by name or username" alwaysSearch
                          className="form-select"
                          value={parentProfileId}
                          onChange={(event) =>
                            setParentProfileId(event.target.value)
                          }
                          required
                        >
                          <option value="">Select Parent</option>
                          {parents.map((parent) => (
                            <option
                              key={parent.parent_profile_id}
                              value={parent.parent_profile_id}
                            >
                              {parent.name} ({parent.username})
                            </option>
                          ))}
                        </SearchableSelect>
                      </div>

                      <div className="col-md-6">
                        <label className="form-label" htmlFor="create-parent-student-links-2">Student <span className="student-required">*</span></label>
                        <SearchableSelect compactSearch id="create-parent-student-links-2" name="student_profile_id" searchLabel="Search students" alwaysSearch
                          className="form-select"
                          value={studentProfileId}
                          onChange={(event) =>
                            setStudentProfileId(event.target.value)
                          }
                          required
                        >
                          <option value="">Select Student</option>
                          {students.map((student) => (
                            <option
                              key={student.student_profile_id}
                              value={student.student_profile_id}
                            >
                              {student.name} ({student.admission_number || student.username})
                            </option>
                          ))}
                        </SearchableSelect>
                      </div>

                      <div className="col-md-6">
                        <label className="form-label" htmlFor="create-parent-student-links-3">Relationship</label>
                        <select id="create-parent-student-links-3" name="relationship"
                          className="form-select"
                          value={relationship}
                          onChange={(event) =>
                            setRelationship(event.target.value)
                          }
                        >
                          {relationships.map((option) => (
                            <option
                              key={option.value}
                              value={option.value}
                            >
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div></div></AccountSection><div className="student-form-card student-account-create-footer"><div className="student-form-actions college-create-save-first">
                      <button
                        type="submit"
                        className="student-form-submit"
                        disabled={saving}
                      >
                        {saving ? "Saving..." : "Save Link"}
                      </button>
                      <Link
                        className="student-form-cancel"
                        href="/college-admin/parent-student-links"
                      >
                        Cancel
                      </Link>
                    </div></div></div><AccountSetupGuide title="Setup Guidance" items={["Select the existing parent and student accounts.","Choose their relationship and save the link."]}/></form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
