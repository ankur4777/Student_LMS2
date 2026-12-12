"use client";
import { PortalEmptyIcon } from "@/components/portal/PortalEmptyActions";
import Link from "next/link";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import TeacherSidebar from "@/components/teacher/TeacherSidebar";
import TeacherTopbar from "@/components/teacher/TeacherTopbar";
import ChangePasswordCard from "@/components/auth/ChangePasswordCard";
import AdminIcon from "@/components/college-admin/AdminIcon";

import "../dashboard/dashboard.css";
import "./profile-refresh.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface TeacherUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface TeacherProfile {
  teacher_profile_id: number;
  name: string;
  username: string;
  email: string;
  organization: string | null;
  employee_id: string;
  phone: string;
  qualification: string;
  joining_date: string | null;
}

interface TeacherAssignment {
  teacher_assignment_id: number;
  subject_name: string;
  subject_code: string;
  classroom_name: string;
  section_name: string;
  academic_session: string;
}

interface Summary {
  active_assignments: number;
}

function getSavedTeacher() {
  if (typeof window === "undefined") {
    return {};
  }

  const savedTeacher = localStorage.getItem("teacher_user");

  if (!savedTeacher) {
    return {};
  }

  try {
    return JSON.parse(savedTeacher);
  } catch {
    return {};
  }
}

function formatValue(value?: string | number | null) {
  if (value === undefined || value === null || value === "") {
    return "-";
  }

  return value;
}

export default function TeacherProfilePage() {
  const router = useRouter();

  const [teacher] = useState<TeacherUser>(getSavedTeacher);
  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [summary, setSummary] = useState<Summary>({
    active_assignments: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const clearTeacherSession = useCallback(() => {
    localStorage.removeItem("teacher_access_token");
    localStorage.removeItem("teacher_refresh_token");
    localStorage.removeItem("teacher_user");
  }, []);

  const getToken = useCallback(() => {
    const token = localStorage.getItem("teacher_access_token");

    if (!token) {
      router.replace("/teacher/login");
      return "";
    }

    return token;
  }, [router]);

  useEffect(() => {
    let isMounted = true;

    const loadProfile = async () => {
      try {
        const token = getToken();

        if (!token) {
          return;
        }

        const response = await fetch(
          `${API_BASE}/api/accounts/teacher/profile/`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (response.status === 401) {
          clearTeacherSession();
          router.replace("/teacher/login");
          return;
        }

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result?.detail || "Unable to load profile."
          );
        }

        if (isMounted) {
          setProfile(result.profile || null);
          setAssignments(result.assignments || []);
          setSummary(
            result.summary || {
              active_assignments: 0,
            }
          );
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
  }, [clearTeacherSession, getToken, router]);

  const displayName = profile?.name || profile?.username || teacher.name || teacher.username || "Teacher";
  const initials = displayName.trim().split(/\s+/).slice(0,2).map(part=>part.charAt(0).toUpperCase()).join("") || "T";
  const fields = [
    {label:"Full Name",value:profile?.name},
    {label:"Username",value:profile?.username},
    {label:"Employee ID",value:profile?.employee_id},
    {label:"Qualification",value:profile?.qualification},
    {label:"College / Organization",value:profile?.organization},
    {label:"Joining Date",value:profile?.joining_date},
  ];

  return (
    <div className="teacher-dashboard portal-profile-refresh">
      <TeacherSidebar />
      <main className="teacher-dashboard-main">
        <TeacherTopbar name={displayName} organization={profile?.organization || teacher.organization || ""}/>
        <div className="teacher-dashboard-content">
          <div className="container-fluid tp-profile">
            <div className="mb-4">
              <h2 className="fw-bold mb-1">Profile</h2>
              <p className="text-muted mb-0">Manage your account security and view your academic assignments.</p>
            </div>
            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            {loading ? <div className="tp-panel tp-empty" role="status">Loading profile...</div> : profile ? <>
              <section className="tp-identity" aria-label="Teacher profile overview">
                <div className="tp-identity-main">
                  <div className="tp-avatar" aria-hidden="true">{initials}</div>
                  <div className="tp-identity-text">
                    <span className="tp-role">TEACHER ACCOUNT</span>
                    <h3>{displayName}</h3>
                    <p>{profile.organization || "Teacher Portal"}{profile.employee_id ? " · Employee ID: " + profile.employee_id : ""}</p>
                    <span className="tp-username">@{profile.username || teacher.username || "teacher"}</span>
                  </div>
                </div>
                <div className="tp-assignment-summary">
                  <span className="tp-summary-icon"><AdminIcon name="assignments" size={22}/></span>
                  <div><small>Active Assignments</small><strong>{summary.active_assignments}</strong></div>
                  <Link href="/teacher/classes" className="btn btn-outline-primary btn-sm">My Classes <span aria-hidden="true">→</span></Link>
                </div>
              </section>
              <section className="tp-panel" aria-labelledby="tp-info-heading">
                <div className="tp-heading"><span className="tp-icon"><AdminIcon name="teachers" size={20}/></span><div><h5 id="tp-info-heading">Teacher Information</h5><p>Your personal, contact and employment details.</p></div><span className="tp-readonly">View only</span></div>
                <div className="tp-info-layout">
                  <div className="tp-info-group">
                    <h6>Account & Academic Details</h6>
                    <dl className="tp-fields">
                      {fields.map(field=><div key={field.label}><dt>{field.label}</dt><dd>{formatValue(field.value)}</dd></div>)}
                    </dl>
                  </div>
                  <div className="tp-contact">
                    <h6>Contact Information</h6>
                    <dl>
                      <div><span className="tp-contact-icon"><AdminIcon name="mail" size={18}/></span><div><dt>Email Address</dt><dd>{formatValue(profile.email)}</dd></div></div>
                      <div><span className="tp-contact-icon"><AdminIcon name="phone" size={18}/></span><div><dt>Phone Number</dt><dd>{formatValue(profile.phone)}</dd></div></div>
                    </dl>
                    <p>Contact your college administrator if any profile information needs to be updated.</p>
                  </div>
                </div>
              </section>
              <section className="tp-panel" aria-labelledby="tp-assignment-heading">
                <div className="tp-heading"><span className="tp-icon"><AdminIcon name="assignments" size={20}/></span><div><div className="tp-title-row"><h5 id="tp-assignment-heading">Teaching Assignments</h5><span className="tp-count">{assignments.length} total</span></div><p>Classes and subjects currently assigned to you.</p></div><Link href="/teacher/classes" className="btn btn-outline-primary btn-sm tp-header-action">My Classes</Link></div>
                {!assignments.length ? <div className="tp-empty"><PortalEmptyIcon/><strong>No active teaching assignments</strong><span>Your assigned classes will appear here.</span></div> :
                  <div className="tp-assignment-table">
                    <table>
                      <thead><tr><th scope="col">Subject</th><th scope="col">Subject Code</th><th scope="col">Class</th><th scope="col">Section</th><th scope="col">Academic Session</th></tr></thead>
                      <tbody>{assignments.map(assignment=><tr key={assignment.teacher_assignment_id}>
                        <td><div className="tp-subject"><span className="tp-subject-icon"><AdminIcon name="subjects" size={18}/></span><strong>{formatValue(assignment.subject_name)}</strong></div></td>
                        <td><span className="tp-code">{formatValue(assignment.subject_code)}</span></td>
                        <td>{formatValue(assignment.classroom_name)}</td>
                        <td>{formatValue(assignment.section_name)}</td>
                        <td>{formatValue(assignment.academic_session)}</td>
                      </tr>)}</tbody>
                    </table>
                  </div>
                }
              </section>
            </> : !error && <div className="tp-panel tp-empty">Profile information is not available. Contact your college administrator.</div>}
            <section className="tp-security" aria-label="Account security">
              <ChangePasswordCard accessTokenKey="teacher_access_token" refreshTokenKey="teacher_refresh_token" userStorageKey="teacher_user" loginPath="/teacher/login" compactProfile/>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
