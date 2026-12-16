"use client";
import AttendanceExport from "@/components/attendance/AttendanceExport";
import { formatUiLabel } from "@/utils/uiLabel";
import { formatAdminDate, formatAdminTime } from "@/utils/adminFormat";
import ManagementSummary from "@/components/college-admin/ManagementSummary";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";

import "../../../../teacher/dashboard/dashboard.css";
import "../../../detail-pages.css";
import "../../../manage-pages.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface AttendanceSession {
  id: number;
  date: string;
  start_time: string | null;
  end_time: string | null;
  topic: string;
  teacher_id: number;
  teacher_name: string;
  subject_id: number;
  subject_name: string;
  class_id: number;
  class_name: string;
  section_id: number;
  section_name: string;
  academic_session_id: number;
  academic_session_name: string;
  total_students: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  attendance_percentage: number | null;
}

interface StudentRecord {
  attendance_id: number;
  student_id: number;
  student_name: string;
  username: string;
  enrollment_id: number | null;
  roll_number: string;
  status: string;
  remarks: string;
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

function attendanceTone(status: string) {
  switch (status.toLowerCase()) {
    case "present": return "present";
    case "absent": return "absent";
    case "late": return "late";
    case "excused": return "excused";
    default: return "neutral";
  }
}

export default function CollegeAdminAttendanceSessionPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [session, setSession] = useState<AttendanceSession | null>(null);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const clearSession = useCallback(() => {
    localStorage.removeItem("college_admin_access_token");
    localStorage.removeItem("college_admin_refresh_token");
    localStorage.removeItem("college_admin_user");
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadSession = async () => {
      const token = localStorage.getItem("college_admin_access_token");

      if (!token) {
        router.replace("/college-admin/login");
        return;
      }

      try {
        const response = await fetch(
          `${API_BASE}/api/attendance/college-admin/sessions/${params.id}/`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (response.status === 401) {
          clearSession();
          router.replace("/college-admin/login");
          return;
        }

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result.detail || "Unable to load attendance session."
          );
        }

        if (isMounted) {
          setSession(result.session);
          setStudents(result.students || []);
        }
      } catch (err) {
        if (isMounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load attendance session."
          );
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void loadSession();

    return () => {
      isMounted = false;
    };
  }, [clearSession, params.id, router]);

  return (
    <div className="teacher-dashboard college-detail-redesign college-manage-redesign detail-attendance-sessions">
      <CollegeAdminSidebar />

      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={admin.organization || ""}
        />

        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <div className="d-flex justify-content-between align-items-center mb-4 college-detail-page-heading">
              <div>
                <h2 className="fw-bold mb-1 college-detail-title">
                  Attendance Session Details
                </h2>
                <p className="text-muted mb-0">
                  Read-only attendance records for this session.
                </p>
              </div>

              <div className="d-flex align-items-center flex-wrap gap-2">
                <AttendanceExport disabled={loading||!!error||!session||students.length===0} getReport={()=>({
                  title:"Attendance Session Register",filename:`attendance-session-${session?.id||params.id}`,
                  details:[["College",admin.organization||""],["Date",session?.date],["Start Time",session?.start_time],["End Time",session?.end_time],["Teacher",session?.teacher_name],["Subject",session?.subject_name],["Class",session?.class_name],["Section",session?.section_name],["Academic Session",session?.academic_session_name],["Topic",session?.topic],["Total Students",session?.total_students],["Present (including late)",(session?.present??0)+(session?.late??0)],["Late (subset)",session?.late],["Absent",session?.absent],["Excused",session?.excused],["Attendance",session?.attendance_percentage==null?"N/A":`${session.attendance_percentage}%`]],
                  headers:["Student","Username","Roll Number","Status","Remarks"],
                  rows:students.map(record=>[record.student_name,record.username,record.roll_number,formatUiLabel(record.status),record.remarks]),
                })}/>
                <Link href="/college-admin/attendance" className="btn btn-outline-secondary manage-back-button"><AdminIcon name="back" size={16}/> Back to Attendance</Link>
              </div>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            {loading && (
              <div className="card border-0 shadow-sm">
                <div className="card-body p-4">Loading session...</div>
              </div>
            )}

            {!loading && session && (
              <>
                <ManagementSummary items={[
                  {label:"Total Students",value:session.total_students,icon:"students",tone:"blue"},
                  {label:"Present (incl. late)",value:session.present+session.late,icon:"status",tone:"green"},
                  {label:"Absent",value:session.absent,icon:"students",tone:"red"},
                  {label:"Late (subset)",value:session.late,icon:"pending",tone:"amber"},
                  {label:"Excused",value:session.excused,icon:"documents",tone:"purple"},
                  {label:"Attendance %",value:session.attendance_percentage == null ? "N/A" : `${session.attendance_percentage}%`,icon:"attendance",tone:session.attendance_percentage == null ? "slate" : session.attendance_percentage >= 80 ? "green" : session.attendance_percentage >= 60 ? "amber" : "red"}
                ]}/>

                <div className="card border-0 shadow-sm mb-4">
                  <div className="card-body">
                    <h5 className="college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="calendar" size={17}/></span><span>Session Information</span></h5>
                    <div className="attendance-session-info">
                      <div className="attendance-session-field">
                        <div className="college-detail-field-label"><AdminIcon name="calendar" size={15}/><span>Date</span></div>
                        <strong>{formatAdminDate(session.date)}</strong>
                      </div>
                      <div className="attendance-session-field">
                        <div className="college-detail-field-label"><AdminIcon name="pending" size={15}/><span>Time</span></div>
                        <strong>
                          {session.start_time || session.end_time ? `${formatAdminTime(session.start_time)} – ${formatAdminTime(session.end_time)}` : "—"}
                        </strong>
                      </div>
                      <div className="attendance-session-field">
                        <div className="college-detail-field-label"><AdminIcon name="teachers" size={15}/><span>Teacher</span></div>
                        <strong>
                          <Link
                            className="lms-entity-link"
                            href={`/college-admin/teachers/${session.teacher_id}`}
                          >
                            {session.teacher_name}
                          </Link>
                        </strong>
                      </div>
                      <div className="attendance-session-field">
                        <div className="college-detail-field-label"><AdminIcon name="subjects" size={15}/><span>Subject</span></div>
                        <strong>
                          <Link
                            className="lms-entity-link"
                            href={`/college-admin/subjects/${session.subject_id}/edit`}
                          >
                            {session.subject_name}
                          </Link>
                        </strong>
                      </div>
                      <div className="attendance-session-field">
                        <div className="college-detail-field-label"><AdminIcon name="classes" size={15}/><span>Class / Section</span></div>
                        <strong>
                          <Link
                            className="lms-entity-link"
                            href={`/college-admin/classes/${session.class_id}/edit`}
                          >
                            {session.class_name}
                          </Link>{" "}
                          /{" "}
                          <Link
                            className="lms-entity-link lms-entity-link-muted"
                            href={`/college-admin/classes/${session.class_id}/edit`}
                          >
                            {session.section_name}
                          </Link>
                        </strong>
                      </div>
                      <div className="attendance-session-field">
                        <div className="college-detail-field-label"><AdminIcon name="calendar" size={15}/><span>Academic Session</span></div>
                        <strong>
                          <Link
                            className="lms-entity-link"
                            href={`/college-admin/academic-sessions/${session.academic_session_id}/edit`}
                          >
                            {session.academic_session_name}
                          </Link>
                        </strong>
                      </div>
                      <div className="attendance-session-field attendance-session-topic">
                        <div className="college-detail-field-label"><AdminIcon name="documents" size={15}/><span>Topic</span></div>
                        <strong>{session.topic || "-"}</strong>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card border-0 shadow-sm attendance-session-records">
                  <div className="manage-directory-heading"><h5 className="college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="attendance" size={17}/></span><span>Student Attendance Records</span></h5><span className="manage-directory-count">{students.length} {students.length===1?"Record":"Records"}</span></div>
                    <div className="table-responsive">
                      <table className="table align-middle college-detail-table attendance-session-table" aria-label="Student attendance records">
                        <thead>
                          <tr>
                            <th scope="col">Student</th>
                            <th scope="col">Username</th>
                            <th scope="col">Roll Number</th>
                            <th scope="col">Status</th>
                            <th scope="col">Remarks</th>
                          </tr>
                        </thead>
                        <tbody>
                          {students.length===0 && <tr><td colSpan={5} className="text-center text-muted py-4">No attendance records found for this session.</td></tr>}
                          {students.map((record) => (
                            <tr key={record.attendance_id}>
                              <td data-label="Student"><div className="attendance-session-person"><span className="attendance-session-avatar" aria-hidden="true">{(record.student_name || record.username || "S").trim().split(/\s+/).slice(0,2).map(part=>part.charAt(0)).join("").toUpperCase()}</span>
                                <Link
                                  className="lms-entity-link"
                                  href={`/college-admin/students/${record.student_id}`}
                                >
                                  {record.student_name}
                                </Link></div>
                              </td>
                              <td data-label="Username">
                                <Link
                                  className="lms-entity-link lms-entity-link-muted"
                                  href={`/college-admin/students/${record.student_id}`}
                                >
                                  {record.username}
                                </Link>
                              </td>
                              <td data-label="Roll Number">
                                {record.roll_number && record.enrollment_id ? (
                                  <Link
                                    className="lms-entity-link"
                                    href={`/college-admin/enrollments/${record.enrollment_id}/edit`}
                                  >
                                    {record.roll_number}
                                  </Link>
                                ) : (record.roll_number || "-")}
                              </td>
                              <td data-label="Status">
                                <span className={`attendance-session-status tone-${attendanceTone(record.status)}`}><i aria-hidden="true"/>
                                  {formatUiLabel(record.status)}
                                </span>
                              </td>
                              <td data-label="Remarks">{record.remarks || "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                </div>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
