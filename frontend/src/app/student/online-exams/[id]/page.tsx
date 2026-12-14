"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";

import { countdown } from "@/utils/countdown";
import useNow from "@/hooks/useNow";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import StudentSidebar from "@/components/student/studentsidebar";
import StudentTopbar from "@/components/student/studentTopbar";
import StudentFeatureRestricted, { isClassFeatureRestricted } from "@/components/student/StudentFeatureRestricted";
import "../../dashboard/dashboard.css";
import "../online-exams.css";
import { ExamExpiry } from "../ExamTiming";
import StudentIcon from "@/components/student/StudentIcon";
import { formatAdminDateTime } from "@/utils/adminFormat";
import "./exam-detail-refresh.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;
type Question = {
  id: number;
  kind: "mcq" | "true_false" | "short" | "long";
  prompt: string; marks: string;
  choices: { id: number; text: string }[];
  answer?: { selected_choice_id: number | null; text_answer: string };
};
type Exam = {
  id: number; title: string; subject: string; classroom: string; section: string;
  starts_at: string; ends_at: string; duration_minutes: number;
};
type Attempt = {
  id: number; state: "in_progress" | "submitted" | "graded";
  started_at: string; submitted_at: string | null; deadline: string;
  objective_marks: string | null; objective_maximum: string; objective_percentage: number | null;
  subjective_marks: string | null; subjective_maximum: string;
  result_published: boolean; overall_marks: string | null;
  overall_maximum: string; overall_percentage: number | null;
};
const isObjective = (kind: string) => kind === "mcq" || kind === "true_false";

export default function StudentOnlineExamPage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const params = useParams();
  const router = useRouter();
  const id = String(params.id);
  const [student, setStudent] = useState<Record<string,string>>({});
  const [exam, setExam] = useState<Exam | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<number,string>>({});
  const [serverOffset, setServerOffset] = useState(0);
  const clockNow = useNow() + serverOffset;
  const [remaining, setRemaining] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refreshingResult,setRefreshingResult]=useState(false);
  const [saving, setSaving] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const submitRef = useRef(false);
  const autosaveTimers = useRef<Record<number, number>>({});

  useEffect(() => () => {
    Object.values(autosaveTimers.current).forEach(window.clearTimeout);
  }, []);

  const request = useCallback(async (path: string, init: RequestInit = {}) => {
    const token = localStorage.getItem("student_access_token");
    if (!token) { router.replace("/student/login"); throw new Error("Unauthorized"); }
    const response = await feedbackFetch(`${API_BASE}/api/results/student/online-exams/${id}/${path}`, {
      ...init,
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
    }, feedbackScopeRef.current);
    if (response.status === 401) { router.replace("/student/login"); throw new Error("Unauthorized"); }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || "Unable to complete this action.");
    return data;
  }, [id, router]);

  const load = useCallback(async () => {
    const data = await request("");
    setExam(data.exam);
    if (data.server_now) setServerOffset(Date.parse(data.server_now) - Date.now());
    setAttempt(data.attempt);
    setQuestions(data.questions || []);
    const restored: Record<number,string> = {};
    (data.questions || []).forEach((q: Question) => {
      restored[q.id] = isObjective(q.kind)
        ? q.answer?.selected_choice_id?.toString() || ""
        : q.answer?.text_answer || "";
    });
    setAnswers(restored);
    if (data.attempt?.state !== "in_progress") setRemaining(null);
  }, [request]);

  useEffect(() => {
    try { setStudent(JSON.parse(localStorage.getItem("student_user") || "{}")); }
    catch { setStudent({}); }
    const init = async () => {
      try { await load(); }
      catch (err) { if (err instanceof Error && err.message !== "Unauthorized") setError(err.message); }
      finally { setLoading(false); }
    };
    void init();
  }, [load]);

  const persist = useCallback(async (question: Question, value: string) => {
    if (!attempt || attempt.state !== "in_progress") return;
    if (isObjective(question.kind) && !value) return;
    setSaving(question.id);
    try {
      await request(`questions/${question.id}/answer/`, {
        method: "PUT",
        body: JSON.stringify(
          isObjective(question.kind)
            ? { choice_id: Number(value) }
            : { text_answer: value }
        ),
      });
      setNotice("Answer saved.");
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") setError(err.message);
      throw err;
    } finally { setSaving(null); }
  }, [attempt, request]);

  const start = async () => {
    setBusy(true); setError("");
    try {
      await request("start/", { method: "POST" });
      await load();
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") setError(err.message);
    } finally { setBusy(false); }
  };

  const submit = useCallback(async (expired = false) => {
    if (submitRef.current) return;
    submitRef.current = true;
    setBusy(true); setError("");
    try {
      Object.values(autosaveTimers.current).forEach(window.clearTimeout);
      autosaveTimers.current = {};
      if (!expired) {
        // Flush unsaved typing before submission, including the focused text area.
        for (const question of questions) {
          const value = answers[question.id] || "";
          if (isObjective(question.kind) && !value) continue;
          await persist(question, value);
        }
      }
      const data = await request("submit/", { method: "POST" });
      setAttempt(data.attempt);
      setQuestions([]);
      setRemaining(null);
      setNotice("Exam submitted. Your objective score is available below.");
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") setError(err.message);
      try { await load(); } catch { /* show original error */ }
    } finally {
      setBusy(false);
      submitRef.current = false;
    }
  }, [answers, load, persist, questions, request]);

  useEffect(() => {
    if (attempt?.state !== "in_progress") return;
    const update = () => {
      const seconds = Math.max(0, Math.ceil(
        (new Date(attempt.deadline).getTime() - (Date.now() + serverOffset)) / 1000
      ));
      setRemaining(seconds);
      if (seconds === 0 && !submitRef.current) void submit(true);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [attempt?.deadline, attempt?.state, serverOffset, submit]);

  const submitted = attempt?.state === "submitted" || attempt?.state === "graded";
  const startTime=exam?Date.parse(exam.starts_at):NaN;
  const endTime=exam?Date.parse(exam.ends_at):NaN;
  const validWindow=Number.isFinite(startTime)&&Number.isFinite(endTime)&&endTime>startTime;
  const inProgress=attempt?.state==="in_progress";
  const upcoming=validWindow&&clockNow<startTime;
  const closed=validWindow&&clockNow>=endTime;
  const finalVisible=!!(submitted&&attempt?.result_published&&attempt.overall_marks!==null);
  const refreshResult=async()=>{
    if(refreshingResult||!submitted)return;
    setRefreshingResult(true);setError("");
    try{await load();setNotice("Result refreshed.");}
    catch(err){if(err instanceof Error&&err.message!=="Unauthorized")setError(err.message);}
    finally{setRefreshingResult(false);}
  };


  return (
    <div ref={feedbackScopeRef} className="student-dashboard">
      <StudentSidebar />
      <main className="student-dashboard-main">
        <StudentTopbar name={student.name || student.username || "Student"} />
        <div className="student-dashboard-content">
          <div className="container-fluid">
            <Link href="/student/online-exams" className="sed-back"><span aria-hidden="true">←</span> All Online Exams</Link>
            {isClassFeatureRestricted(error) ? <StudentFeatureRestricted featureName="Results" /> : (
              <div className="sed-detail">
                <header className="sed-intro"><h2>{exam?.title || "Online Exam"}</h2>{exam&&<div className="sed-context"><span>{exam.subject}</span><span>{exam.classroom} · Section {exam.section}</span></div>}</header>
                {error && <div className="alert alert-danger" role="alert">{error}</div>}
                {notice && <div className="alert alert-info">{notice}</div>}
                {loading ? <div className="card border-0 shadow-sm p-4">Loading your exam...</div> : exam && (
                  <>
                    {attempt?.state === "in_progress" && <div className={`alert ${remaining !== null && remaining < 120 ? "alert-danger" : "alert-primary"} d-flex justify-content-between align-items-center`} style={{ position: "sticky", top: 12, zIndex: 1020 }} role="timer" aria-label="Exam time remaining">
                      <strong>Exam time remaining</strong><strong className="fs-4">{countdown(attempt.deadline, clockNow)}</strong>
                    </div>}
                    <section className="sed-panel student-exam-card" aria-labelledby="sed-window-title">
                      <div className="sed-heading"><span className="sed-icon sed-red"><StudentIcon name="calendar" size={22}/></span><div className="sed-heading-copy"><h5 id="sed-window-title">Exam Window</h5><p>One attempt per student · Your timer starts when you begin.</p></div><span className={`sed-status sed-${submitted?"green":inProgress?"amber":!validWindow?"slate":closed?"red":upcoming?"blue":"teal"}`}><i aria-hidden="true"/>{submitted?"Attempted":inProgress?"In Progress":!validWindow?"Unavailable":closed?"Closed":upcoming?"Upcoming":"Active"}</span></div>
                      <div className="sed-window-grid">
                        <div className="sed-fact"><span className="sed-icon sed-blue"><StudentIcon name="clock" size={18}/></span><div><small>Time Limit</small><strong>{exam.duration_minutes} min</strong></div></div>
                        <div className="sed-fact"><span className="sed-icon sed-blue"><StudentIcon name="calendar" size={18}/></span><div><small>Starts</small><strong>{formatAdminDateTime(exam.starts_at)}</strong></div></div>
                        <div className="sed-fact"><span className="sed-icon sed-blue"><StudentIcon name="calendar" size={18}/></span><div><small>Ends</small><strong>{formatAdminDateTime(exam.ends_at)}</strong></div></div>
                        <div className="sed-timing">
                          {submitted?<div className="sed-fact-state"><span className="sed-icon sed-green"><StudentIcon name="attendance" size={20}/></span><div><strong>Exam attempted</strong><small>{closed?"Exam window closed":"Your attempt is recorded"}</small></div></div>:inProgress||validWindow&&!closed?<ExamExpiry deadline={inProgress?attempt!.deadline:upcoming?exam.starts_at:exam.ends_at} now={clockNow} label={inProgress?"Attempt Time Remaining":upcoming?"Exam Starts In":"Exam Window Expiry"} expiredLabel={inProgress?"Attempt expired":"Exam window closed"}/>:<div className="sed-fact-state"><span className="sed-icon sed-red"><StudentIcon name="clock" size={20}/></span><div><strong>{closed?"Exam window closed":"Schedule unavailable"}</strong><small>{closed?"No new attempts":"Check exam details"}</small></div></div>}
                        </div>
                      </div>
                      {!attempt&&<div className="sed-actions"><span>Start within the scheduled window to view the question paper.</span><button type="button" className="btn btn-primary" disabled={busy||!validWindow||upcoming||closed} onClick={()=>void start()}>{busy?"Starting...":"Start Exam"} <StudentIcon name="arrow" size={16}/></button></div>}
                    </section>
                    {!attempt && <div className="alert alert-info">Start the exam during its scheduled window to view and answer questions. The timer begins when you start.</div>}
                    {attempt?.state === "in_progress" && (
                      <>
                        {questions.map((q, index) => (
                          <section className="card border-0 shadow-sm mb-3" key={q.id}>
                            <div className="card-body p-4">
                              <div className="d-flex justify-content-between gap-2 mb-3">
                                <strong>Question {index + 1}</strong>
                                <span className="text-muted">{q.marks} marks</span>
                              </div>
                              <p style={{whiteSpace:"pre-wrap"}}>{q.prompt}</p>
                              {isObjective(q.kind) ? q.choices.map(choice => (
                                <label key={choice.id} className="d-flex align-items-center gap-2 border rounded-3 px-3 py-2 mb-2">
                                  <input type="radio" name={`question-${q.id}`} checked={answers[q.id] === String(choice.id)} value={choice.id}
                                    onChange={e => {
                                      setAnswers(current => ({ ...current, [q.id]: e.target.value }));
                                      setError(""); setNotice("");
                                      void persist(q, e.target.value).catch(() => {});
                                    }} />
                                  <span>{choice.text}</span>
                                </label>
                              )) : (
                                <textarea className="form-control" rows={q.kind === "long" ? 7 : 3}
                                  placeholder="Type your answer here"
                                  value={answers[q.id] || ""}
                                  onChange={e => {
                                    const value = e.target.value;
                                    setAnswers(current => ({ ...current, [q.id]: value }));
                                    setNotice("");
                                    window.clearTimeout(autosaveTimers.current[q.id]);
                                    autosaveTimers.current[q.id] = window.setTimeout(() => {
                                      void persist(q, value).catch(() => {});
                                    }, 900);
                                  }}
                                  onBlur={e => {
                                    window.clearTimeout(autosaveTimers.current[q.id]);
                                    void persist(q, e.target.value).catch(() => {});
                                  }}
                                />
                              )}
                              {saving === q.id && <div className="text-muted small mt-2">Saving answer...</div>}
                            </div>
                          </section>
                        ))}
                        <div className="card border-0 shadow-sm">
                          <div className="card-body d-flex flex-wrap justify-content-between align-items-center gap-3">
                            <span className="text-muted small">Check your answers before final submission. You cannot edit them afterward.</span>
                            <button className="btn btn-primary" disabled={busy} onClick={() => {
                              if (window.confirm("Submit your exam? You cannot change answers afterward.")) void submit();
                            }}>{busy ? "Submitting..." : "Submit Exam"}</button>
                          </div>
                        </div>
                      </>
                    )}
                    {submitted&&attempt&&(
                      <section className="sed-panel" aria-labelledby="sed-result-title">
                        <div className="sed-heading"><span className="sed-icon sed-red"><StudentIcon name="results" size={22}/></span><div className="sed-heading-copy"><h5 id="sed-result-title">Your Exam Result</h5><p>Review your marks and final result publication status.</p></div><span className={`sed-status sed-${finalVisible?"green":"amber"}`}><i aria-hidden="true"/>{finalVisible?"Published":"Pending Publication"}</span></div>
                        <div className="sed-score-grid">
                          <div className="sed-score"><span className="sed-icon sed-blue"><StudentIcon name="exams" size={21}/></span><div><small>Objective Marks</small><strong>{Number(attempt.objective_maximum)>0?`${attempt.objective_marks??"—"} / ${attempt.objective_maximum}`:"N/A"}</strong><p>{Number(attempt.objective_maximum)<=0?"No objective questions":attempt.objective_percentage===null?"Score unavailable":`${attempt.objective_percentage}% · Available immediately`}</p></div></div>
                          <div className="sed-score"><span className={`sed-icon sed-${finalVisible?"green":"amber"}`}><StudentIcon name="assignments" size={21}/></span><div><small>Subjective Marks</small><strong>{Number(attempt.subjective_maximum)<=0?"N/A":finalVisible&&attempt.subjective_marks!==null?`${attempt.subjective_marks} / ${attempt.subjective_maximum}`:"Pending"}</strong><p>{Number(attempt.subjective_maximum)<=0?"No subjective questions":finalVisible&&attempt.subjective_marks!==null?"Teacher evaluated":"Awaiting evaluation / publication"}</p></div></div>
                        </div>
                        <div className={`sed-final ${finalVisible?"is-published":"is-pending"}`}>
                          <span className={`sed-icon sed-${finalVisible?"green":"amber"}`}><StudentIcon name={finalVisible?"results":"clock"} size={24}/></span>
                          <div className="sed-final-copy"><small>Final Result</small>{finalVisible?<><strong>{attempt.overall_marks} / {attempt.overall_maximum}</strong><p>Overall marks published by your teacher.</p></>:<><strong>Awaiting final result</strong><p>Your teacher will evaluate subjective answers and publish the overall marks and percentage.</p></>}</div>
                          {finalVisible&&attempt.overall_percentage!==null&&<div className="sed-percent"><strong>{attempt.overall_percentage}%</strong><small>Overall Percentage</small></div>}
                        </div>
                        <div className="sed-actions"><span>{attempt.submitted_at?`Attempted on ${formatAdminDateTime(attempt.submitted_at)}`:"Your exam attempt has been recorded."}</span><button type="button" className="btn btn-outline-primary btn-sm" disabled={refreshingResult||busy} onClick={()=>void refreshResult()}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/></svg>{refreshingResult?"Refreshing...":"Refresh Result"}</button></div>
                      </section>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
