"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";
import { formatAdminName as formatPortalName } from "@/utils/adminFormat";

import { useEffect, useState, type FormEvent } from "react";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";
import { avatarInitials } from "@/utils/avatarInitials";
import { useRouter } from "next/navigation";

import ParentSidebar from "@/components/parent/ParentSidebar";
import ParentTopbar from "@/components/parent/ParentTopbar";
import ChangePasswordCard from "@/components/auth/ChangePasswordCard";
import AdminIcon from "@/components/college-admin/AdminIcon";

import "../../student/dashboard/dashboard.css";

const API_BASE = getApiBaseUrl();

interface ParentUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface ParentProfile {
  name: string;
  first_name: string;
  last_name: string;
  profile_picture: string;
  identity_review_fields?: string[];
  username: string;
  email: string;
  phone: string;
  occupation: string;
  organization: string | null;
}

interface Child {
  student_profile_id: number;
  name: string;
  admission_number: string;
  identity_review_fields?: string[];
  relationship_label: string;
  roll_number: string;
  classroom_name: string;
  section_name: string;
  relationship: string;
}

function getSavedParent() {
  if (typeof window === "undefined") {
    return {};
  }

  const savedParent = localStorage.getItem("parent_user");

  if (!savedParent) {
    return {};
  }

  try {
    return JSON.parse(savedParent);
  } catch {
    return {};
  }
}

export default function ParentProfilePage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();

  const [parent] = useState<ParentUser>(getSavedParent);
  const [profile, setProfile] = useState<ParentProfile | null>(null);
  const [children, setChildren] = useState<Child[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState({first_name:"", last_name:"", phone:"", occupation:""});
  const [picture, setPicture] = useState<File | null>(null);

  useEffect(() => {
    const token = localStorage.getItem("parent_access_token");
    let isMounted = true;

    if (!token) {
      router.replace("/parent/login");
      return;
    }

    const clearParentSession = () => {
      localStorage.removeItem("parent_access_token");
      localStorage.removeItem("parent_refresh_token");
      localStorage.removeItem("parent_user");
    };

    const fetchJson = async (url: string) => {
      const response = await feedbackFetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }, feedbackFormRef.current);

      if (response.status === 401) {
        clearParentSession();
        router.replace("/parent/login");
        throw new Error("Unauthorized");
      }

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result?.detail || "Unable to load profile."
        );
      }

      return result;
    };

    const loadProfile = async () => {
      try {
        const [profileResult, childrenResult] =
          await Promise.all([
            fetchJson(`${API_BASE}/api/accounts/parent/profile/`),
            fetchJson(`${API_BASE}/api/accounts/parent/children/`),
          ]);

        if (isMounted) {
          setProfile(profileResult.profile || null);
          if (profileResult.profile) cacheParent(profileResult.profile);
          setChildren(childrenResult.children || []);
        }
      } catch (err) {
        if (isMounted && err instanceof Error) {
          setError(
            err.message === "Unauthorized"
              ? ""
              : err.message
          );
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void loadProfile();

    return () => {
      isMounted = false;
    };
  }, [router]);

  function cacheParent(next: ParentProfile) {
    try {
      localStorage.setItem("parent_user", JSON.stringify({...getSavedParent(), name: next.name, organization: next.organization, profile_picture: next.profile_picture}));
      window.dispatchEvent(new Event("parent:profile-updated"));
    } catch { /* Local cache is optional. */ }
  }

  function beginEdit() {
    if (!profile) return;
    setDraft({first_name: profile.first_name || "", last_name: profile.last_name || "", phone: profile.phone || "", occupation: profile.occupation || ""});
    setEditing(true);
    setSuccess("");
    setError("");
  }

  async function saveProfile(data: FormData | typeof draft | {remove_picture: boolean}, closeEditor = false) {
    if (saving) return;
    const token = localStorage.getItem("parent_access_token");
    if (!token) { router.replace("/parent/login"); return; }
    setSaving(true); setError(""); setSuccess("");
    try {
      const response = await feedbackFetch(`${API_BASE}/api/accounts/parent/profile/`, {
        method: "PATCH",
        headers: {Authorization: `Bearer ${token}`, ...(data instanceof FormData ? {} : {"Content-Type":"application/json"})},
        body: data instanceof FormData ? data : JSON.stringify(data),
      }, feedbackFormRef.current);
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || "Unable to update profile.");
      setProfile(result.profile); cacheParent(result.profile);
      setPicture(null); setSuccess("Profile updated successfully.");
      if (closeEditor) setEditing(false);
    } catch (err) { setError(err instanceof Error ? err.message : "Profile update failed."); }
    finally { setSaving(false); }
  }

  function submitDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void saveProfile(draft, true);
  }

  const displayName = profile?.name || parent.name || parent.username || "Parent";

  return (
    <div className="student-dashboard portal-profile-refresh">
      <ParentSidebar />

      <main className="student-dashboard-main">
        <ParentTopbar
          name={
            profile?.name ||
            parent.name ||
            parent.username ||
            "Parent"
          }
          organization={
            profile?.organization ||
            parent.organization ||
            ""
          }
        />

        <div className="student-dashboard-content">
          <div className="container-fluid">

            <div className="mb-4">
              <h2 className="fw-bold mb-1">
                Profile
              </h2>

              <p className="text-muted mb-0">
                Manage your personal details and profile picture.
              </p>
            </div>

            {error && (
              <div className="alert alert-danger">
                {error}
              </div>
            )}

            {success && <div role="status" className="alert alert-success">{success}</div>}
            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading profile...
                </div>
              </div>
            ) : (
              <>
                <div className="card border-0 shadow-sm mb-4">
                  <div className="card-body p-4">
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4"><h5 className="fw-bold mb-0"><span className="portal-section-icon"><AdminIcon name="parents" size={17}/></span>Parent Information</h5>{profile && <button type="button" className="btn btn-outline-primary btn-sm" disabled={saving} onClick={editing ? () => setEditing(false) : beginEdit}>{editing ? "Cancel" : "Edit Profile"}</button>}</div>
                    {profile && <div className="d-flex align-items-start flex-wrap gap-3 border-bottom pb-4 mb-4 portal-profile-picture">
                      <div className="rounded-circle bg-light border d-flex align-items-center justify-content-center overflow-hidden" style={{width:96,height:96}}>{profile.profile_picture ? <img src={profile.profile_picture} alt="Parent profile" style={{width:"100%",height:"100%",objectFit:"cover"}} /> : <strong className="fs-3">{avatarInitials(displayName)}</strong>}</div>
                      <div className="flex-grow-1"><h6 className="fw-bold">Profile Picture</h6><input key={profile.profile_picture || "empty"} aria-label="Choose profile picture" type="file" accept="image/jpeg,image/png,image/webp" className="form-control form-control-sm" disabled={saving} onChange={event => {const file=event.target.files?.[0] || null; if(file && file.size>5*1024*1024){setError("Choose a picture up to 5 MB.");setPicture(null);event.target.value="";return;}setPicture(file);}}/><div className="form-text">JPG, PNG or WebP, up to 5 MB.</div><div className="d-flex gap-2 mt-2 flex-wrap"><button type="button" className="btn btn-primary btn-sm" disabled={!picture || saving} onClick={()=>{if(picture){const data=new FormData();data.append("profile_picture",picture);void saveProfile(data);}}}>Upload Picture</button>{profile.profile_picture && <button type="button" className="btn btn-outline-secondary btn-sm" disabled={saving} onClick={()=>void saveProfile({remove_picture:true})}>Remove Picture</button>}</div></div>
                    </div>}
                    {!!profile?.identity_review_fields?.length && <div className="alert alert-warning">Please review: {profile.identity_review_fields.join(", ")}. Contact your college administrator for email or account identity corrections.</div>}
                    {editing && profile && <form ref={feedbackFormRef} onSubmit={submitDetails} className="border rounded p-3 mb-4"><div className="row g-3">{([["first_name","First Name",150],["last_name","Last Name",150],["phone","Phone",20],["occupation","Occupation",100]] as const).map(([key,label,max])=><div className="col-md-6" key={key}><label className="form-label" htmlFor={"parent-"+key}>{label}</label><input id={"parent-"+key} className="form-control" type={key==="phone"?"tel":"text"} maxLength={max} required={key==="first_name"} value={draft[key]} disabled={saving} onChange={event=>setDraft(current=>({...current,[key]:event.target.value}))}/></div>)}</div><div className="form-text">Email, login username and linked-child information must be corrected by your college administrator.</div><button type="submit" className="btn btn-primary mt-3" disabled={saving}>{saving?"Saving...":"Save Changes"}</button></form>}

                    <div className="row g-3 portal-profile-field-grid">
                      <div className="col-md-6 col-xl-4">
                        <div className="text-muted small">
                          Name
                        </div>

                        <div className="fw-semibold">
                          {profile?.name || "-"}
                        </div>
                      </div>

                      <div className="col-md-6 col-xl-4">
                        <div className="text-muted small">
                          Username
                        </div>

                        <div className="fw-semibold">
                          {profile?.username || "-"}
                        </div>
                      </div>

                      <div className="col-md-6 col-xl-4">
                        <div className="text-muted small">
                          Email
                        </div>

                        <div className="fw-semibold">
                          {profile?.email || "-"}
                        </div>
                      </div>

                      <div className="col-md-6 col-xl-4">
                        <div className="text-muted small">
                          Phone
                        </div>

                        <div className="fw-semibold">
                          {profile?.phone || "-"}
                        </div>
                      </div>

                      <div className="col-md-6 col-xl-4">
                        <div className="text-muted small">
                          Occupation
                        </div>

                        <div className="fw-semibold">
                          {profile?.occupation || "-"}
                        </div>
                      </div>

                      <div className="col-md-6 col-xl-4">
                        <div className="text-muted small">
                          College/Organization
                        </div>

                        <div className="fw-semibold">
                          {profile?.organization || "-"}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card border-0 shadow-sm">
                  <div className="card-body p-4">
                    <h5 className="fw-bold mb-4"><span className="portal-section-icon"><AdminIcon name="students" size={17}/></span>Linked Children</h5>

                    {children.length === 0 ? (
                      <p className="text-muted mb-0">
                        No linked children found.
                      </p>
                    ) : (
                      <div className="row g-4">
                        {children.map((child) => (
                          <div
                            className="col-md-6 col-xl-4"
                            key={child.student_profile_id}
                          >
                            <div className="border rounded p-3 h-100">
                              <div className="d-flex justify-content-between align-items-start gap-3 mb-3">
                                <div>
                                  <h6 className="fw-bold mb-1">
                                    {formatPortalName(child.name)}
                                  </h6>

                                  <div className="text-muted">
                                    {child.admission_number ? "Student ID: "+child.admission_number : child.roll_number ? "Roll: "+child.roll_number : "Student ID: "+child.student_profile_id}
                                  </div>
                                </div>

                                <span className="badge bg-primary">Linked Student</span>
                              </div>

                              <div className="row g-3">
                                <div className="col-6">
                                  <div className="text-muted small">
                                    Roll Number
                                  </div>

                                  <div className="fw-semibold">
                                    {child.roll_number || "-"}
                                  </div>
                                </div>

                                <div className="col-6">
                                  <div className="text-muted small">
                                    Class
                                  </div>

                                  <div className="fw-semibold">
                                    {child.classroom_name || "-"}
                                  </div>
                                </div>

                                <div className="col-6">
                                  <div className="text-muted small">
                                    Section
                                  </div>

                                  <div className="fw-semibold">
                                    {child.section_name || "-"}
                                  </div>
                                </div>

                                <div className="col-6">
                                  <div className="text-muted small">
                                    Relationship
                                  </div>

                                  <div className="fw-semibold">
                                    {child.relationship_label || "Unspecified"}
                                  </div>
                                </div>
                              </div>
                              {!!child.identity_review_fields?.length && <p className="small text-warning-emphasis mt-3 mb-0">Details requiring review: {child.identity_review_fields.join(", ")}. Contact your college administrator.</p>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

      <ChangePasswordCard
        accessTokenKey="parent_access_token"
        refreshTokenKey="parent_refresh_token"
        userStorageKey="parent_user"
        loginPath="/parent/login"
        compactProfile
      />

          </div>
        </div>
      </main>
    </div>
  );
}
