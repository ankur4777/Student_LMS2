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
import ExamWizardSteps, { validateExamSchedule } from "./ExamWizardSteps";
import "./exam-wizard.css";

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
    if (!assignmentId || !title.trim()) { setError("Select an assigned class and enter an exam title."); setStep(1); return; }
    if (step === 1) { setError(""); setStep(2); return; }
    const scheduleError = validateExamSchedule(start, end, minutes);
    if (scheduleError) { setError(scheduleError); return; }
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
              <p className="text-muted mb-0">Create an online exam step by step, review your question paper, and release it when ready.</p>
            </div>
            {error && <div className="alert alert-danger">{error}</div>}
            <section className="tew-panel mb-4" aria-labelledby="tew-create-title">
              <div className="tew-panel-header">
                <div><span className="tew-kicker">EXAM CREATION</span><h5 id="tew-create-title">Create Online Exam</h5><p>Complete each step to prepare and release your question paper.</p></div>
                <span className="tew-step-count">Step {step} of 5</span>
              </div>
              <ExamWizardSteps step={step}/>
              {!loading && assignments.length === 0 && <div className="alert alert-info">No classes assigned yet. Contact your college administrator. <Link href="/teacher/classes">My Classes</Link></div>}
              <form ref={feedbackFormRef} onSubmit={createExam}>
                <fieldset disabled={loading || saving || assignments.length === 0}>
                  <div className="tew-step-body">
                    {step===1 ? <>
                      <div className="tew-section-title"><h6>Exam Details</h6><p>Select your class, section and subject, then name your exam.</p></div>
                      <div className="row g-3">
                        <div className="col-md-6"><label className="form-label" htmlFor="tew-assignment">Class / Section / Subject *</label>
                          <select id="tew-assignment" name="teacher_assignment_id" className="form-select" value={assignmentId} onChange={e=>setAssignmentId(e.target.value)} required>
                            <option value="">Select Your Assigned Class and Subject</option>
                            {assignments.map(a=><option key={a.teacher_assignment_id} value={a.teacher_assignment_id}>{a.classroom_name} / {a.section_name} — {a.subject_name}</option>)}
                          </select>
                        </div>
                        <div className="col-md-6"><label className="form-label" htmlFor="tew-title">Exam Title *</label><input id="tew-title" name="title" className="form-control" maxLength={150} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Science Unit Test" required/></div>
                      </div>
                    </> : <>
                      <div className="tew-section-title"><h6>Exam Schedule</h6><p>Set the availability window and time limit for each student.</p></div>
                      <div className="tew-context"><strong>{title}</strong><span>{assignments.find(a=>String(a.teacher_assignment_id)===assignmentId)?.subject_name} · {assignments.find(a=>String(a.teacher_assignment_id)===assignmentId)?.classroom_name} / {assignments.find(a=>String(a.teacher_assignment_id)===assignmentId)?.section_name}</span></div>
                      <div className="row g-3">
                        <div className="col-md-4"><label className="form-label" htmlFor="tew-start">Start Date and Time ({localZone}) *</label><input id="tew-start" type="datetime-local" className="form-control" value={start} onChange={e=>setStart(e.target.value)} required/></div>
                        <div className="col-md-4"><label className="form-label" htmlFor="tew-end">End Date and Time ({localZone}) *</label><input id="tew-end" type="datetime-local" className="form-control" value={end} onChange={e=>setEnd(e.target.value)} required/></div>
                        <div className="col-md-4"><label className="form-label" htmlFor="tew-minutes">Time Limit (minutes) *</label><input id="tew-minutes" name="duration_minutes" type="number" min={1} max={360} step={1} className="form-control" value={minutes||""} onChange={e=>setMinutes(Number(e.target.value))} required/></div>
                      </div>
                      <div className="tew-note">The time limit begins when a student starts the exam and is capped by the exam end time. The draft will not be visible to students until you release it.</div>
                    </>}
                  </div>
                  <div className="tew-footer">
                    <button type="button" className="btn btn-outline-secondary" disabled={step===1||saving} onClick={()=>{setError("");setStep(1);}}>← Back</button>
                    <span className="tew-footer-hint">{step===1?"Next: exam schedule":"Next: build your question paper"}</span>
                    <button type="submit" className="btn btn-primary" disabled={saving}>{saving?"Creating draft...":step===1?"Next: Schedule →":"Save Draft & Continue →"}</button>
                  </div>
                </fieldset>
              </form>
            </section>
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
                            <td><Link href={`/teacher/online-exams/${exam.id}`} className="btn btn-outline-primary btn-sm">{exam.available_to_students||exam.result_published?"Manage Exam":"Continue Draft"}</Link></td>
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
