"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { buildUsernameSuggestion } from "@/lib/username";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import PasswordField from "@/components/auth/PasswordField";

import "../../../teacher/dashboard/dashboard.css";
import "../students.css";

interface CollegeAdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface ExistingParent {
  id: number;
  name: string;
  username: string;
  email: string;
  is_active: boolean;
  profile?: {
    parent_profile_id: number;
    phone?: string;
    occupation?: string;
  } | null;
}

type ParentMode = "new" | "existing";

interface ParentDraft {
  key: number;
  mode: ParentMode;
  relationship: "father" | "mother" | "guardian" | "legal_guardian" | "other";
  firstName: string;
  lastName: string;
  username: string;
  usernameManuallyEdited: boolean;
  email: string;
  phone: string;
  occupation: string;
  password: string;
  confirmPassword: string;
  existingParentProfileId: string;
  existingSearch: string;
}

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

function getSavedAdmin() {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem("college_admin_user") || "{}");
  } catch {
    return {};
  }
}

function FieldIcon({kind,children}: {kind:"user"|"mail"|"phone"|"pin"|"occupation";children:ReactNode}) {
  return <div className="student-create-input-icon">
    {kind==="pin"?<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>:
    <AdminIcon name={kind==="user"?"teachers":kind==="occupation"?"documents":kind} size={16}/>}
    {children}
  </div>;
}

function emptyParent(key: number): ParentDraft {
  return {
    key,
    mode: "new",
    relationship: "guardian",
    firstName: "",
    lastName: "",
    username: "",
    usernameManuallyEdited: false,
    email: "",
    phone: "",
    occupation: "",
    password: "",
    confirmPassword: "",
    existingParentProfileId: "",
    existingSearch: "",
  };
}

export default function CollegeAdminCreateStudentPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();

  const [admin] = useState<CollegeAdminUser>(getSavedAdmin);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [usernameManuallyEdited, setUsernameManuallyEdited] = useState(false);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [admissionDate, setAdmissionDate] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [parents, setParents] = useState<ParentDraft[]>([emptyParent(1)]);
  const [existingParents, setExistingParents] = useState<ExistingParent[]>([]);
  const [parentOptionsLoading, setParentOptionsLoading] = useState(true);

  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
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

  useEffect(() => {
    async function loadExistingParents() {
      const token = getToken();
      if (!token) return;

      try {
        const response = await feedbackFetch(
          `${API_BASE}/api/accounts/college-admin/parents/`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
          }, feedbackFormRef.current
        );

        if (response.status === 401) {
          clearSession();
          router.replace("/college-admin/login");
          return;
        }

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result?.detail || "Unable to load parents.");
        }

        setExistingParents(
          (result.parents || []).filter(
            (parent: ExistingParent) =>
              parent.is_active && parent.profile?.parent_profile_id
          )
        );
      } catch {
        setExistingParents([]);
      } finally {
        setParentOptionsLoading(false);
      }
    }

    void loadExistingParents();
  }, [clearSession, getToken, router]);

  const updateParent = (key: number, changes: Partial<ParentDraft>) => {
    setParents((current) =>
      current.map((parent) =>
        parent.key === key ? { ...parent, ...changes } : parent
      )
    );
  };

  const addParent = () => {
    setParents((current) => {
      const nextKey =
        current.reduce((highest, parent) => Math.max(highest, parent.key), 0) + 1;
      return [...current, emptyParent(nextKey)];
    });
  };

  const removeParent = (key: number) => {
    setParents((current) => {
      if (current.length === 1) return current;
      return current.filter((parent) => parent.key !== key);
    });
  };

  const filteredExistingParents = (parent: ParentDraft) => {
    const search = parent.existingSearch.trim().toLowerCase();

    if (!search) {
      return existingParents;
    }

    return existingParents.filter((item) =>
      [
        item.name,
        item.username,
        item.email,
        item.profile?.phone || "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(search)
    );
  };

  const fieldError = (field: string) => fieldErrors[field] ? (
    <small id={`error-${field}`} className="invalid-feedback d-block" role="alert">
      {fieldErrors[field]}
    </small>
  ) : null;

  const showFieldErrors = (errors: Record<string, string>, form: HTMLFormElement) => {
    setFieldErrors(errors);
    setError("Please correct the highlighted fields below.");
    requestAnimationFrame(() => {
      const control = form.elements.namedItem(Object.keys(errors)[0]);
      if (control instanceof HTMLElement) {
        control.focus();
        control.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    const form = event.currentTarget;
    const errors: Record<string, string> = {};
    for (const control of Array.from(form.elements)) {
      if ((control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement)
          && control.name && !control.checkValidity()) {
        errors[control.name] = control.validationMessage;
      }
    }
    if (!firstName.trim()) errors.first_name = "First name is required.";
    if (password !== confirmPassword) errors.confirm_password = "Student passwords do not match.";
    if (!parents.length) errors.parents = "Add at least one parent or guardian.";
    const selectedExistingIds = new Set<string>();
    const parentEmails = new Set<string>();
    parents.forEach((parent, index) => {
      const key = `parents.${index}`;
      if (parent.mode === "existing") {
        if (!parent.existingParentProfileId) errors[`${key}.parent_profile_id`] = "Select an existing parent.";
        else if (selectedExistingIds.has(parent.existingParentProfileId)) errors[`${key}.parent_profile_id`] = "This parent is already selected.";
        selectedExistingIds.add(parent.existingParentProfileId);
      } else {
        if (!parent.firstName.trim()) errors[`${key}.first_name`] = "First name is required.";
        if (!parent.email.trim()) errors[`${key}.email`] = "Email is required.";
        else if (parentEmails.has(parent.email.trim().toLowerCase())) errors[`${key}.email`] = "This parent email is already entered.";
        parentEmails.add(parent.email.trim().toLowerCase());
        if (!parent.password) errors[`${key}.password`] = "Password is required.";
        if (parent.password !== parent.confirmPassword) errors[`${key}.confirm_password`] = "Parent passwords do not match.";
      }
    });
    if (Object.keys(errors).length) {
      showFieldErrors(errors, form);
      return;
    }
    setFieldErrors({});

    try {
      setLoading(true);
      setError("");

      const token = getToken();
      if (!token) return;

      const parentPayload = parents.map((parent) => {
        if (parent.mode === "existing") {
          return {
            mode: "existing",
            parent_profile_id: Number(parent.existingParentProfileId),
            relationship: parent.relationship,
          };
        }

        const parentUsername = parent.usernameManuallyEdited
          ? parent.username
          : buildUsernameSuggestion(parent.firstName, parent.lastName);

        return {
          mode: "new",
          relationship: parent.relationship,
          first_name: parent.firstName,
          last_name: parent.lastName,
          username: parentUsername,
          username_auto: !parent.usernameManuallyEdited,
          email: parent.email,
          phone: parent.phone,
          occupation: parent.occupation,
          password: parent.password,
        };
      });

      const response = await feedbackFetch(
        `${API_BASE}/api/accounts/college-admin/students/`,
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
            address,
            postal_code: postalCode,
            admission_number_auto: true,
            date_of_birth: dateOfBirth || null,
            admission_date: admissionDate || null,
            password,
            parents: parentPayload,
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
        if (result?.errors && typeof result.errors === "object") {
          showFieldErrors(result.errors, form);
        } else {
          setError(result?.detail || "Unable to create student.");
        }
        return;
      }

      const admission = result.student?.profile?.admission_number;
      const message = `${result.message || "Student created successfully."}${admission ? ` Admission number: ${admission}.` : ""}`;
      sessionStorage.setItem("college_admin_student_created", message);
      router.replace("/college-admin/students");
    } catch {
      setError("Unable to connect to the server.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="teacher-dashboard college-admin-students-ui student-create-redesign">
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
                  onClick={() => router.push("/college-admin/students")}
                >
                  <AdminIcon name="back" size={17} />
                  Back to Students
                </button>

                <div className="student-page-kicker">STUDENT MANAGEMENT</div>
                <h1>Add Student</h1>
                <p>
                  Create the student account and connect parent or guardian
                  accounts in one step.
                </p>
              </div>
            </div>

            {error && <div className="alert alert-danger" role="alert">{error}</div>}

            <form ref={feedbackFormRef}
              onSubmit={handleSubmit}
              className="student-form-shell"
              autoComplete="off"
              noValidate
              onChange={(event) => {
                const control = event.target;
                if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) {
                  setFieldErrors(current => {
                    if (!current[control.name]) return current;
                    const next = { ...current };
                    delete next[control.name];
                    return next;
                  });
                }
              }}
            >
              <div className="student-create-main">
                <section className="student-form-section student-form-card">
                  <div className="student-section-heading">
                    <span>
                      <AdminIcon name="students" size={18} />
                    </span>
                    <div>
                      <h2>Personal Information</h2>
                      <p>Basic identity and contact details for the student.</p>
                    </div>
                  </div>

                  <div className="student-form-grid">
                    <div className="student-form-group">
                      <label htmlFor="first-name">First Name <span className="student-required">*</span></label>
                      <input placeholder="Enter first name" name="first_name" aria-invalid={Boolean(fieldErrors.first_name)} aria-describedby="error-first_name"
                        id="first-name"
                        value={firstName}
                        onChange={(event) => setFirstName(event.target.value)}
                      />
                      {fieldError("first_name")}
                    </div>

                    <div className="student-form-group">
                      <label htmlFor="last-name">Last Name</label>
                      <input placeholder="Enter last name" name="last_name" aria-invalid={Boolean(fieldErrors.last_name)} aria-describedby="error-last_name"
                        id="last-name"
                        value={lastName}
                        onChange={(event) => setLastName(event.target.value)}
                      />
                      {fieldError("last_name")}
                    </div>

                    <div className="student-form-group">
                      <label htmlFor="email">Email <span className="student-required">*</span></label>
                      <FieldIcon kind="mail"><input placeholder="Enter email address" name="email" aria-invalid={Boolean(fieldErrors.email)} aria-describedby="error-email"
                        id="email"
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        required
                      /></FieldIcon>
                      {fieldError("email")}
                    </div>

                    <div className="student-form-group">
                      <label htmlFor="phone">Phone</label>
                      <FieldIcon kind="phone"><input placeholder="Enter phone number" name="phone" aria-invalid={Boolean(fieldErrors.phone)} aria-describedby="error-phone"
                        id="phone"
                        type="tel" inputMode="numeric" pattern="(?:[0-9]{10}|1[2-9][0-9]{2}[2-9][0-9]{6}|61[23478][0-9]{8}|91[1-9][0-9]{9})" maxLength={15} title="Enter 10 local digits, or include country code 91 (India), 1 (Canada/US), or 61 (Australia), without +." value={phone}
                        onChange={(event) => setPhone(event.target.value.replace(/[^0-9]/g, ""))}
                      /></FieldIcon>
                      {fieldError("phone")}
                    </div>

                    <div className="student-form-group">
                      <label htmlFor="address">Address</label>
                      <FieldIcon kind="pin"><textarea id="address" name="address" aria-invalid={Boolean(fieldErrors.address)} aria-describedby="error-address" rows={3} maxLength={1000} placeholder="House/street, locality, city, state/province" value={address} onChange={(event) => setAddress(event.target.value)} /></FieldIcon>
                      {fieldError("address")}
                    </div>
                    <div className="student-form-group">
                      <label htmlFor="postal-code">Postal / PIN Code {address.trim() && <span className="student-required">*</span>}</label>
                      <FieldIcon kind="pin"><input placeholder="Enter postal or PIN code" name="postal_code" aria-invalid={Boolean(fieldErrors.postal_code)} aria-describedby="error-postal_code" id="postal-code" maxLength={12} value={postalCode} onChange={event => setPostalCode(event.target.value)} required={Boolean(address.trim())} title="Enter a valid postal or PIN code containing digits." /></FieldIcon>
                      {fieldError("postal_code")}
                    </div>
                    <div className="student-form-group">
                      <label htmlFor="dob">Date of Birth</label>
                      <input name="date_of_birth" aria-invalid={Boolean(fieldErrors.date_of_birth)} aria-describedby="error-date_of_birth"
                        id="dob"
                        type="date"
                        max={admissionDate || undefined}
                        value={dateOfBirth}
                        onChange={(event) => setDateOfBirth(event.target.value)}
                      />
                      {fieldError("date_of_birth")}
                      <small>Must precede admission by the required minimum age.</small>
                    </div>

                    <div className="student-form-group">
                      <label htmlFor="admission-date">Admission Date</label>
                      <input name="admission_date" aria-invalid={Boolean(fieldErrors.admission_date)} aria-describedby="error-admission_date"
                        id="admission-date"
                        type="date"
                        min={dateOfBirth || undefined}
                        value={admissionDate}
                        onChange={(event) => setAdmissionDate(event.target.value)}
                      />
                      {fieldError("admission_date")}
                    </div>
                  </div>
                </section>

                <section className="student-form-section student-form-card">
                  <div className="student-section-heading">
                    <span>
                      <AdminIcon name="enrollments" size={18} />
                    </span>
                    <div>
                      <h2>Student Account & Admission</h2>
                      <p>Login credentials and college admission information.</p>
                    </div>
                  </div>

                  <div className="student-form-grid">
                    <div className="student-form-group">
                      <label htmlFor="username">Username <span className="student-required">*</span></label>
                      <FieldIcon kind="user"><input placeholder="Enter username" name="username" aria-invalid={Boolean(fieldErrors.username)} aria-describedby="error-username"
                        id="username"
                        value={displayedUsername}
                        autoComplete="off"
                        data-lpignore="true"
                        data-1p-ignore="true"
                        onChange={(event) => {
                          setUsername(event.target.value);
                          setUsernameManuallyEdited(true);
                        }}
                        required
                      /></FieldIcon>
                      {fieldError("username")}
                      <small>
                        Auto generated from the student&apos;s name. You can
                        edit it before creating the account.
                      </small>
                    </div>

                    <div className="student-form-group">
                      <label htmlFor="admission-number">Admission Number</label>
                      <input id="admission-number" value="Assigned automatically on save" readOnly aria-describedby="admission-number-help" />
                      <small id="admission-number-help">First four college letters (uppercase), followed by a unique number. Existing admission numbers stay unchanged.</small>
                    </div>

                    <PasswordField
                      iconToggle
                      id="password"
                      name="password"
                      error={fieldErrors.password}
                      label="Password"
                      placeholder="Enter password"
                      value={password}
                      onChange={setPassword}
                      autoComplete="new-password"
                      className="student-form-group"
                    />

                    <PasswordField
                      iconToggle
                      id="confirm-password"
                      name="confirm_password"
                      error={fieldErrors.confirm_password}
                      label="Confirm Password"
                      placeholder="Confirm password"
                      value={confirmPassword}
                      onChange={setConfirmPassword}
                      autoComplete="new-password"
                      className="student-form-group"
                    />
                  </div>
                </section>

              </div>
              <aside className="student-side-card">
                <h3><span className="student-create-info-icon" aria-hidden="true">i</span>Student &amp; Parent Setup</h3>
                <ul>
                  <li>
                    The student username is generated automatically from the
                    student&apos;s name.
                  </li>
                  <li>
                    For a new parent, the parent username is also generated
                    automatically and remains editable.
                  </li>
                  <li>
                    If the parent already has an LMS account, choose Select
                    Existing Parent instead of creating a duplicate account.
                  </li>
                  <li>
                    Parent-student linking is completed automatically when the
                    student is created.
                  </li>
                  <li>
                    You can add more than one parent or guardian before saving.
                  </li>
                </ul>
              </aside>
              <div className="student-form-card student-create-parent-section">
                <section className="student-form-section">
                  <div className="student-section-heading student-parent-heading">
                    <span>
                      <AdminIcon name="parents" size={18} />
                    </span>
                    <div>
                      <h2>Parent / Guardian Details</h2>
                      <p>
                        Create a new parent account or connect an existing
                        parent while creating this student.
                      </p>
                    </div>

                    <button
                      type="button"
                      className="student-parent-add"
                      onClick={addParent}
                    >
                      + Add Another Parent
                    </button>
                  </div>

                  <div className="student-parent-list">
                  {fieldError("parents")}
                    {parents.map((parent, index) => {
                      const parentUsername = parent.usernameManuallyEdited
                        ? parent.username
                        : buildUsernameSuggestion(
                            parent.firstName,
                            parent.lastName
                          );
                      const matches = filteredExistingParents(parent);

                      return (
                        <div className="student-parent-card" key={parent.key}>
                          <div className="student-parent-card-head">
                            <div>
                              <strong>Parent / Guardian {index + 1}</strong>
                              <small>
                                Choose whether this is a new or existing account.
                              </small>
                            </div>

                            {parents.length > 1 && (
                              <button
                                type="button"
                                className="student-parent-remove"
                                onClick={() => removeParent(parent.key)}
                              >
                                Remove
                              </button>
                            )}
                          </div>

                          <div className="student-parent-mode">
                            <button
                              type="button"
                              className={parent.mode === "new" ? "active" : ""}
                              aria-pressed={parent.mode === "new"}
                              onClick={() =>
                                updateParent(parent.key, {
                                  mode: "new",
                                  existingParentProfileId: "",
                                })
                              }
                            >
                              Create New Parent
                            </button>

                            <button
                              type="button"
                              className={
                                parent.mode === "existing" ? "active" : ""
                              }
                              aria-pressed={parent.mode === "existing"}
                              onClick={() =>
                                updateParent(parent.key, {
                                  mode: "existing",
                                })
                              }
                            >
                              Select Existing Parent
                            </button>
                          </div>

                          <div className="student-form-grid student-parent-top-grid">
                            <div className="student-form-group">
                              <label htmlFor={`parent-${parent.key}-relationship`}>Relationship</label>
                              <select id={`parent-${parent.key}-relationship`} name={`parents.${index}.relationship`} aria-invalid={Boolean(fieldErrors[`parents.${index}.relationship`])} aria-describedby={`error-${`parents.${index}.relationship`}`}
                                value={parent.relationship}
                                onChange={(event) =>
                                  updateParent(parent.key, {
                                    relationship:
                                      event.target.value as ParentDraft["relationship"],
                                  })
                                }
                              >
                                <option value="father">Father</option>
                                <option value="mother">Mother</option>
                                <option value="guardian">Guardian</option>
                                 <option value="legal_guardian">Legal Guardian</option>
                                <option value="other">Other</option>
                              </select>
                              {fieldError(`parents.${index}.relationship`)}
                            </div>
                          </div>

                          {parent.mode === "existing" ? (
                            <div className="student-existing-parent-area">
                              <div className="student-form-group">
                                <label>Search Existing Parent</label>
                                <input
                                  value={parent.existingSearch}
                                  placeholder="Search by name, username, email or phone"
                                  onChange={(event) =>
                                    updateParent(parent.key, {
                                      existingSearch: event.target.value,
                                    })
                                  }
                                />
                              </div>

                              <div className="student-form-group">
                                <label htmlFor={`parent-${parent.key}-parent_profile_id`}>Select Parent <span className="student-required">*</span></label>
                                <select id={`parent-${parent.key}-parent_profile_id`} name={`parents.${index}.parent_profile_id`} aria-invalid={Boolean(fieldErrors[`parents.${index}.parent_profile_id`])} aria-describedby={`error-${`parents.${index}.parent_profile_id`}`}
                                  value={parent.existingParentProfileId}
                                  onChange={(event) =>
                                    updateParent(parent.key, {
                                      existingParentProfileId:
                                        event.target.value,
                                    })
                                  }
                                  required
                                >
                                  <option value="">
                                    {parentOptionsLoading
                                      ? "Loading parents..."
                                      : "Select an Existing Parent"}
                                  </option>
                                  {matches.map((existingParent) => (
                                    <option
                                      value={
                                        existingParent.profile
                                          ?.parent_profile_id || ""
                                      }
                                      key={existingParent.id}
                                    >
                                      {existingParent.name} ·{" "}
                                      {existingParent.username}
                                      {existingParent.email
                                        ? ` · ${existingParent.email}`
                                        : ""}
                                      {existingParent.profile?.phone
                                        ? ` · ${existingParent.profile.phone}`
                                        : ""}
                                    </option>
                                  ))}
                                </select>
                                {fieldError(`parents.${index}.parent_profile_id`)}
                                <small>
                                  Only active parents from this college are
                                  available.
                                </small>
                              </div>
                            </div>
                          ) : (
                            <div className="student-form-grid">
                              <div className="student-form-group">
                                <label htmlFor={`parent-${parent.key}-first_name`}>First Name <span className="student-required">*</span></label>
                                <FieldIcon kind="user"><input placeholder="Enter first name" id={`parent-${parent.key}-first_name`} name={`parents.${index}.first_name`} aria-invalid={Boolean(fieldErrors[`parents.${index}.first_name`])} aria-describedby={`error-${`parents.${index}.first_name`}`}
                                  value={parent.firstName}
                                  onChange={(event) =>
                                    updateParent(parent.key, {
                                      firstName: event.target.value,
                                    })
                                  }
                                  required
                                /></FieldIcon>
                                {fieldError(`parents.${index}.first_name`)}
                              </div>

                              <div className="student-form-group">
                                <label htmlFor={`parent-${parent.key}-last_name`}>Last Name</label>
                                <FieldIcon kind="user"><input placeholder="Enter last name" id={`parent-${parent.key}-last_name`} name={`parents.${index}.last_name`} aria-invalid={Boolean(fieldErrors[`parents.${index}.last_name`])} aria-describedby={`error-${`parents.${index}.last_name`}`}
                                  value={parent.lastName}
                                  onChange={(event) =>
                                    updateParent(parent.key, {
                                      lastName: event.target.value,
                                    })
                                  }
                                /></FieldIcon>
                                {fieldError(`parents.${index}.last_name`)}
                              </div>

                              <div className="student-form-group">
                                <label htmlFor={`parent-${parent.key}-username`}>Username <span className="student-required">*</span></label>
                                <FieldIcon kind="user"><input placeholder="Enter username" id={`parent-${parent.key}-username`} name={`parents.${index}.username`} aria-invalid={Boolean(fieldErrors[`parents.${index}.username`])} aria-describedby={`error-${`parents.${index}.username`}`}

                                  value={parentUsername}
                                  autoComplete="off"
                                  data-lpignore="true"
                                  data-1p-ignore="true"
                                  onChange={(event) =>
                                    updateParent(parent.key, {
                                      username: event.target.value,
                                      usernameManuallyEdited: true,
                                    })
                                  }
                                  required
                                /></FieldIcon>
                                {fieldError(`parents.${index}.username`)}
                                <small>
                                  Auto generated from the parent&apos;s name and
                                  editable before saving.
                                </small>
                              </div>

                              <div className="student-form-group">
                                <label htmlFor={`parent-${parent.key}-email`}>Email <span className="student-required">*</span></label>
                                <FieldIcon kind="mail"><input placeholder="Enter email address" id={`parent-${parent.key}-email`} name={`parents.${index}.email`} aria-invalid={Boolean(fieldErrors[`parents.${index}.email`])} aria-describedby={`error-${`parents.${index}.email`}`}
                                  type="email"
                                  value={parent.email}
                                  onChange={(event) =>
                                    updateParent(parent.key, {
                                      email: event.target.value,
                                    })
                                  }
                                  required
                                /></FieldIcon>
                                {fieldError(`parents.${index}.email`)}
                              </div>

                              <div className="student-form-group">
                                <label htmlFor={`parent-${parent.key}-phone`}>Phone</label>
                                <FieldIcon kind="phone"><input placeholder="Enter phone number" id={`parent-${parent.key}-phone`} name={`parents.${index}.phone`} aria-invalid={Boolean(fieldErrors[`parents.${index}.phone`])} aria-describedby={`error-${`parents.${index}.phone`}`}
                                  type="tel" inputMode="numeric" pattern="(?:[0-9]{10}|1[2-9][0-9]{2}[2-9][0-9]{6}|61[23478][0-9]{8}|91[1-9][0-9]{9})" maxLength={15} title="Enter 10 local digits, or include country code 91 (India), 1 (Canada/US), or 61 (Australia), without +." value={parent.phone}
                                  onChange={(event) =>
                                    updateParent(parent.key, {
                                      phone: event.target.value.replace(/[^0-9]/g, ""),
                                    })
                                  }
                                /></FieldIcon>
                                {fieldError(`parents.${index}.phone`)}
                              </div>

                              <div className="student-form-group">
                                <label htmlFor={`parent-${parent.key}-occupation`}>Occupation</label>
                                <FieldIcon kind="occupation"><input placeholder="Enter occupation" id={`parent-${parent.key}-occupation`} name={`parents.${index}.occupation`} aria-invalid={Boolean(fieldErrors[`parents.${index}.occupation`])} aria-describedby={`error-${`parents.${index}.occupation`}`}
                                  value={parent.occupation}
                                  onChange={(event) =>
                                    updateParent(parent.key, {
                                      occupation: event.target.value,
                                    })
                                  }
                                /></FieldIcon>
                                {fieldError(`parents.${index}.occupation`)}
                              </div>

                              <PasswordField
                      iconToggle
                                id={`parent-password-${parent.key}`}
                                name={`parents.${index}.password`}
                                error={fieldErrors[`parents.${index}.password`]}
                                label="Password"
                      placeholder="Enter password"
                                value={parent.password}
                                onChange={(value) =>
                                  updateParent(parent.key, {
                                    password: value,
                                  })
                                }
                                autoComplete="new-password"
                                className="student-form-group"
                              />

                              <PasswordField
                      iconToggle
                                id={`parent-confirm-password-${parent.key}`}
                                name={`parents.${index}.confirm_password`}
                                error={fieldErrors[`parents.${index}.confirm_password`]}
                                label="Confirm Password"
                      placeholder="Confirm password"
                                value={parent.confirmPassword}
                                onChange={(value) =>
                                  updateParent(parent.key, {
                                    confirmPassword: value,
                                  })
                                }
                                autoComplete="new-password"
                                className="student-form-group"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>

                <div className="student-form-actions">
                  <button
                    type="button"
                    className="student-form-cancel"
                    onClick={() => router.push("/college-admin/students")}
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    className="student-form-submit"
                    disabled={loading}
                  >
                    {loading
                      ? "Creating..."
                      : "Create Student & Link Parent"}
                  </button>
                </div>
              </div>


            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
