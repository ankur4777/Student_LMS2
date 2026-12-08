"use client";
import StudentIcon from "@/components/student/StudentIcon";
import PortalEmptyActions, { PortalEmptyIcon } from "@/components/portal/PortalEmptyActions";

import useNow from "@/hooks/useNow";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import StudentSidebar from "@/components/student/studentsidebar";
import StudentTopbar from "@/components/student/studentTopbar";
import StudentFeatureRestricted, { isClassFeatureRestricted } from "@/components/student/StudentFeatureRestricted";
import "../dashboard/dashboard.css";
import "../../teacher/assignments/assignments.css";
import "./online-exams.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;
type Attempt = {
  deadline: string;
  state: "in_progress" | "submitted" | "graded";
  objective_marks: string | null;
  objective_maximum: string;
  objective_percentage: number | null;
  subjective_maximum: string;
  overall_marks: string | null;
  overall_maximum: string;
  overall_percentage: number | null;
  result_published: boolean;
};
type Exam = {
  id: number; title: string; subject: string; classroom: string; section: string;
  starts_at: string; ends_at: string; duration_minutes: number;
  total_marks: string; question_count: number;
  result_published: boolean; attempt: Attempt | null;
};

function ExamDateTile({ value, label }: { value: string; label: string }) {
  const date = new Date(value);
  const valid = Number.isFinite(date.getTime());
  return (
    <div className="student-exam-date">
      <span className="student-exam-date-label">{label}</span>
      <div className="student-exam-calendar">
        <span>{valid ? date.toLocaleDateString(undefined, { month: "short", year: "numeric" }) : "Unavailable"}</span>
        <strong>{valid ? date.getDate() : "—"}</strong>
      </div>
      <span className="student-exam-date-time">{valid ? date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: true }) : "—"}</span>
    </div>
  );
}

function ExamExpiry({ deadline, now, label, expiredLabel }: { deadline: string; now: number; label: string; expiredLabel: string }) {
  const end = Date.parse(deadline);
  if (!Number.isFinite(end) || !Number.isFinite(now)) return <span className="small text-muted">Deadline Unavailable</span>;
  const seconds = Math.max(0, Math.ceil((end - now) / 1000));
  const parts = [
    ["Days", Math.floor(seconds / 86400)],
    ["Hours", Math.floor(seconds % 86400 / 3600)],
    ["Minutes", Math.floor(seconds % 3600 / 60)],
    ["Seconds", seconds % 60],
  ] as const;
  return (
    <div className="student-exam-expiry" role="timer" aria-live="off" aria-label={seconds === 0 ? expiredLabel : label + ": " + parts.map(([name, amount]) => amount + " " + name).join(", ")}>
      <div className="student-exam-expiry-title">{label}</div>
      <div className="student-exam-clock" aria-hidden="true">
        {parts.map(([name, amount]) => (
          <div key={name} className="student-exam-clock-part">
            <span>{name}</span>
            <div className="student-exam-clock-digits">
              {String(amount).padStart(2, "0").split("").map((digit, index) => <b key={index}>{digit}</b>)}
            </div>
          </div>
        ))}
      </div>
      {seconds === 0 ? <div className="small text-danger fw-semibold mt-1">{expiredLabel}</div> : seconds <= 300 ? <div className="small text-danger fw-semibold mt-1">Deadline Approaching</div> : null}
    </div>
  );
}

export default function StudentOnlineExamsPage() {
  const router = useRouter();
  const [serverOffset, setServerOffset] = useState(0);
  const now = useNow() + serverOffset;
  const [exams, setExams] = useState<Exam[]>([]);
  const [student, setStudent] = useState<Record<string,string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const token = localStorage.getItem("student_access_token");
    if (!token) { router.replace("/student/login"); return; }
    try { setStudent(JSON.parse(localStorage.getItem("student_user") || "{}")); }
    catch { setStudent({}); }
    const load = async () => {
      try {
        const response = await fetch(`${API_BASE}/api/results/student/online-exams/`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (response.status === 401) { router.replace("/student/login"); return; }
        const result = await response.json();
        if (!response.ok) throw new Error(result.detail || "Unable to load exams.");
        setExams(result.exams || []);
        if (result.server_now) setServerOffset(Date.parse(result.server_now) - Date.now());
      } catch (err) { setError(err instanceof Error ? err.message : "Unable to load exams."); }
      finally { setLoading(false); }
    };
    void load();
  }, [router]);

  return (
    <div className="student-dashboard">
      <StudentSidebar />
      <main className="student-dashboard-main">
        <StudentTopbar name={student.name || student.username || "Student"} />
        <div className="student-dashboard-content">
          <div className="container-fluid">
            {isClassFeatureRestricted(error) ? <StudentFeatureRestricted featureName="Results" /> : (
              <>
                <div className="mb-4">
                  <h2 className="fw-bold mb-1">Online Exams</h2>
                  <p className="text-muted mb-0">Take your scheduled exams and see objective marks instantly after submission. <strong>Final marks require teacher publication.</strong></p>
                </div>
                {error && <div className="alert alert-danger">{error}</div>}
                {loading ? <div className="card border-0 shadow-sm p-4">Loading online exams...</div> : exams.length === 0 ? (
                  <div className="portal-empty-state card border-0 shadow-sm p-4 text-muted"><PortalEmptyIcon />No online exams are currently available for your class and subjects.<PortalEmptyActions links={[["My Classes","/student/classes"]]} /></div>
                ) : (
                  <div className="d-grid gap-3">
                    {exams.map(exam => {
                      const start = new Date(exam.starts_at).getTime();
                      const end = new Date(exam.ends_at).getTime();
                      const inWindow = now >= start && now < end;
                      const state = exam.attempt?.state;
                      const submitted = state === "submitted" || state === "graded";
                      const attemptExpired = state === "in_progress" && now >= Date.parse(exam.attempt!.deadline);
                      return (
                        <article className="teacher-assignment-card student-exam-card" key={exam.id}>
                          <div className="teacher-assignment-card-main">
                            <div className="teacher-assignment-title-wrap">
                              <span className="teacher-assignment-icon"><StudentIcon name="exams" size={20} /></span>
                              <div className="teacher-assignment-title-content">
                                <div className="teacher-assignment-title-row">
                                  <h6>{exam.title}</h6>
                                  <span className={`badge ${submitted ? "bg-success portal-submitted" : attemptExpired || now >= end ? "bg-danger" : inWindow ? "bg-success" : "bg-secondary"}`}>
                                    {submitted ? "Submitted" : attemptExpired ? "Attempt Expired" : inWindow ? "Active" : now < start ? "Scheduled" : "Closed"}
                                  </span>
                                </div>
                                <div className="teacher-assignment-context">
                                  <span>{exam.classroom}</span><span>{exam.section}</span><span>{exam.subject}</span>
                                </div>
                              </div>
                            </div>
                            <div className="student-exam-summary">
                            <div className="student-exam-meta">
                              <div className="teacher-assignment-meta">
                                <span className="teacher-assignment-meta-icon"><StudentIcon name="assignments" size={17} /></span>
                                <div><small>Questions</small><strong>{exam.question_count}</strong></div>
                              </div>
                              <div className="teacher-assignment-meta">
                                <span className="teacher-assignment-meta-icon"><StudentIcon name="clock" size={17} /></span>
                                <div><small>Duration</small><strong>{exam.duration_minutes} min</strong></div>
                              </div>
                            </div>
                              <div className="student-exam-dates">
                                <ExamDateTile value={exam.starts_at} label="Starts" />
                                <ExamDateTile value={exam.ends_at} label="Ends" />
                              </div>
                              <ExamExpiry deadline={submitted ? exam.ends_at : state === "in_progress" ? exam.attempt!.deadline : now < start ? exam.starts_at : exam.ends_at} now={now} label={submitted ? "Exam Window Expiry" : state === "in_progress" ? "Attempt Time Remaining" : now < start ? "Exam Starts In" : "Exam Expiry"} expiredLabel={!submitted && state === "in_progress" ? "Attempt expired — open to view result" : "Exam window closed"} />
                              <div className="student-exam-action">
                                <Link href={`/student/online-exams/${exam.id}`} className={`btn ${inWindow || submitted ? "btn-primary" : "btn-outline-secondary"}`}>
                                {submitted || attemptExpired ? "View Results" : state === "in_progress" ? "Continue Exam" : inWindow ? "Start Exam" : "View Exam"}
                              </Link>
                              </div>
                            </div>
                              {submitted && exam.attempt && (
                                <div className="student-exam-result border rounded-3 bg-light">
                                  <div className="fw-semibold">Objective score: {exam.attempt.objective_marks} / {exam.attempt.objective_maximum}</div>
                                  <div className="text-muted small">{exam.attempt.objective_percentage === null ? "No objective questions" : `${exam.attempt.objective_percentage}% objective percentage`}</div>
                                  <div className="student-exam-result-final">
                                    {exam.attempt.overall_percentage !== null ? (
                                      <strong>Final result: {exam.attempt.overall_marks} / {exam.attempt.overall_maximum} ({exam.attempt.overall_percentage}%)</strong>
                                    ) : <span className="text-muted">Final result pending teacher evaluation / publication</span>}
                                  </div>
                                </div>
                              )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
