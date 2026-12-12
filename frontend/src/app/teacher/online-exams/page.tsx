"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";
import DeadlineCountdown from "@/components/common/DeadlineCountdown";
import useNow from "@/hooks/useNow";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import TeacherSidebar from "@/components/teacher/TeacherSidebar";
import TeacherTopbar from "@/components/teacher/TeacherTopbar";
import "../dashboard/dashboard.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

type Assignment = {
  teacher_assignment_id: number;
  subject_name: string;
  section_name: string;
  classroom_name: string;
};

type OnlineExam = {
  id: number;
  title: string;
  subject: string;
  classroom: string;
  section: string;
  starts_at: string;
  ends_at: string;
  question_count: number;
  total_marks: string;
  available_to_students: boolean;
  result_published: boolean;
};

export default function TeacherOnlineExamsPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const [serverOffset, setServerOffset] = useState(0);
  const now = useNow() + serverOffset;
  const [teacher, setTeacher] = useState<Record<string, string>>({});
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [exams, setExams] = useState<OnlineExam[]>([]);
  const [assignmentId, setAssignmentId] = useState("");
  const [step, setStep] = useState<1 | 2>(1);
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [minutes, setMinutes] = useState(60);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [localZone, setLocalZone] = useState("Local time");

  useEffect(() => {
    setLocalZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "Local time");
    const token = localStorage.getItem("teacher_access_token");
    if (!token) {
      router.replace("/teacher/login");
      return;
    }
    try {
      setTeacher(JSON.parse(localStorage.getItem("teacher_user") || "{}"));
    } catch {
      setTeacher({});
    }

    const load = async () => {
      try {
        const headers = { Authorization: `Bearer ${token}` };
        const [a, b] = await Promise.all([
          feedbackFetch(`${API_BASE}/api/results/teacher/setup/`, { headers, cache: "no-store" }, feedbackFormRef.current),
          feedbackFetch(`${API_BASE}/api/results/teacher/online-exams/`, { headers, cache: "no-store" }, feedbackFormRef.current),
        ]);
        if (a.status === 401 || b.status === 401) {
          router.replace("/teacher/login");
          return;
        }
        const [setup, list] = await Promise.all([a.json(), b.json()]);
        if (!a.ok || !b.ok) throw new Error(setup.detail || list.detail || "Unable to load exams.");
        setAssignments(setup.assignments || []);
        setExams(list.exams || []);
        if (list.server_now) setServerOffset(Date.parse(list.server_now) - Date.now());
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to load exams.");
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [router]);

  const createExam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!assignmentId || !title.trim()) {
      setError("Select your assigned class and enter an exam title.");
      setStep(1);
      return;
    }
    if (step === 1) {
      setStep(2);
      return;
    }
    if (!start || !end) {
      setError("Enter the start and end date and time.");
      return;
    }
    const windowMinutes = (new Date(end).getTime() - new Date(start).getTime()) / 60000;
    if (!Number.isFinite(windowMinutes) || windowMinutes <= 0 || !Number.isInteger(minutes) || minutes < 1 || minutes > 360 || minutes > windowMinutes) {
      setError("Choose a valid exam window and a time limit within that window.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const token = localStorage.getItem("teacher_access_token");
      const response = await feedbackFetch(`${API_BASE}/api/results/teacher/online-exams/`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          teacher_assignment_id: Number(assignmentId),
          starts_at: new Date(start).toISOString(),
          ends_at: new Date(end).toISOString(),
          duration_minutes: minutes,
        }),
      }, feedbackFormRef.current);
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Unable to create exam.");
      router.push(`/teacher/online-exams/${data.exam.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create exam.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="teacher-dashboard">
      <TeacherSidebar />
      <main className="teacher-dashboard-main">
        <TeacherTopbar name={teacher.name || teacher.username || "Teacher"} organization={teacher.organization || ""} />
        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <div className="mb-4">
              <h2 className="fw-bold mb-1">Online Exams</h2>
              <p className="text-muted mb-0">Create, schedule, build and review your exam before releasing it to students. Publish final results separately after marking.</p>
            </div>
            {error && <div className="alert alert-danger">{error}</div>}
            <div className="card border-0 shadow-sm mb-4">
              <div className="card-body p-4">
                <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
                  <h5 className="fw-bold mb-0">Create Online Exam</h5>
                  <span className="text-muted small">Step {step} of 4</span>
                </div>
                <ol className="row g-2 list-unstyled mb-4" aria-label="Exam creation progress">
                  {["Exam details", "Schedule & time limit", "Add questions", "Review & release"].map((label, i) => (
                    <li key={label} className="col-6 col-lg-3" aria-current={step === i + 1 ? "step" : undefined}>
                      <div className={`border rounded-3 p-3 h-100 ${step === i + 1 ? "border-primary bg-light" : ""}`}>
                        <span className={`badge me-2 ${step > i + 1 ? "bg-success" : step === i + 1 ? "bg-primary" : "bg-secondary"}`}>{step > i + 1 ? "✓" : i + 1}</span>
                        <span className="fw-semibold small">{label}</span>
                      </div>
                    </li>
                  ))}
                </ol>
                <h6 className="fw-bold mb-3">{step === 1 ? "Basic exam information" : "When can students take this exam?"}</h6>
                {!loading && assignments.length === 0 && <div className="alert alert-info">No classes assigned yet. Contact your college administrator. <Link href="/teacher/classes">My Classes</Link></div>}
                <form ref={feedbackFormRef} onSubmit={createExam}>
                  <fieldset disabled={loading || saving || assignments.length === 0}>
                  {step === 1 ? <div className="row g-3">
                    <div className="col-md-6">
                      <label className="form-label">Class / Section / Subject <span aria-hidden="true">*</span></label>
                      <select name="teacher_assignment_id" className="form-select" value={assignmentId} onChange={e => setAssignmentId(e.target.value)} required>
                        <option value="">Select Your Assigned Class and Subject</option>
                        {assignments.map(a => <option key={a.teacher_assignment_id} value={a.teacher_assignment_id}>{a.classroom_name} / {a.section_name} — {a.subject_name}</option>)}
                      </select>
                    </div>
                    <div className="col-md-6">
                      <label className="form-label">Exam Title <span aria-hidden="true">*</span></label>
                      <input name="title" className="form-control" maxLength={150} value={title} onChange={e => setTitle(e.target.value)} placeholder="Science Unit Test" required />
                    </div>
                  </div> : <div className="row g-3">
                    <div className="col-12">
                      <p className="small text-muted mb-0">{title} · {assignments.find(a => String(a.teacher_assignment_id) === assignmentId)?.subject_name}</p>
                    </div>
                    <div className="col-md-4">
                      <label className="form-label">Start Date and Time ({localZone}) <span aria-hidden="true">*</span></label>
                      <input name="starts_at" type="datetime-local" className="form-control" value={start} onChange={e => setStart(e.target.value)} required />
                    </div>
                    <div className="col-md-4">
                      <label className="form-label">End Date and Time ({localZone}) <span aria-hidden="true">*</span></label>
                      <input name="ends_at" type="datetime-local" className="form-control" value={end} onChange={e => setEnd(e.target.value)} required />
                    </div>
                    <div className="col-md-4">
                      <label className="form-label">Time Limit (minutes) <span aria-hidden="true">*</span></label>
                      <input name="duration_minutes" type="number" min={1} max={360} className="form-control" value={minutes} onChange={e => setMinutes(Number(e.target.value))} required />
                    </div>
                  </div>}
                  <p className="form-text mt-3">{step === 1 ? "Choose an assigned class, section and subject. You can set the exam schedule next." : "Each student gets the time limit from their start, capped at the exam end. This creates a draft only; students cannot access it until you release it."}</p>
                  <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mt-4">
                    {step === 2 ? <button type="button" className="btn btn-outline-secondary" onClick={() => { setStep(1); setError(""); }}>← Back</button> : <span />}
                    <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? "Creating draft..." : step === 1 ? "Next: Schedule →" : "Save Draft & Add Questions →"}</button>
                  </div>
                  </fieldset>
                </form>
              </div>
            </div>
            <div className="card border-0 shadow-sm">
              <div className="card-body p-4">
                <h5 className="fw-bold mb-3">Your Online Exams</h5>
                {loading ? <div className="text-muted">Loading...</div> : exams.length === 0 ? (
                  <p className="text-muted mb-0">No online exams created yet.</p>
                ) : (
                  <div className="table-responsive">
                    <table className="table align-middle">
                      <thead><tr><th>Exam</th><th>Class / Subject</th><th>Questions</th><th>Schedule</th><th>Status</th><th>Actions</th></tr></thead>
                      <tbody>
                        {exams.map(exam => (
                          <tr key={exam.id}>
                            <td className="fw-semibold">{exam.title}</td>
                            <td>{exam.classroom} / {exam.section}<div className="text-muted small">{exam.subject}</div></td>
                            <td>{exam.question_count} · {exam.total_marks} marks</td>
                            <td>{new Date(exam.starts_at).toLocaleString()}<div className="text-muted small">Ends {new Date(exam.ends_at).toLocaleString()}</div>{exam.available_to_students && !exam.result_published && <DeadlineCountdown deadline={now < Date.parse(exam.starts_at) ? exam.starts_at : exam.ends_at} now={now} label={now < Date.parse(exam.starts_at) ? "Starts in" : "Window closes in"} expiredLabel="Exam window closed"/>}</td>
                            <td><span className={`badge ${exam.result_published ? "bg-success" : exam.available_to_students ? "bg-primary" : "bg-secondary"}`}>{exam.result_published ? "Results Published" : exam.available_to_students ? "Exam Released" : "Draft"}</span></td>
                            <td><Link href={`/teacher/online-exams/${exam.id}`} className="btn btn-outline-primary btn-sm">{exam.available_to_students || exam.result_published ? "Manage Exam" : "Continue Draft"}</Link></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
