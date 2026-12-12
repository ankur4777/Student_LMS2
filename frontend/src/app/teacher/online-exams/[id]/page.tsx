"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";
import { formatUiLabel } from "@/utils/uiLabel";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import TeacherSidebar from "@/components/teacher/TeacherSidebar";
import TeacherTopbar from "@/components/teacher/TeacherTopbar";
import "../../dashboard/dashboard.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;
type Kind = "mcq" | "true_false" | "short" | "long";
type Choice = { text: string; is_correct: boolean };
type DraftQuestion = { kind: Kind; prompt: string; marks: string; choices: Choice[] };
type Exam = {
  id: number; title: string; subject: string; classroom: string; section: string;
  starts_at: string; ends_at: string; duration_minutes: number;
  available_to_students: boolean; result_published: boolean;
  total_marks: string; question_count: number;
};
type Question = DraftQuestion & {
  id: number; answer?: { text_answer: string; selected_choice_id: number | null;
    awarded_marks: string | null; feedback: string };
  choices: (Choice & { id: number })[];
};
type Attempt = {
  id: number; state: string; objective_marks: string; objective_maximum: string;
  subjective_marks: string | null; subjective_maximum: string;
  overall_marks: string | null; overall_maximum: string;
  overall_percentage: number | null;
};
type StudentAttempt = {
  student_id: number; student_name: string; username: string;
  attempt: Attempt; questions: Question[];
};
const isObjective = (kind: Kind) => kind === "mcq" || kind === "true_false";
const choicesFor = (kind: Kind): Choice[] =>
  kind === "true_false" ? [
    { text: "True", is_correct: true }, { text: "False", is_correct: false },
  ] : kind === "mcq" ? [
    { text: "", is_correct: true },
    { text: "", is_correct: false },
    { text: "", is_correct: false },
    { text: "", is_correct: false },
  ] : [];
const kindLabels: Record<Kind, string> = { mcq: "Multiple Choice", true_false: "True / False", short: "Short Answer", long: "Long Answer" };
const localInput = (value: string) => {
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fresh = (kind: Kind = "mcq"): DraftQuestion => ({
  kind, prompt: "", marks: "1", choices: choicesFor(kind),
});

export default function TeacherOnlineExamManagePage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();
  const params = useParams();
  const id = String(params.id);
  const [teacher, setTeacher] = useState<Record<string, string>>({});
  const [exam, setExam] = useState<Exam | null>(null);
  const [questions, setQuestions] = useState<DraftQuestion[]>([]);
  const [students, setStudents] = useState<StudentAttempt[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [tab, setTab] = useState<"questions" | "grading">("questions");
  const [draftDirty, setDraftDirty] = useState(false);
  const [step, setStep] = useState<2 | 3 | 4>(3);
  const [openQuestion, setOpenQuestion] = useState<number | null>(0);
  const [newKind, setNewKind] = useState<Kind>("mcq");
  const [confirmed, setConfirmed] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [editMinutes, setEditMinutes] = useState(60);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [grades, setGrades] = useState<Record<string, { marks: string; feedback: string }>>({});

  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    const token = localStorage.getItem("teacher_access_token");
    if (!token) {
      router.replace("/teacher/login");
      throw new Error("Unauthorized");
    }
    const response = await feedbackFetch(`${API_BASE}/api/results/teacher/online-exams/${id}/${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
      cache: "no-store",
    }, feedbackScopeRef.current);
    if (response.status === 401) {
      router.replace("/teacher/login");
      throw new Error("Unauthorized");
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || "Request failed.");
    return data;
  }, [id, router]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [detail, attemptList] = await Promise.all([
        request(""), request("attempts/"),
      ]);
      setExam(detail.exam);
      setQuestions((detail.questions || []).map((q: Question) => ({
        kind: q.kind, prompt: q.prompt, marks: String(q.marks),
        choices: q.choices.map(c => ({ text: c.text, is_correct: c.is_correct })),
      })));
      setStudents(attemptList.students || []);
      setDraftDirty(false);
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    try { setTeacher(JSON.parse(localStorage.getItem("teacher_user") || "{}")); }
    catch { setTeacher({}); }
    void load();
  }, [load]);

  const updateQuestion = (index: number, next: DraftQuestion) => {
    setQuestions(items => items.map((old, i) => i === index ? next : old));
    setDraftDirty(true);
  };

  const runAction = async (task: () => Promise<unknown>, success: string) => {
    setBusy(true); setError(""); setMessage("");
    try {
      await task();
      setMessage(success);
      await load();
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") setError(err.message);
    } finally { setBusy(false); }
  };

  const saveQuestions = async (review = false) => {
    setError(""); setMessage("");
    if (!questions.length) { setError("Add at least one question."); return; }
    if (draftDirty) {
      setBusy(true);
      try {
        const data = await request("", {
          method: "PATCH",
          body: JSON.stringify({ questions }),
        });
        setExam(data.exam);
        setDraftDirty(false);
        setMessage("Question paper saved as a draft.");
      } catch (err) {
        if (err instanceof Error && err.message !== "Unauthorized") setError(err.message);
        return;
      } finally { setBusy(false); }
    }
    if (review) { setConfirmed(false); setStep(4); }
  };
  const editSchedule = () => {
    if (!exam) return;
    setEditTitle(exam.title); setEditStart(localInput(exam.starts_at));
    setEditEnd(localInput(exam.ends_at)); setEditMinutes(exam.duration_minutes);
    setError(""); setMessage(""); setStep(2);
  };
  const saveSchedule = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const start = new Date(editStart), end = new Date(editEnd);
    const windowMinutes = (end.getTime() - start.getTime()) / 60000;
    setError(""); setMessage("");
    if (!editTitle.trim() || !Number.isFinite(windowMinutes) || windowMinutes <= 0 ||
        !Number.isInteger(editMinutes) || editMinutes < 1 || editMinutes > 360 || editMinutes > windowMinutes) {
      setError("Enter a title, valid exam window and time limit within that window."); return;
    }
    setBusy(true);
    try {
      const data = await request("", { method: "PATCH", body: JSON.stringify({
        title: editTitle.trim(), starts_at: start.toISOString(), ends_at: end.toISOString(), duration_minutes: editMinutes,
      }) });
      setExam(data.exam); setStep(3); setMessage("Exam details and schedule saved.");
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") setError(err.message);
    } finally { setBusy(false); }
  };
  const releaseExam = () => runAction(
    () => request("open/", { method: "POST" }),
    "Exam released. Students can start only during the scheduled time window."
  );
  const publishResult = (value: boolean) => runAction(async () => {
    const token = localStorage.getItem("teacher_access_token");
    const res = await feedbackFetch(
      `${API_BASE}/api/results/teacher/exams/${id}/publish/`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ is_published: value }),
      }, feedbackScopeRef.current
    );
    const body = await res.json();
    if (!res.ok) throw new Error(body.detail || "Publication failed.");
    return body;
  }, value ? "Final results published." : "Results unpublished.");

  const saveGrade = (attemptId: number, questionId: number) => {
    const key = `${attemptId}:${questionId}`;
    const grade = grades[key];
    if (!grade || grade.marks.trim() === "") {
      setError("Enter subjective marks before saving.");
      return;
    }
    return runAction(
      () => request(`attempts/${attemptId}/questions/${questionId}/grade/`, {
        method: "PATCH",
        body: JSON.stringify({ marks: grade.marks, feedback: grade.feedback }),
      }), "Subjective marks saved."
    );
  };

  const activeStudent = students.find(item => item.student_id === selected) || students[0];
  const canEdit = !!exam && !exam.available_to_students && students.length === 0;
  const totalDraftMarks = questions.reduce((total, q) => total + (Number(q.marks) || 0), 0);
  useEffect(() => {
    if (!draftDirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [draftDirty]);

  return (
    <div ref={feedbackScopeRef} className="teacher-dashboard">
      <TeacherSidebar />
      <main className="teacher-dashboard-main">
        <TeacherTopbar name={teacher.name || teacher.username || "Teacher"} organization={teacher.organization || ""} />
        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <Link href="/teacher/online-exams" onClick={e => { if (busy || (draftDirty && !window.confirm("Leave without saving your question changes?"))) e.preventDefault(); }} className="d-inline-block mb-3">← All Online Exams</Link>
            <div className="d-flex justify-content-between gap-3 align-items-start flex-wrap mb-4">
              <div>
                <h2 className="fw-bold mb-1">{exam?.title || "Online Exam"}</h2>
                <p className="text-muted mb-0">{exam ? `${exam.classroom} / ${exam.section} · ${exam.subject}` : "Loading..."}</p>
              </div>
              <div className="d-flex align-items-center gap-2">
                {exam && <span className={`badge ${exam.result_published ? "bg-success" : exam.available_to_students ? "bg-primary" : "bg-secondary"}`}>
                  {exam.result_published ? "Final Results Published" : exam.available_to_students ? "Released" : "Draft"}
                </span>}
              </div>
            </div>
            {error && <div className="alert alert-danger">{error}</div>}
            {message && <div className="alert alert-success">{message}</div>}
            {loading ? <p className="text-muted">Loading exam...</p> : exam && (
              <>
                <div className="card border-0 shadow-sm mb-4">
                  <div className="card-body p-4">
                    <div className="row g-3">
                      <div className="col-md-3"><div className="text-muted small">Questions</div><div className="fw-bold">{exam.question_count}</div></div>
                      <div className="col-md-3"><div className="text-muted small">Total Marks</div><div className="fw-bold">{exam.total_marks}</div></div>
                      <div className="col-md-3"><div className="text-muted small">Start</div><div className="fw-semibold">{new Date(exam.starts_at).toLocaleString()}</div></div>
                      <div className="col-md-3"><div className="text-muted small">End</div><div className="fw-semibold">{new Date(exam.ends_at).toLocaleString()}</div></div>
                    </div>
                  </div>
                </div>
                {canEdit && <div className="card border-0 shadow-sm mb-4"><div className="card-body p-3 p-md-4">
                  <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3"><h5 className="fw-bold mb-0">Create Online Exam</h5><span className="small text-muted">Step {step} of 4</span></div>
                  <ol className="row g-2 list-unstyled mb-0" aria-label="Exam creation progress">
                    {["Exam details", "Schedule & time limit", "Add questions", "Review & release"].map((label, i) => (
                      <li key={label} className="col-6 col-lg-3" aria-current={step === i + 1 ? "step" : undefined}>
                        <div className={`border rounded-3 p-3 h-100 ${step === i + 1 ? "border-primary bg-light" : ""}`}>
                          <span className={`badge me-2 ${step > i + 1 ? "bg-success" : step === i + 1 ? "bg-primary" : "bg-secondary"}`}>{step > i + 1 ? "✓" : i + 1}</span>
                          <span className="fw-semibold small">{label}</span>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div></div>}
                {!canEdit && <div className="d-flex gap-2 flex-wrap mb-3">
                  <button className={`btn ${tab === "questions" ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setTab("questions")}>Question Paper</button>
                  <button className={`btn ${tab === "grading" ? "btn-primary" : "btn-outline-primary"}`} onClick={() => setTab("grading")}>Student Submissions & Grading ({students.length})</button>
                </div>}
                {canEdit && step === 2 ? (
                  <div className="card border-0 shadow-sm"><div className="card-body p-4">
                    <h5 className="fw-bold mb-3">Edit exam details & schedule</h5>
                    <p className="text-muted small">The assigned class and subject are fixed for this saved draft. Times use your local timezone.</p>
                    <form onSubmit={saveSchedule}>
                      <fieldset disabled={busy}>
                        <div className="row g-3">
                          <div className="col-12"><label htmlFor="exam-title" className="form-label">Exam title</label><input id="exam-title" name="title" className="form-control" required maxLength={150} value={editTitle} onChange={e => setEditTitle(e.target.value)} /></div>
                          <div className="col-md-4"><label htmlFor="exam-start" className="form-label">Start date and time</label><input id="exam-start" name="starts_at" type="datetime-local" className="form-control" required value={editStart} onChange={e => setEditStart(e.target.value)} /></div>
                          <div className="col-md-4"><label htmlFor="exam-end" className="form-label">End date and time</label><input id="exam-end" name="ends_at" type="datetime-local" className="form-control" required value={editEnd} onChange={e => setEditEnd(e.target.value)} /></div>
                          <div className="col-md-4"><label htmlFor="exam-minutes" className="form-label">Time limit (minutes)</label><input id="exam-minutes" name="duration_minutes" type="number" min={1} max={360} className="form-control" required value={editMinutes} onChange={e => setEditMinutes(Number(e.target.value))} /></div>
                        </div>
                        <div className="d-flex justify-content-between gap-2 flex-wrap mt-4">
                          <button type="button" className="btn btn-outline-secondary" onClick={() => setStep(3)}>Cancel changes</button>
                          <button type="submit" className="btn btn-primary">Save & Continue →</button>
                        </div>
                      </fieldset>
                    </form>
                  </div></div>
                ) : canEdit && step === 4 ? (
                  <div className="card border-0 shadow-sm"><div className="card-body p-4">
                    <h5 className="fw-bold mb-2">Review & release exam</h5>
                    <p className="text-muted">Check the saved exam schedule, question paper and answer key before release.</p>
                    <div className="row g-3 mb-4">
                      <div className="col-md-6"><span className="text-muted small">Exam</span><div className="fw-semibold">{exam.title}</div><div>{exam.classroom} / {exam.section} · {exam.subject}</div></div>
                      <div className="col-md-6"><span className="text-muted small">Availability (local time)</span><div>{new Date(exam.starts_at).toLocaleString()} – {new Date(exam.ends_at).toLocaleString()}</div><div>{exam.duration_minutes} minutes per student</div></div>
                      <div className="col-6"><div className="border rounded p-3"><span className="text-muted small">Questions</span><div className="fw-bold">{exam.question_count}</div></div></div>
                      <div className="col-6"><div className="border rounded p-3"><span className="text-muted small">Total marks</span><div className="fw-bold">{exam.total_marks}</div></div></div>
                    </div>
                    {questions.map((q, index) => <div key={index} className="border rounded-3 p-3 mb-3">
                      <div className="d-flex justify-content-between flex-wrap gap-2"><strong>Question {index + 1} · {kindLabels[q.kind]}</strong><span>{q.marks} marks</span></div>
                      <p className="mt-2 mb-2" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{q.prompt}</p>
                      {isObjective(q.kind) ? <ul className="mb-0">{q.choices.map((c, i) => <li key={i}>{c.text}{c.is_correct && <strong className="text-success"> — Correct answer</strong>}</li>)}</ul> : <p className="text-muted small mb-0">Teacher marking required.</p>}
                    </div>)}
                    <div className="alert alert-warning">The question paper is locked after release. Students can start only during the scheduled window. Results are published separately after grading.</div>
                    <label className="d-flex gap-2 align-items-start mb-4"><input type="checkbox" className="form-check-input" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} /><span>I have reviewed the question paper and confirm the exam is ready for students.</span></label>
                    <div className="d-flex flex-wrap justify-content-between gap-2">
                      <button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={() => { setConfirmed(false); setStep(3); }}>← Back to Questions</button>
                      <div className="d-flex flex-wrap gap-2">
                        <Link href="/teacher/online-exams" className={`btn btn-outline-primary ${busy ? "disabled" : ""}`} onClick={e => { if (busy) e.preventDefault(); }}>Save Draft & Exit</Link>
                        <button type="button" className="btn btn-success" disabled={busy || !confirmed || draftDirty || questions.length === 0} onClick={() => void releaseExam()}>{busy ? "Releasing..." : "Release Exam to Students"}</button>
                      </div>
                    </div>
                  </div></div>
                ) : tab === "questions" || canEdit ? (
                  <div className="card border-0 shadow-sm">
                    <div className="card-body p-4">
                      {!canEdit && <div className="alert alert-info">Question paper is locked after release or the first attempt.</div>}
                      {canEdit && <div className="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-4">
                        <div><h5 className="fw-bold mb-1">Build your question paper</h5><p className="text-muted mb-0">Add objective, subjective or mixed questions. Expand each question to edit it.</p></div>
                        <div className="border rounded-3 px-3 py-2"><strong>{questions.length}</strong> questions · <strong>{totalDraftMarks.toFixed(2)}</strong> marks</div>
                      </div>}
                      <fieldset disabled={busy}>
                      {questions.map((q, index) => (
                        <div className="border rounded-3 p-3 mb-3" key={index}>
                          <div className="d-flex justify-content-between align-items-center mb-3">
                            <button type="button" className="btn btn-link text-start p-0 text-decoration-none fw-bold" aria-expanded={openQuestion === index || !canEdit} onClick={() => setOpenQuestion(openQuestion === index ? null : index)}>Question {index + 1} · {kindLabels[q.kind]} · {q.marks || "0"} marks {canEdit && (openQuestion === index ? "−" : "+")}</button>
                            {canEdit && <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => { setQuestions(items => items.filter((_, i) => i !== index)); setOpenQuestion(null); setDraftDirty(true); }}>Remove</button>}
                          </div>
                          {canEdit && openQuestion !== index ? <p className="text-muted small text-break mb-0">{q.prompt || "Question not completed"}</p> : <>
                          <div className="row g-3 mb-3">
                            <div className="col-md-7">
                              <label className="form-label">Question Type</label>
                              <select className="form-select" disabled={!canEdit} value={q.kind} onChange={e => {
                                const kind = e.target.value as Kind;
                                updateQuestion(index, { ...q, kind, choices: choicesFor(kind) });
                              }}>
                                <option value="mcq">Multiple Choice</option>
                                <option value="true_false">True / False</option>
                                <option value="short">Short Answer</option>
                                <option value="long">Long Answer</option>
                              </select>
                            </div>
                            <div className="col-md-5">
                              <label className="form-label">Marks</label>
                              <input className="form-control" type="number" min=".01" step=".01" disabled={!canEdit} value={q.marks} onChange={e => updateQuestion(index, { ...q, marks: e.target.value })} />
                            </div>
                          </div>
                          <label className="form-label">Question Text</label>
                          <textarea className="form-control mb-3" rows={2} disabled={!canEdit} value={q.prompt} onChange={e => updateQuestion(index, { ...q, prompt: e.target.value })} />
                          {isObjective(q.kind) && (
                            <div>
                              <div className="text-muted small mb-2">Select the correct answer (this will never be shown to students during the exam).</div>
                              {q.choices.map((choice, choiceIndex) => (
                                <div className="d-flex align-items-center gap-2 mb-2" key={choiceIndex}>
                                  <input
                                    type="radio"
                                    name={`correct-${index}`}
                                    checked={choice.is_correct}
                                    disabled={!canEdit}
                                    aria-label={`Correct answer for question ${index + 1}, option ${choiceIndex + 1}`}
                                    onChange={() => updateQuestion(index, {
                                      ...q, choices: q.choices.map((o, j) => ({ ...o, is_correct: j === choiceIndex })),
                                    })}
                                  />
                                  <input
                                    className="form-control" value={choice.text}
                                    disabled={!canEdit || q.kind === "true_false"}
                                    aria-label={`Option ${choiceIndex + 1}`}
                                    onChange={e => updateQuestion(index, {
                                      ...q, choices: q.choices.map((o, j) => j === choiceIndex ? { ...o, text: e.target.value } : o),
                                    })}
                                  />
                                  {canEdit && q.kind === "mcq" && q.choices.length > 2 && (
                                    <button className="btn btn-outline-danger btn-sm" type="button" onClick={() => {
                                      const next = q.choices.filter((_, j) => j !== choiceIndex);
                                      if (!next.some(o => o.is_correct)) next[0].is_correct = true;
                                      updateQuestion(index, { ...q, choices: next });
                                    }}>×</button>
                                  )}
                                </div>
                              ))}
                              {canEdit && q.kind === "mcq" && q.choices.length < 8 && (
                                <button type="button" className="btn btn-outline-secondary btn-sm mt-1" onClick={() => updateQuestion(index, {
                                  ...q, choices: [...q.choices, { text: "", is_correct: false }],
                                })}>+ Add Option</button>
                              )}
                            </div>
                          )}
                          </>}
                        </div>
                      ))}
                      {questions.length === 0 && <p className="text-muted">No questions yet. Add your first question.</p>}
                      {canEdit && <>
                        <div className="d-flex align-items-center flex-wrap gap-2 mb-4">
                          <select className="form-select w-auto" aria-label="New question type" value={newKind} onChange={e => setNewKind(e.target.value as Kind)}>
                            {Object.entries(kindLabels).map(([kind, label]) => <option value={kind} key={kind}>{label}</option>)}
                          </select>
                          <button type="button" className="btn btn-outline-primary" disabled={questions.length >= 200} onClick={() => {
                            setOpenQuestion(questions.length); setQuestions(items => [...items, fresh(newKind)]); setDraftDirty(true);
                          }}>+ Add Question</button>
                        </div>
                        <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 border-top pt-3">
                          <button type="button" className="btn btn-outline-secondary" onClick={editSchedule}>← Edit Details & Schedule</button>
                          <div className="d-flex gap-2 flex-wrap">
                            <button type="button" className="btn btn-outline-primary" disabled={!draftDirty || questions.length === 0} onClick={() => void saveQuestions()}>Save Draft Questions</button>
                            <button type="button" className="btn btn-primary" disabled={questions.length === 0} onClick={() => void saveQuestions(true)}>{busy ? "Saving..." : "Next: Review & Release →"}</button>
                          </div>
                        </div>
                        <p className="form-text mt-3 mb-0">Question changes are saved before review. You can return to this draft later.</p>
                      </>}
                      </fieldset>
                    </div>
                  </div>
                ) : (
                  <div className="card border-0 shadow-sm">
                    <div className="card-body p-4">
                      <div className="d-flex justify-content-between gap-3 align-items-start flex-wrap mb-3">
                        <div><h5 className="fw-bold mb-1">Evaluate Subjective Answers</h5><p className="text-muted mb-0">Objective marks are calculated automatically. Final results require your approval.</p></div>
                        <button
                          className="btn btn-success" type="button" disabled={busy || students.length === 0 || students.some(s => s.attempt.state !== "graded")}
                          onClick={() => void publishResult(!exam.result_published)}
                        >{exam.result_published ? "Unpublish Results" : "Publish Final Results"}</button>
                      </div>
                      {students.length === 0 ? <p className="text-muted">No students have started this exam yet.</p> : (
                        <div className="row g-4">
                          <div className="col-lg-4">
                            <div className="list-group">
                              {students.map(s => (
                                <button key={s.student_id} className={`list-group-item list-group-item-action ${activeStudent?.student_id === s.student_id ? "active" : ""}`}
                                  onClick={() => setSelected(s.student_id)}>
                                  <span className="fw-semibold">{s.student_name}</span><br />
                                  <small>{s.username} · {formatUiLabel(s.attempt.state)}</small>
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="col-lg-8">
                            {activeStudent && (
                              <>
                                <h5>{activeStudent.student_name}</h5>
                                <p className="text-muted">
                                  Objective: {activeStudent.attempt.objective_marks || "–"} / {activeStudent.attempt.objective_maximum} ·
                                  Subjective: {activeStudent.attempt.subjective_marks ?? "Pending"} / {activeStudent.attempt.subjective_maximum}
                                </p>
                                {activeStudent.questions.filter(q => !isObjective(q.kind)).map(q => {
                                  const key = `${activeStudent.attempt.id}:${q.id}`;
                                  const savedGrade = grades[key] || {
                                    marks: q.answer?.awarded_marks ?? "",
                                    feedback: q.answer?.feedback ?? "",
                                  };
                                  return (
                                    <div className="border rounded-3 p-3 mb-3" key={q.id}>
                                      <div className="fw-semibold">{q.prompt} <span className="text-muted">({q.marks} marks)</span></div>
                                      <div className="bg-light rounded-2 p-3 my-3" style={{whiteSpace:"pre-wrap"}}>{q.answer?.text_answer || "No answer submitted"}</div>
                                      <div className="row g-2">
                                        <div className="col-sm-4">
                                          <label className="form-label">Marks Awarded</label>
                                          <input type="number" className="form-control" min={0} max={q.marks} step=".01" disabled={exam.result_published || activeStudent.attempt.state === "in_progress"} value={savedGrade.marks}
                                            onChange={e => setGrades(prev => ({ ...prev, [key]: { ...savedGrade, marks: e.target.value } }))} />
                                        </div>
                                        <div className="col-sm-8">
                                          <label className="form-label">Feedback</label>
                                          <input className="form-control" disabled={exam.result_published || activeStudent.attempt.state === "in_progress"} value={savedGrade.feedback}
                                            onChange={e => setGrades(prev => ({ ...prev, [key]: { ...savedGrade, feedback: e.target.value } }))} />
                                        </div>
                                      </div>
                                      {!exam.result_published && <button className="btn btn-primary btn-sm mt-3" disabled={busy || activeStudent.attempt.state === "in_progress"} onClick={() => void saveGrade(activeStudent.attempt.id, q.id)}>Save Marks</button>}
                                    </div>
                                  );
                                })}
                                {activeStudent.questions.every(q => isObjective(q.kind)) && <p className="text-muted">This exam contains only objective questions. Nothing to grade manually.</p>}
                                {activeStudent.attempt.overall_marks !== null && <div className="alert alert-info">Calculated total: {activeStudent.attempt.overall_marks} / {activeStudent.attempt.overall_maximum} ({activeStudent.attempt.overall_percentage}%). {exam.result_published ? "Published" : "Not yet published"}</div>}
                              </>
                            )}
                          </div>
                        </div>
                      )}
                      <button type="button" className="btn btn-outline-secondary btn-sm mt-3" onClick={() => void load()}>Refresh Submissions</button>
                    </div>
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
