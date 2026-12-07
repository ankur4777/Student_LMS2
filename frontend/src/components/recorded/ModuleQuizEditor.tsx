"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;
type CourseModule = {id: number; title: string; position: number};
type Question = {prompt: string; options: string[]; correct_index: number};
type Quiz = {
  id?: number; title: string; passing_percent: number;
  duration_minutes: number; max_attempts: number;
  questions: Question[]; is_published: boolean;
};
const newQuestion = (): Question => ({prompt: "", options: ["", "", "", ""], correct_index: 0});
const newQuiz = (title: string): Quiz => ({
  title: title + " Quiz", passing_percent: 70, duration_minutes: 15,
  max_attempts: 3, questions: [], is_published: false,
});

function describeError(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(describeError).filter(Boolean).join("; ");
  if (value && typeof value === "object") return Object.entries(value)
    .map(([key, item]) => { const message = describeError(item); return message ? key + ": " + message : ""; })
    .filter(Boolean).join("; ");
  return "";
}

export default function ModuleQuizEditor({courseId, modules}: {courseId: string; modules: CourseModule[]}) {
  const router = useRouter();
  const [moduleId, setModuleId] = useState("");
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const module = modules.find(item => String(item.id) === moduleId);
  const moduleTitle = module?.title;
  const url = `${API_BASE}/api/recorded-courses/college-admin/courses/${courseId}/modules/${moduleId}/quiz/`;

  useEffect(() => {
    setQuiz(null); setError(""); setSuccess("");
    if (!moduleId || !moduleTitle) {setLoading(false); return;}
    const controller = new AbortController();
    const token = localStorage.getItem("college_admin_access_token");
    if (!token) {router.replace("/college-admin/login"); return;}
    setLoading(true);
    async function load() {
      try {
        const res = await fetch(url, {headers: {Authorization: `Bearer ${token}`}, cache: "no-store", signal: controller.signal});
        if (res.status === 401) {router.replace("/college-admin/login"); return;}
        const data = await res.json();
        if (!res.ok) throw new Error(describeError(data) || "Unable to load quiz.");
        if (!controller.signal.aborted) setQuiz(data.quiz || newQuiz(moduleTitle || "Module"));
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Unable to load quiz.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [moduleId, moduleTitle, url, router]);

  function updateQuestion(index: number, patch: Partial<Question>) {
    setQuiz(old => old ? {...old, questions: old.questions.map((q, i) => i === index ? {...q, ...patch} : q)} : old);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quiz || !module || saving) return;
    setSaving(true); setError(""); setSuccess("");
    try {
      const token = localStorage.getItem("college_admin_access_token");
      if (!token) {router.replace("/college-admin/login"); return;}
      const res = await fetch(url, {
        method: "PUT", headers: {"Content-Type": "application/json", Authorization: `Bearer ${token}`},
        body: JSON.stringify(quiz),
      });
      if (res.status === 401) {router.replace("/college-admin/login"); return;}
      const data = await res.json();
      if (!res.ok) throw new Error(describeError(data) || "Unable to save quiz.");
      setQuiz(data.quiz); setSuccess(data.quiz.is_published ? "Quiz published successfully." : "Quiz draft saved successfully.");
    } catch (err) {setError(err instanceof Error ? err.message : "Unable to save quiz.");}
    finally {setSaving(false);}
  }

  async function removeQuiz() {
    if (!quiz?.id || saving || !window.confirm("Delete this unpublished quiz and all its questions?")) return;
    setSaving(true); setError(""); setSuccess("");
    try {
      const token = localStorage.getItem("college_admin_access_token");
      if (!token) {router.replace("/college-admin/login"); return;}
      const res = await fetch(url, {method: "DELETE", headers: {Authorization: `Bearer ${token}`}});
      if (res.status === 401) {router.replace("/college-admin/login"); return;}
      if (!res.ok) throw new Error(describeError(await res.json()) || "Unable to delete quiz.");
      setQuiz(newQuiz(moduleTitle || "Module")); setSuccess("Quiz deleted.");
    } catch (err) {setError(err instanceof Error ? err.message : "Unable to delete quiz.");}
    finally {setSaving(false);}
  }

  return <div className="card border-0 shadow-sm mb-4"><div className="card-body">
    <h5 className="fw-bold mb-2">Module Quizzes</h5>
    <p className="text-muted small">Create one quiz per module. Students will take the quiz after completing the module lessons.</p>
    {!modules.length ? <p className="text-muted mb-0">Create a course module first.</p> : <>
      <label className="form-label" htmlFor="quiz-module">Select module</label>
      <select id="quiz-module" className="form-select mb-3" disabled={saving} value={moduleId} onChange={e => setModuleId(e.target.value)}>
        <option value="">Choose module</option>
        {modules.map(m => <option key={m.id} value={m.id}>Module {m.position}: {m.title}</option>)}
      </select>
      {loading && <p>Loading quiz...</p>}
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
      {success && <div className="alert alert-success" role="status">{success}</div>}
      {quiz && module && <form onSubmit={save}>
        <fieldset disabled={saving}>
          <div className="row g-3">
            <div className="col-12"><label htmlFor="quiz-title" className="form-label">Quiz title</label><input id="quiz-title" required maxLength={180} className="form-control" value={quiz.title} onChange={e => setQuiz({...quiz, title:e.target.value})}/></div>
            <div className="col-md-4"><label htmlFor="quiz-pass" className="form-label">Passing percentage</label><input id="quiz-pass" type="number" required min={1} max={100} className="form-control" value={quiz.passing_percent || ""} onChange={e => setQuiz({...quiz, passing_percent:Number(e.target.value)})}/></div>
            <div className="col-md-4"><label htmlFor="quiz-duration" className="form-label">Duration (minutes)</label><input id="quiz-duration" type="number" required min={1} max={240} className="form-control" value={quiz.duration_minutes || ""} onChange={e => setQuiz({...quiz, duration_minutes:Number(e.target.value)})}/></div>
            <div className="col-md-4"><label htmlFor="quiz-attempts" className="form-label">Maximum attempts</label><input id="quiz-attempts" type="number" required min={1} max={100} className="form-control" value={quiz.max_attempts || ""} onChange={e => setQuiz({...quiz, max_attempts:Number(e.target.value)})}/></div>
          </div>
          <div className="d-flex justify-content-between align-items-center mt-4 mb-3"><h6 className="fw-bold mb-0">Questions ({quiz.questions.length})</h6><button type="button" disabled={quiz.questions.length >= 100} className="btn btn-outline-primary btn-sm" onClick={() => setQuiz({...quiz, questions:[...quiz.questions,newQuestion()]})}>+ Add Question</button></div>
          {quiz.questions.map((q, index) => <div key={index} className="border rounded p-3 mb-3">
            <div className="d-flex justify-content-between align-items-center mb-2"><strong>Question {index+1}</strong><button type="button" className="btn btn-outline-danger btn-sm" onClick={() => setQuiz({...quiz, questions:quiz.questions.filter((_,i) => i!==index)})}>Remove</button></div>
            <label htmlFor={`quiz-q-${index}`} className="form-label">Question</label>
            <textarea id={`quiz-q-${index}`} className="form-control mb-3" rows={2} required maxLength={2000} value={q.prompt} onChange={e => updateQuestion(index,{prompt:e.target.value})}/>
            <div className="row g-2">{q.options.map((option,i) => <div key={i} className="col-md-6"><label className="form-label" htmlFor={`quiz-q-${index}-opt-${i}`}>Option {"ABCD"[i]}</label><input id={`quiz-q-${index}-opt-${i}`} className="form-control" required maxLength={1000} value={option} onChange={e => updateQuestion(index,{options:q.options.map((o,j) => j===i ? e.target.value:o)})}/></div>)}</div>
            <label htmlFor={`quiz-answer-${index}`} className="form-label mt-3">Correct answer</label><select id={`quiz-answer-${index}`} className="form-select" value={q.correct_index} onChange={e => updateQuestion(index,{correct_index:Number(e.target.value)})}>{["A","B","C","D"].map((letter,i) => <option key={letter} value={i}>Option {letter}</option>)}</select>
          </div>)}
          <div className="form-check my-3"><input id="quiz-publish" type="checkbox" className="form-check-input" checked={quiz.is_published} onChange={e => setQuiz({...quiz,is_published:e.target.checked})}/><label htmlFor="quiz-publish" className="form-check-label">Publish quiz</label></div>
          <div className="d-flex justify-content-end flex-wrap gap-2">
            {quiz.id && !quiz.is_published && <button type="button" className="btn btn-outline-danger" onClick={() => void removeQuiz()}>Delete draft</button>}
            <button type="submit" className="btn btn-primary">{saving ? "Saving..." : quiz.is_published ? "Save & Publish" : "Save Draft"}</button>
          </div>
        </fieldset>
      </form>}
    </>}
  </div></div>;
}
