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
import Link from "next/link";
import ParentIcon from "@/components/parent/ParentIcon";
import {RecordHeading} from "@/components/parent/ParentRecordUI";

import "../../student/dashboard/dashboard.css";
import "../../student/profile/profile-refresh.css";
import "../parent-records-refresh.css";
import "../parent-account-refresh.css";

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
  const [picturePreview,setPicturePreview]=useState("");
  const [failedPicture,setFailedPicture]=useState("");
  const [pictureError,setPictureError]=useState("");
  const pictureInput=useFeedbackFormRef<HTMLInputElement>(null);
  const saveLock=useFeedbackFormRef(false);
  useEffect(()=>{if(!picture){setPicturePreview("");return;}const url=URL.createObjectURL(picture);setPicturePreview(url);return()=>URL.revokeObjectURL(url);},[picture]);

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
    if (saveLock.current) return;
    const token = localStorage.getItem("parent_access_token");
    if (!token) { router.replace("/parent/login"); return; }
    saveLock.current=true;setSaving(true); setError(""); setSuccess("");setPictureError("");
    try {
      const response = await feedbackFetch(`${API_BASE}/api/accounts/parent/profile/`, {
        method: "PATCH",
        headers: {Authorization: `Bearer ${token}`, ...(data instanceof FormData ? {} : {"Content-Type":"application/json"})},
        body: data instanceof FormData ? data : JSON.stringify(data),
      }, feedbackFormRef.current);
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || "Unable to update profile.");
      setProfile(result.profile); cacheParent(result.profile);
      setPicture(null); if(pictureInput.current)pictureInput.current.value="";setSuccess("Profile updated successfully.");
      if (closeEditor) setEditing(false);
    } catch (err) { setError(err instanceof Error ? err.message : "Profile update failed."); }
    finally { saveLock.current=false;setSaving(false); }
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
          <div className="container-fluid sp-profile pp-profile pr-refresh">
            <RecordHeading title="Profile" description="Manage your personal information, linked children and account security."/>
            {error&&<div className="alert alert-danger" role="alert">{error}</div>}
            {success&&<div className="alert alert-success" role="status">{success}</div>}
            {loading?<div className="sp-panel sp-empty" role="status">Loading profile...</div>:!profile?<div className="sp-panel sp-empty">Profile unavailable. Refresh the page to try again.</div>:<>
              <section className="sp-panel sp-identity">
                <div className="sp-identity-main">
                  <div className="sp-avatar">{(picturePreview||profile.profile_picture)&&failedPicture!==(picturePreview||profile.profile_picture)?<img src={picturePreview||profile.profile_picture} alt="Parent profile" onError={()=>setFailedPicture(picturePreview||profile.profile_picture)}/>:avatarInitials(displayName)}</div>
                  <div className="sp-identity-copy"><span className="sp-kicker">PARENT ACCOUNT</span><h3>{formatPortalName(displayName)}</h3><p>{profile.organization||"College not specified"}</p><span className="sp-username">@{profile.username}</span><div className="sp-identity-tags"><span className="sp-tag sp-blue">{children.length} Linked {children.length===1?"Child":"Children"}</span></div></div>
                </div>
                <div className="sp-upload"><div className="sp-upload-head"><span className="sp-icon sp-blue"><ParentIcon name="profile"/></span><div><h5>Profile Picture</h5><p>JPG, PNG or WebP · Maximum 5 MB</p></div></div>
                  <label className="form-label" htmlFor="pp-picture">Choose a new picture</label>
                  <input ref={pictureInput} id="pp-picture" type="file" accept="image/jpeg,image/png,image/webp" className="form-control form-control-sm" disabled={saving} onChange={event=>{
                    const file=event.target.files?.[0]||null;setPictureError("");setSuccess("");setFailedPicture("");
                    if(file&&(file.size===0||file.size>5*1024*1024||!["image/jpeg","image/png","image/webp"].includes(file.type))){setPictureError("Choose a JPG, PNG or WebP image up to 5 MB.");setPicture(null);event.target.value="";return;}
                    setPicture(file);
                  }}/>
                  {pictureError&&<div className="text-danger small mt-2" role="alert">{pictureError}</div>}
                  <div className="sp-upload-actions">
                    <button type="button" className="btn btn-primary btn-sm" disabled={!picture||saving} onClick={()=>{if(picture){const data=new FormData();data.append("profile_picture",picture);void saveProfile(data);}}}>{saving?"Saving...":"Upload Picture"}</button>
                    {picture&&<button type="button" className="btn btn-outline-secondary btn-sm" disabled={saving} onClick={()=>{setPicture(null);setPictureError("");if(pictureInput.current)pictureInput.current.value="";}}>Cancel Selection</button>}
                    {profile.profile_picture&&<button type="button" className="btn btn-outline-secondary btn-sm" disabled={saving} onClick={()=>void saveProfile({remove_picture:true})}>Remove Picture</button>}
                  </div>
                </div>
              </section>
              <section className="sp-panel">
                <div className="sp-heading"><span className="sp-icon sp-red"><ParentIcon name="profile"/></span><div><h5>Parent Information</h5><p>Personal, account and contact details.</p></div><button type="button" className="btn btn-outline-primary btn-sm" disabled={saving} onClick={editing?()=>setEditing(false):beginEdit}>{editing?"Cancel":"Edit Profile"}</button></div>
                {!!profile.identity_review_fields?.length&&<div className="sp-note sp-amber pp-review" role="status">Please review: {profile.identity_review_fields.join(", ")}. Contact your college administrator for email or account identity corrections.</div>}
                {editing&&<form ref={feedbackFormRef} onSubmit={submitDetails} className="sp-info-group pp-editor">
                  <h6>Edit Personal Details</h6><div className="pp-edit-grid">{([["first_name","First Name",150],["last_name","Last Name",150],["phone","Phone",20],["occupation","Occupation",100]] as const).map(([key,label,max])=><div key={key}><label className="form-label" htmlFor={"parent-"+key}>{label}</label><input id={"parent-"+key} className="form-control" type={key==="phone"?"tel":"text"} maxLength={max} required={key==="first_name"} value={draft[key]} disabled={saving} onChange={event=>setDraft(current=>({...current,[key]:event.target.value}))}/></div>)}</div>
                  <p className="sp-footnote">Email, login username and linked-child information must be corrected by your college administrator.</p><div className="sp-upload-actions"><button type="submit" className="btn btn-primary btn-sm" disabled={saving}>{saving?"Saving...":"Save Changes"}</button><button type="button" className="btn btn-outline-secondary btn-sm" disabled={saving} onClick={()=>setEditing(false)}>Cancel</button></div>
                </form>}
                <div className="sp-info-layout"><div className="sp-info-group"><h6>Personal & Account Details</h6><dl className="sp-fields">{[["Full Name",formatPortalName(profile.name)],["Username",profile.username],["Occupation",profile.occupation],["College / Organization",profile.organization]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||"—"}</dd></div>)}</dl></div>
                  <div className="sp-contact"><h6>Contact Information</h6><dl className="sp-contact-list">{[["Email Address",profile.email],["Phone Number",profile.phone]].map(([label,value])=><div key={label}><span className="sp-icon sp-blue"><ParentIcon name="profile" size={16}/></span><div><dt>{label}</dt><dd>{value||"—"}</dd></div></div>)}</dl><p>Contact your college administrator for account identity corrections.</p></div>
                </div>
              </section>
              <section className="sp-panel"><div className="sp-heading"><span className="sp-icon sp-red"><ParentIcon name="children"/></span><div><h5>Linked Children <span className="sp-tag sp-blue">{children.length}</span></h5><p>Students connected to your parent account.</p></div><Link href="/parent/children" className="btn btn-outline-primary btn-sm">View All</Link></div>
                {children.length===0?<div className="sp-empty">No linked children found.</div>:<div className="sp-guardians">{children.map(child=><article key={child.student_profile_id} className="sp-guardian"><div className="sp-guardian-head"><span className="sp-icon sp-purple"><ParentIcon name="user"/></span><div><h6>{formatPortalName(child.name)}</h6><span className="sp-username">Student ID: {child.admission_number||child.student_profile_id}</span></div><span className="sp-tag sp-blue">{child.relationship_label||"Unspecified"}</span></div><dl className="sp-fields">{[["Roll Number",child.roll_number],["Class",child.classroom_name],["Section",child.section_name],["Relationship",child.relationship_label||"Unspecified"]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||"—"}</dd></div>)}</dl>{!!child.identity_review_fields?.length&&<div className="sp-note sp-amber">Details requiring review: {child.identity_review_fields.join(", ")}. Contact your college administrator.</div>}<div className="sp-upload-actions"><Link href={"/parent/children/"+child.student_profile_id} className="btn btn-outline-primary btn-sm">View Student <ParentIcon name="arrow" size={15}/></Link></div></article>)}</div>}
              </section>
            </>}
            <div className="sp-security"><ChangePasswordCard accessTokenKey="parent_access_token" refreshTokenKey="parent_refresh_token" userStorageKey="parent_user" loginPath="/parent/login" compactProfile/></div>
          </div>
        </div>
      </main>
    </div>
  );
}
