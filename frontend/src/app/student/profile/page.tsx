"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";

import { avatarInitials } from "@/utils/avatarInitials";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import StudentSidebar from "@/components/student/studentsidebar";
import StudentTopbar from "@/components/student/studentTopbar";
import ChangePasswordCard from "@/components/auth/ChangePasswordCard";
import AdminIcon from "@/components/college-admin/AdminIcon";

import "../dashboard/dashboard.css";
import "./profile-refresh.css";
import { formatAdminDate } from "@/utils/adminFormat";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface StudentUser {
  username?: string;
  name?: string;
  organization?: string;
  profile_picture?: string;
}

interface StudentProfile {
  student_profile_id: number;
  name: string;
  username: string;
  email: string;
  organization: string | null;
  admission_number: string;
  phone: string;
  address: string;
  postal_code?: string;
  institution_region?: {region: string; country_name: string; locale: string; display_currency: string};
  date_of_birth: string | null;
  date_review_warning?: string;
  identity_review_fields?: string[];
  admission_date: string | null;
  profile_picture: string;
}

interface ParentDetails {
  name: string;
  relationship: string;
  relationship_label: string;
  email: string;
  phone: string;
  occupation: string;
  identity_review_fields?: string[];
}

interface Enrollment {
  roll_number: string;
  classroom_name: string;
  section_name: string;
  is_active: boolean;
  enrolled_at: string;
}

function getSavedStudent() {
  if (typeof window === "undefined") {
    return {};
  }

  const savedStudent = localStorage.getItem("student_user");

  if (!savedStudent) {
    return {};
  }

  try {
    return JSON.parse(savedStudent);
  } catch {
    return {};
  }
}

// Presentation only: preserve explicitly mixed-case names and acronyms.
function displayCase(value?: string | null) {
  const input = (value || "").trim();
  if (input !== input.toLocaleLowerCase()) return input;
  return input.replace(/(^|[\s-])([\p{L}])/gu, (_, separator, letter) => separator + letter.toLocaleUpperCase());
}

function formatValue(value?: string | number | null) {
  if (value === undefined || value === null || value === "") {
    return "-";
  }

  return value;
}

export default function StudentProfilePage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();

  const [student] = useState<StudentUser>(getSavedStudent);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [parents, setParents] = useState<ParentDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pictureFile, setPictureFile] = useState<File | null>(null);
  const [picturePreview, setPicturePreview] = useState("");
  const [uploadingPicture, setUploadingPicture] = useState(false);
  const [pictureMessage, setPictureMessage] = useState("");
  const [pictureError,setPictureError]=useState("");
  const [failedPicture,setFailedPicture]=useState("");
  const [refreshKey,setRefreshKey]=useState(0);
  const pictureInput=useFeedbackScopeRef<HTMLInputElement>(null);
  const uploadLock=useFeedbackScopeRef(false);
  useEffect(()=>()=>{if(picturePreview.startsWith("blob:"))URL.revokeObjectURL(picturePreview);},[picturePreview]);

  const clearStudentSession = useCallback(() => {
    localStorage.removeItem("student_access_token");
    localStorage.removeItem("student_refresh_token");
    localStorage.removeItem("student_user");
  }, []);

  const getToken = useCallback(() => {
    const token = localStorage.getItem("student_access_token");

    if (!token) {
      router.replace("/student/login");
      return "";
    }

    return token;
  }, [router]);

  useEffect(() => {
    let isMounted = true;

    const loadProfile = async () => {
      setLoading(true);setError("");
      try {
        const token = getToken();

        if (!token) {
          return;
        }

        const response = await feedbackFetch(
          `${API_BASE}/api/accounts/student/profile/`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            cache:"no-store",
          }, feedbackScopeRef.current
        );

        if (response.status === 401) {
          clearStudentSession();
          router.replace("/student/login");
          return;
        }

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result?.detail || "Unable to load profile."
          );
        }

        if (isMounted) {
          const loadedProfile = result.profile || null;
          setProfile(loadedProfile);
          setEnrollment(result.enrollment || null);
          setParents(result.parents || []);

          if (loadedProfile) {
            try {
              const saved = JSON.parse(
                localStorage.getItem("student_user") || "{}"
              );
              localStorage.setItem(
                "student_user",
                JSON.stringify({
                  ...saved,
                  name: loadedProfile.name,
                  organization: loadedProfile.organization,
                  profile_picture:
                    loadedProfile.profile_picture || "",
                })
              );
              window.dispatchEvent(
                new Event("student:profile-updated")
              );
            } catch {
              // Ignore invalid cached user data.
            }
          }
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

    void loadProfile();

    return () => {
      isMounted = false;
    };
  }, [clearStudentSession, getToken, router, refreshKey]);

  const handlePictureChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    if(uploadLock.current)return;
    const file = event.target.files?.[0] || null;
    setPictureFile(null);
    setPicturePreview("");
    setFailedPicture("");
    setPictureMessage("");
    setPictureError("");

    if (!file) {
      setPictureFile(null);
      setPicturePreview("");
      return;
    }

    if (
      !["image/jpeg", "image/png", "image/webp"].includes(
        file.type
      )
    ) {
      setPictureError("Please choose a JPG, PNG, or WebP image.");
      event.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setPictureError("Profile picture must be 5 MB or smaller.");
      event.target.value = "";
      return;
    }


    setPictureFile(file);
    setPicturePreview(URL.createObjectURL(file));
  };

  const uploadProfilePicture = async () => {
    if(uploadLock.current)return;
    if (!pictureFile) {
      setPictureError("Please choose a profile picture first.");
      return;
    }

    const token = getToken();
    if (!token) {
      return;
    }

    try {
      uploadLock.current=true;
      setUploadingPicture(true);
      setPictureError("");
      setPictureMessage("");

      const formData = new FormData();
      formData.append("profile_picture", pictureFile);

      const response = await feedbackFetch(
        `${API_BASE}/api/accounts/student/profile/`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        }, feedbackScopeRef.current
      );

      if (response.status === 401) {
        clearStudentSession();
        router.replace("/student/login");
        return;
      }

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result?.detail || "Unable to update profile picture."
        );
      }

      const nextPicture = result.profile_picture || "";

      setProfile((current) =>
        current
          ? {
              ...current,
              profile_picture: nextPicture,
            }
          : current
      );


      setPictureFile(null);
      setPicturePreview("");
      setFailedPicture("");
      if(pictureInput.current)pictureInput.current.value="";
      setPictureMessage(
        result.message || "Profile picture updated successfully."
      );

      try {
        const saved = JSON.parse(
          localStorage.getItem("student_user") || "{}"
        );
        localStorage.setItem(
          "student_user",
          JSON.stringify({
            ...saved,
            profile_picture: nextPicture,
          })
        );
        window.dispatchEvent(
          new Event("student:profile-updated")
        );
      } catch {
        // Ignore invalid cached user data.
      }
    } catch (err) {
      if (err instanceof Error) {
        setPictureError(err.message);
      }
    } finally {
      uploadLock.current=false;
      setUploadingPicture(false);
    }
  };

  const displayName = displayCase(profile?.name || student.name || student.username || "Student");
  const avatarUrl=picturePreview||profile?.profile_picture||"";
  const fields=[["Full Name",displayCase(profile?.name)],["Username",profile?.username],["Admission Number",profile?.admission_number],["Roll Number",enrollment?.roll_number],["Date of Birth",formatAdminDate(profile?.date_of_birth)],["Admission Date",formatAdminDate(profile?.admission_date)],["College / Organization",profile?.organization]];
  const cancelPicture=()=>{setPictureFile(null);setPicturePreview("");setPictureError("");setPictureMessage("");if(pictureInput.current)pictureInput.current.value="";};

  return (
    <div ref={feedbackScopeRef} className="student-dashboard portal-profile-refresh">
      <StudentSidebar />

      <main className="student-dashboard-main">
        <StudentTopbar
          name={displayName}
          organization={
            profile?.organization ||
            student.organization ||
            ""
          }
        />

        <div className="student-dashboard-content">
          <div className="container-fluid sp-profile">
            <header className="sp-intro"><h2>Profile</h2><p>Manage your profile picture and account security, and review your academic information.</p></header>
            {error&&<div className="alert alert-danger sp-feedback" role="alert"><span>{error}</span><button type="button" className="btn btn-outline-danger btn-sm" disabled={loading} onClick={()=>setRefreshKey(key=>key+1)}>Try Again</button></div>}
            {loading?<div className="sp-panel sp-empty" role="status">Loading profile...</div>:profile?<>
              <section className="sp-panel sp-identity" aria-label="Student profile overview">
                <div className="sp-identity-main">
                  <div className="sp-avatar">{avatarUrl&&failedPicture!==avatarUrl?<img src={avatarUrl} alt="Student profile" onError={()=>setFailedPicture(avatarUrl)}/>:<span aria-hidden="true">{avatarInitials(displayName)}</span>}</div>
                  <div className="sp-identity-copy"><span className="sp-kicker">STUDENT ACCOUNT</span><h3>{displayName}</h3><p>{profile.organization||"Student Portal"}{profile.admission_number?" · Admission No. "+profile.admission_number:""}</p><span className="sp-username">@{profile.username||student.username||"student"}</span><div className="sp-identity-tags">{enrollment&&<><span className="sp-tag sp-blue">Class {formatValue(enrollment.classroom_name)} · Section {formatValue(enrollment.section_name)}</span><span className={`sp-tag ${enrollment.is_active?"sp-green":"sp-slate"}`}><i aria-hidden="true"/>{enrollment.is_active?"Active Enrollment":"Inactive Enrollment"}</span></>}</div></div>
                </div>
                <div className="sp-upload">
                  <div className="sp-upload-head"><span className="sp-icon sp-blue"><AdminIcon name="edit" size={18}/></span><div><h5>Profile Picture</h5><p>JPG, PNG or WebP · Maximum 5 MB</p></div></div>
                  <label className="form-label small" htmlFor="sp-picture-file">Choose a new picture</label>
                  <input ref={pictureInput} id="sp-picture-file" className="form-control" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingPicture} onChange={handlePictureChange} aria-describedby={pictureError?"sp-picture-error":undefined} aria-invalid={!!pictureError}/>
                  <div className="sp-upload-actions"><button type="button" className="btn btn-primary btn-sm" disabled={!pictureFile||uploadingPicture} onClick={()=>void uploadProfilePicture()}><AdminIcon name="edit" size={15}/>{uploadingPicture?"Uploading...":"Update Profile Picture"}</button>{pictureFile&&<button type="button" className="btn btn-outline-secondary btn-sm" disabled={uploadingPicture} onClick={cancelPicture}>Cancel</button>}</div>
                  {pictureError&&<div id="sp-picture-error" className="sp-note sp-red" role="alert">{pictureError}</div>}
                  {pictureMessage&&<div className="sp-note sp-green" role="status">{pictureMessage}</div>}
                </div>
              </section>
              <section className="sp-panel" aria-labelledby="sp-info-heading">
                <div className="sp-heading"><span className="sp-icon sp-red"><AdminIcon name="students" size={20}/></span><div><h5 id="sp-info-heading">Student Information</h5><p>Personal, admission and contact details.</p></div><span className="sp-tag sp-slate">View only</span></div>
                <div className="sp-info-layout">
                  <div className="sp-info-group"><h6>Personal & Admission Details</h6><dl className="sp-fields">{fields.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{formatValue(value)}</dd></div>)}</dl>{profile.date_review_warning&&<div className="sp-note sp-red">Date information requires review. Contact your college administrator.</div>}</div>
                  <div className="sp-contact"><h6>Contact Information</h6><dl className="sp-contact-list">
                    <div><span className="sp-icon sp-blue"><AdminIcon name="mail" size={17}/></span><div><dt>Email Address</dt><dd>{formatValue(profile.email)}</dd></div></div>
                    <div><span className="sp-icon sp-blue"><AdminIcon name="phone" size={17}/></span><div><dt>Phone Number</dt><dd>{formatValue(profile.phone)}</dd></div></div>
                    <div><span className="sp-icon sp-blue"><AdminIcon name="documents" size={17}/></span><div><dt>Residential Address</dt><dd className="sp-address">{formatValue(profile.address)}</dd>{profile.postal_code&&<p>Postal / ZIP / PIN code: {profile.postal_code}</p>}</div></div>
                  </dl>{profile.institution_region&&<p>Institution region: {profile.institution_region.country_name} ({profile.institution_region.display_currency}). Your residential address is independent of institution location.</p>}
                  {!!profile.identity_review_fields?.length&&<div className="sp-note sp-amber" role="status">Please contact your college administrator to review: {profile.identity_review_fields.join(", ")}.</div>}
                  <p>Contact your college administrator if your profile details need to be updated.</p></div>
                </div>
              </section>
              <section className="sp-panel" aria-labelledby="sp-guardian-heading">
                <div className="sp-heading"><span className="sp-icon sp-red"><AdminIcon name="parents" size={20}/></span><div><h5 id="sp-guardian-heading">Parent / Guardian Information <span className="sp-tag sp-blue">{parents.length} linked</span></h5><p>Your linked parent and guardian contact details.</p></div></div>
                {parents.length?<div className="sp-guardians">{parents.map((parent,index)=><article className="sp-guardian" key={index}><div className="sp-guardian-head"><span className="sp-icon sp-purple"><AdminIcon name="parents" size={19}/></span><div><h6>{formatValue(displayCase(parent.name))}</h6><span className="sp-tag sp-slate">{formatValue(parent.relationship_label||parent.relationship)}</span></div></div><dl className="sp-fields">{[["Phone",parent.phone],["Email",parent.email],["Occupation",displayCase(parent.occupation)]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{formatValue(value)}</dd></div>)}</dl>{!!parent.identity_review_fields?.length&&<div className="sp-note sp-amber">Guardian details need review: {parent.identity_review_fields.join(", ")}.</div>}</article>)}</div>:<div className="sp-empty"><AdminIcon name="parents" size={26}/><strong>No linked guardians</strong><span>No parent or guardian details are linked to your profile.</span></div>}
              </section>
              <section className="sp-panel" aria-labelledby="sp-academic-heading">
                <div className="sp-heading"><span className="sp-icon sp-red"><AdminIcon name="classes" size={20}/></span><div><h5 id="sp-academic-heading">Academic Information</h5><p>Current class, section and enrollment records.</p></div></div>
                {enrollment?<><dl className="sp-academic-grid"><div><dt>Class</dt><dd>{formatValue(enrollment.classroom_name)}</dd></div><div><dt>Section</dt><dd>{formatValue(enrollment.section_name)}</dd></div><div><dt>Enrollment Status</dt><dd><span className={`sp-tag ${enrollment.is_active?"sp-green":"sp-slate"}`}><i aria-hidden="true"/>{enrollment.is_active?"Active":"Inactive"}</span></dd></div><div><dt>Class Enrollment Recorded On</dt><dd>{formatAdminDate(enrollment.enrolled_at)}</dd></div></dl><p className="sp-footnote">Class enrollment may be recorded after institution admission.</p></>:<div className="sp-empty"><AdminIcon name="classes" size={26}/><strong>No active enrollment found</strong><span>Contact your college administrator for enrollment information.</span></div>}
              </section>
            </>:!error?<div className="sp-panel sp-empty">Profile information is not available. Contact your college administrator.</div>:null}
            <section className="sp-security" aria-label="Account security">
              <ChangePasswordCard accessTokenKey="student_access_token" refreshTokenKey="student_refresh_token" userStorageKey="student_user" loginPath="/student/login" compactProfile/>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
