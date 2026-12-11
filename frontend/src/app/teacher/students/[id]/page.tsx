"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import TeacherSidebar from "@/components/teacher/TeacherSidebar";
import TeacherTopbar from "@/components/teacher/TeacherTopbar";

import AdminIcon, {type AdminIconName} from "@/components/college-admin/AdminIcon";
import ManagementSummary, {type ManagementMetric} from "@/components/college-admin/ManagementSummary";
import {formatAdminDate, formatAdminName} from "@/utils/adminFormat";
import {attendanceTone} from "@/utils/metricTone";
import "../../dashboard/dashboard.css";
import "./student-detail-refresh.css";

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/$/, "");

interface TeacherUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface StudentDetailResponse {
  student: {
    student_profile_id: number;
    student_user_id: number;
    name: string;
    first_name: string;
    last_name: string;
    username: string;
    email: string;
    phone: string;
    address: string;
    date_of_birth: string | null;
    admission_date: string | null;
  };
  academic: {
    admission_number: string;
    roll_number: string;
    classroom_name: string;
    section_name: string;
    academic_session: string;
    subjects_i_teach: Array<{
      id: number;
      name: string;
      code: string;
    }>;
  };
  attendance: {
    total: number;
    present: number;
    late: number;
    absent: number;
    excused: number;
    percentage: number | null;
  };
  assignments: {
    published: number;
    submitted: number;
    pending: number;
  };
  results: Array<{
    id: number;
    exam_name: string;
    exam_date: string;
    subject_name: string;
    marks_obtained: string;
    maximum_marks: string;
    percentage: number;
    remarks: string;
  }>;
}

function getSavedTeacher() {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    return JSON.parse(localStorage.getItem("teacher_user") || "{}");
  } catch {
    return {};
  }
}

function DetailHeading({icon,title}:{icon:AdminIconName;title:string}) {
  return <h5 className="tm-heading tsd-heading"><span className="tm-heading-icon"><AdminIcon name={icon} size={18}/></span>{title}</h5>;
}
function DetailField({label,value,wide=false}:{label:string;value:string;wide?:boolean}) {
  return <div className={wide?"tsd-field tsd-field-wide":"tsd-field"}><dt>{label}</dt><dd>{value || "—"}</dd></div>;
}
const attendanceColors = {success:"green",warning:"amber",danger:"red",neutral:"slate",info:"blue"} as const;

export default function TeacherStudentDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();

  const [teacher] = useState<TeacherUser>(getSavedTeacher);
  const [data, setData] = useState<StudentDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const clearSession = useCallback(() => {
    localStorage.removeItem("teacher_access_token");
    localStorage.removeItem("teacher_refresh_token");
    localStorage.removeItem("teacher_user");
  }, []);

  const loadStudent = useCallback(async () => {
    const token = localStorage.getItem("teacher_access_token");

    if (!token) {
      router.replace("/teacher/login");
      return;
    }

    try {
      setLoading(true);
      setError("");

      const response = await fetch(
        `${API_BASE}/api/accounts/teacher/students/${params.id}/`,
        {
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
        }
      );

      if (response.status === 401) {
        clearSession();
        router.replace("/teacher/login");
        return;
      }

      const contentType = response.headers.get("content-type") || "";

      if (!contentType.includes("application/json")) {
        throw new Error(
          "Student details are temporarily unavailable. Please refresh the page."
        );
      }

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result?.detail || "Unable to load student details.");
      }

      setData(result as StudentDetailResponse);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load student details."
      );
    } finally {
      setLoading(false);
    }
  }, [clearSession, params.id, router]);

  useEffect(() => {
    void loadStudent();
  }, [loadStudent]);

  const overall = data?.attendance.percentage ?? null;
  const attendanceMetrics: ManagementMetric[] = data ? [
    {label:"Overall Attendance",value:overall===null?"N/A":`${overall}%`,icon:"attendance",tone:attendanceColors[attendanceTone(overall)]},
    {label:"Present (incl. late)",value:data.attendance.present+data.attendance.late,icon:"status",tone:"green"},
    {label:"Late (subset)",value:data.attendance.late,icon:"pending",tone:"amber"},
    {label:"Absent",value:data.attendance.absent,icon:"attendance",tone:"red"},
    {label:"Excused",value:data.attendance.excused,icon:"documents",tone:"slate"},
    {label:"Total Records",value:data.attendance.total,icon:"calendar",tone:"blue"},
  ] : [];
  const submissionPercent = data && data.assignments.published > 0 ? Math.round(data.assignments.submitted/data.assignments.published*100) : null;
  const studentName = data ? formatAdminName(data.student.name) || data.student.username : "Student Details";
  const initials = studentName.trim().split(/\s+/).slice(0,2).map(part=>part.charAt(0).toUpperCase()).join("");

  return (
    <div className="teacher-dashboard teacher-management-refresh teacher-student-detail-refresh">
      <TeacherSidebar />
      <main className="teacher-dashboard-main">
        <TeacherTopbar name={teacher.name || teacher.username || "Teacher"} organization={teacher.organization || ""}/>
        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <header className="tsd-page-header">
              <div><h2 className="fw-bold mb-1">Student Details</h2><p className="text-muted mb-0">Personal and academic information for a student you currently teach.</p></div>
              <button type="button" className="btn btn-outline-secondary" onClick={()=>router.push("/teacher/students")}><AdminIcon name="back" size={16}/> Back to Students</button>
            </header>
            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            {loading ? (
              <div className="card border-0 shadow-sm"><div className="card-body text-center text-muted" role="status">Loading student details...</div></div>
            ) : !error && data ? (
              <>
                <section className="tsd-identity">
                  <span className="tsd-avatar" aria-hidden="true">{initials}</span>
                  <div className="tsd-identity-copy"><h3>{studentName}</h3><p>@{data.student.username}</p><div className="tsd-tags"><span>{data.academic.classroom_name || "—"} · Section {data.academic.section_name || "—"}</span><span>{data.academic.academic_session || "—"}</span></div></div>
                  <dl className="tsd-identity-numbers">
                    <DetailField label="Admission Number" value={data.academic.admission_number}/>
                    <DetailField label="Roll Number" value={data.academic.roll_number}/>
                  </dl>
                </section>
                <div className="tsd-panel-grid">
                  <section className="card border-0 shadow-sm"><div className="card-body">
                    <DetailHeading icon="students" title="Personal Details"/>
                    <dl className="tsd-fields">
                      <DetailField label="Full Name" value={studentName}/>
                      <DetailField label="Username" value={data.student.username?"@"+data.student.username:"—"}/>
                      <DetailField label="Email" value={data.student.email}/>
                      <DetailField label="Phone" value={data.student.phone}/>
                      <DetailField label="Date of Birth" value={formatAdminDate(data.student.date_of_birth)}/>
                      <DetailField label="Admission Date" value={formatAdminDate(data.student.admission_date)}/>
                      <DetailField label="Address" value={data.student.address} wide/>
                    </dl>
                  </div></section>
                  <section className="card border-0 shadow-sm"><div className="card-body">
                    <DetailHeading icon="classes" title="Academic Details"/>
                    <dl className="tsd-fields">
                      <DetailField label="Admission Number" value={data.academic.admission_number}/>
                      <DetailField label="Roll Number" value={data.academic.roll_number}/>
                      <DetailField label="Class" value={data.academic.classroom_name}/>
                      <DetailField label="Section" value={data.academic.section_name}/>
                      <DetailField label="Academic Session" value={data.academic.academic_session} wide/>
                    </dl>
                    <div className="tsd-subjects"><h6>Subjects I Teach This Student</h6><div className="tsd-tags">
                      {data.academic.subjects_i_teach.length ? data.academic.subjects_i_teach.map(subject=><span key={subject.id}><AdminIcon name="subjects" size={14}/>{subject.name}{subject.code ? ` (${subject.code})` : ""}</span>) : <span>No assigned subjects</span>}
                    </div></div>
                  </div></section>
                  <section className="card border-0 shadow-sm"><div className="card-body">
                    <DetailHeading icon="attendance" title="Attendance Summary"/>
                    <div className="tsd-attendance-metrics"><ManagementSummary items={attendanceMetrics}/></div>
                    {overall!==null && Number.isFinite(overall) && overall>=0 && overall<=100 && <div className={`tsd-progress tone-${attendanceColors[attendanceTone(overall)]}`}><div><strong>Overall Attendance</strong><span>{overall}%</span></div><progress aria-label="Overall attendance" value={overall} max={100}/></div>}
                    <p className="tsd-note">Present includes Late; Late is shown separately as a subset. Excused records are excluded from the overall percentage. Only subjects you teach are included.</p>
                  </div></section>
                  <section className="card border-0 shadow-sm"><div className="card-body">
                    <DetailHeading icon="assignments" title="Assignment Summary"/>
                    <div className="tsd-assignment-metrics"><ManagementSummary items={[
                      {label:"Published",value:data.assignments.published,icon:"assignments",tone:"blue"},
                      {label:"Submitted",value:data.assignments.submitted,icon:"status",tone:"green"},
                      {label:"Pending",value:data.assignments.pending,icon:"pending",tone:"amber"},
                    ]}/></div>
                    {submissionPercent!==null && <div className="tsd-progress tone-green"><div><strong>Submission Progress</strong><span>{data.assignments.submitted} of {data.assignments.published} · {submissionPercent}%</span></div><progress aria-label="Assignment submission progress" value={Math.max(0,Math.min(100,submissionPercent))} max={100}/></div>}
                    <p className="tsd-note">Counts are limited to your published assignments for this student.</p>
                  </div></section>
                </div>
                <section className="card border-0 shadow-sm tsd-results"><div className="card-body">
                  <div className="tsd-results-head"><div><DetailHeading icon="results" title="Recent Results"/><p className="text-muted mb-0">Results for subjects you teach this student.</p></div><span className="tm-count">{data.results.length} {data.results.length===1?"Result":"Results"}</span></div>
                  {data.results.length===0 ? (
                    <div className="tm-empty-inline tsd-empty"><span className="tm-heading-icon"><AdminIcon name="results" size={22}/></span><div><strong>No results are available yet</strong><p>Results for your assigned subjects will appear here.</p></div></div>
                  ) : (
                    <div className="table-responsive"><table className="table align-middle mb-0"><thead><tr><th>Exam</th><th>Date</th><th>Subject</th><th>Marks</th><th>Percentage</th><th>Remarks</th></tr></thead><tbody>
                      {data.results.map(result=><tr key={result.id}><td className="fw-semibold">{result.exam_name}</td><td>{formatAdminDate(result.exam_date)}</td><td>{result.subject_name}</td><td>{result.marks_obtained} / {result.maximum_marks}</td><td><span className="tsd-result-percent">{Number.isFinite(result.percentage)?`${result.percentage}%`:"N/A"}</span></td><td>{result.remarks || "—"}</td></tr>)}
                    </tbody></table></div>
                  )}
                </div></section>
              </>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
