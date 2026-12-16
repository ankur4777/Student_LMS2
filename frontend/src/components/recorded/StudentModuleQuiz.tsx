"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";
import DeadlineCountdown from "@/components/common/DeadlineCountdown";
import StudentIcon from "@/components/student/StudentIcon";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import CertificateCard, { type Certificate } from "./CertificateCard";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;
type Attempt = {
  id: number; number: number; title: string; deadline: string;
  submitted_at: string | null; total_questions: number; passing_percent: number;
  questions?: {prompt: string; options: string[]}[];
  answers?: Record<string, number>;
  correct_count?: number; score_percent?: number; passed?: boolean;
};
type Quiz = {
  title: string; duration_minutes: number; passing_percent: number;
  question_count: number; max_attempts: number; remaining_attempts: number;
  eligible: boolean; passed: boolean; can_start: boolean;
  active_attempt: Attempt | null; results: Attempt[]; certificate_eligible?: boolean;
  certificate?: Certificate | null; certificate_name_required?: boolean;
};

type ModuleState = {module_id: number; locked: boolean; status: "locked" | "available" | "in_progress" | "completed"; quiz_required: boolean; quiz_passed: boolean; lessons_complete: boolean};

export default function StudentModuleQuiz({courseId, moduleId, completedLessons, onModuleStates, finalExam = false, completionKey = ""}: {
  courseId: string; moduleId?: number; completedLessons: number; onModuleStates: (states: ModuleState[]) => void; finalExam?: boolean; completionKey?: string;
}) {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLElement>(null);
  const router = useRouter();
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState(0);
  const clockOffset = useRef(0);
  const pending = useRef(false);
  const mounted = useRef(true);
  const url = `${API_BASE}/api/recorded-courses/student/my-courses/${courseId}/${finalExam ? "final-exam/" : `modules/${moduleId}/quiz/`}`;
  const idPrefix = finalExam ? "final" : `module-${moduleId}`;

  const request = useCallback(async (body?: object) => {
    const token = localStorage.getItem("student_access_token");
    if (!token) {router.replace("/student/login"); throw new Error("Session expired.");}
    const response = await feedbackFetch(url, {
      method: body ? "POST" : "GET",
      headers: {Authorization: `Bearer ${token}`, "Content-Type": "application/json"},
      ...(body ? {body: JSON.stringify(body)} : {}), cache: "no-store",
    }, feedbackScopeRef.current);
    if (response.status === 401) router.replace("/student/login");
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || "Unable to load quiz.");
    if (mounted.current) {
      clockOffset.current = Date.parse(data.server_now) - Date.now();
      if (data.quiz?.active_attempt) setRemaining(Math.max(0, Math.ceil((Date.parse(data.quiz.active_attempt.deadline) - Date.now() - clockOffset.current) / 1000)));
      setQuiz(data.quiz);
      if (Array.isArray(data.module_states)) onModuleStates(data.module_states);
    }
  }, [url, router, onModuleStates]);

  useEffect(() => {mounted.current = true; return () => {mounted.current = false;};}, []);
  useEffect(() => {
    if (pending.current) return;
    let active = true;
    setLoading(true);
    request().catch(err => {if (active) setError(err.message);}).finally(() => {if (active) setLoading(false);});
    return () => {active = false;};
  }, [request, completedLessons, completionKey]);

  const act = useCallback(async (body: object) => {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError("");
    try {await request(body);}
    catch (err) {if (mounted.current) setError(err instanceof Error ? err.message : "Unable to save quiz.");}
    finally {pending.current = false; if (mounted.current) setBusy(false);}
  }, [request]);

  const attempt = quiz?.active_attempt;
  useEffect(() => {
    if (!attempt) return;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((Date.parse(attempt.deadline) - Date.now() - clockOffset.current) / 1000));
      setRemaining(seconds);
      if (seconds === 0 && !pending.current) void act({action:"submit", attempt_id:attempt.id});
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [attempt, act]);

  if (loading && !quiz) return <div className="card card-body mt-3">Loading module quiz...</div>;
  if (!quiz && !error) return null;

  const status=attempt?{label:"In progress",tone:"amber"}:quiz?.passed?{label:"Passed",tone:"green"}:quiz?.can_start?{label:"Ready to start",tone:"blue"}:quiz&&!quiz.eligible?{label:"Locked",tone:"slate"}:quiz?.remaining_attempts===0?{label:"No attempts left",tone:"red"}:{label:"Unavailable",tone:"slate"};
  return <section ref={feedbackScopeRef} className="card border-0 shadow-sm mt-3 slr-assessment" aria-label={finalExam ? "Final examination" : "Module quiz"}><div className="card-body">
    <div className="slr-resource-heading"><span className="slr-icon slr-red"><StudentIcon name={finalExam?"exams":"assignments"} size={21}/></span><div><h5 className="fw-bold">{quiz?.title || (finalExam ? "Final Examination" : "Module Quiz")}</h5><small>{finalExam?"Course completion assessment":"Module assessment"}</small></div>{quiz&&<span className={`slr-module-state slr-${status.tone}`}>{status.label}</span>}</div>
    {error && <div className="alert alert-danger" role="alert">{error}<button type="button" className="btn btn-sm btn-outline-danger ms-2" disabled={busy} onClick={() => {setError(""); void request().catch(err => setError(err.message));}}>Retry</button></div>}
    {quiz && <>
      <div className="slr-assessment-meta">{[["Questions",quiz.question_count],["Duration",`${quiz.duration_minutes} min`],["Passing Marks",`${quiz.passing_percent}%`],["Attempts Remaining",quiz.remaining_attempts]].map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
      {quiz.passed && <div className="alert alert-success">{finalExam ? "Final examination passed." : "Module quiz passed."}</div>}
      {finalExam && quiz.certificate && <CertificateCard certificate={quiz.certificate}/>}
      {finalExam && quiz.certificate_name_required && <div className="alert alert-warning">You have qualified for a certificate. Ask your college to complete your profile name, then reopen this course to issue it.</div>}
      {attempt ? <>
        <div style={{position:"sticky",top:12,zIndex:1020,background:"var(--bs-body-bg, white)",paddingTop:4}}><div className="small fw-semibold mb-1">{finalExam ? "Final examination" : "Module quiz"} · Attempt {attempt.number}</div><DeadlineCountdown deadline={attempt.deadline} now={Date.parse(attempt.deadline)-remaining*1000} prominent warningSeconds={120} expiredLabel="Time expired — submitting saved answers"/></div>
        <p className="small text-muted">Answers are saved automatically. The timer continues if you leave this page.</p>
        <fieldset disabled={busy || remaining === 0}>
          {attempt.questions?.map((question, index) => <div key={index} className="border rounded p-3 mb-3">
            <div className="fw-semibold mb-2">{index+1}. {question.prompt}</div>
            {question.options.map((option,i) => <div className="form-check mb-1" key={i}>
              <input className="form-check-input" type="radio" id={`${idPrefix}-attempt-${attempt.id}-${index}-${i}`} name={`${idPrefix}-attempt-${attempt.id}-${index}`} checked={attempt.answers?.[String(index)]===i} onChange={() => void act({action:"answer",attempt_id:attempt.id,question_index:index,option_index:i})}/>
              <label className="form-check-label" htmlFor={`${idPrefix}-attempt-${attempt.id}-${index}-${i}`}>{String.fromCharCode(65+i)}. {option}</label>
            </div>)}
          </div>)}
          <button type="button" className="btn btn-primary" onClick={() => {if (window.confirm("Submit this attempt? You cannot change answers afterward.")) void act({action:"submit",attempt_id:attempt.id});}}>{finalExam ? "Submit Exam" : "Submit Quiz"}</button>
        </fieldset>
      </> : quiz.can_start ? <button type="button" className="btn btn-primary" disabled={busy} onClick={() => {if(window.confirm("Start the timed quiz now?")) void act({action:"start"});}}>{finalExam ? "Start Final Exam" : "Start Quiz"}</button>
        : !quiz.passed && <p className="text-muted mb-2 slr-assessment-note">{!quiz.eligible ? (finalExam ? "Complete all course lessons and pass required module quizzes to unlock the final exam." : "Complete all active module lessons to unlock the quiz.") : quiz.remaining_attempts === 0 ? "No quiz attempts remaining." : "Quiz is currently unavailable."}</p>}
      {quiz.results.length > 0 && <div className="mt-3"><h6>{finalExam ? "Final Exam Results" : "Quiz Results"}</h6><div className="table-responsive"><table className="table table-sm"><thead><tr><th>Attempt</th><th>Score</th><th>Result</th></tr></thead><tbody>{quiz.results.map(result => <tr key={result.id}><td>{result.number}</td><td>{result.correct_count}/{result.total_questions} ({result.score_percent}%)</td><td className={result.passed ? "text-success" : "text-danger"}>{result.passed ? "Passed" : "Failed"}</td></tr>)}</tbody></table></div></div>}
    </>}
  </div></section>;
}
