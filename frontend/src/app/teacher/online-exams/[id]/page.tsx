"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";
import { formatUiLabel } from "@/utils/uiLabel";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import TeacherSidebar from "@/components/teacher/TeacherSidebar";
import TeacherTopbar from "@/components/teacher/TeacherTopbar";
import "../../dashboard/dashboard.css";
import ExamWizardSteps, { validateExamSchedule, WizardSection } from "../ExamWizardSteps";
import "../exam-wizard.css";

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
const fresh = (kind: Kind = "mcq"): DraftQuestion => ({
  kind, prompt: "", marks: "1", choices: choicesFor(kind),
});
const kindLabels: Record<Kind,string> = {mcq:"Multiple Choice",true_false:"True / False",short:"Short Answer",long:"Long Answer"};
function localDateTime(value:string) {
  const d=new Date(value);
  if(!Number.isFinite(d.getTime())) return "";
  const local=new Date(d.getTime()-d.getTimezoneOffset()*60000);
  return local.toISOString().slice(0,16);
}
function questionError(questions:DraftQuestion[]) {
  if(!questions.length) return "Add at least one question.";
  if(questions.length>200) return "An exam supports at most 200 questions.";
  let total=0;
  for(const [i,q] of questions.entries()) {
    const label="Question "+(i+1);
    if(!q.prompt.trim()||q.prompt.trim().length>10000) return label+": enter a valid question (up to 10,000 characters).";
    const marks=Number(q.marks);
    if(!/^\d+(\.\d{1,2})?$|^\.\d{1,2}$/.test(q.marks.trim())||!Number.isFinite(marks)||marks<.01||marks>1000) return label+": enter marks between 0.01 and 1000, with at most two decimal places.";
    total+=Math.round(marks*100);
    if(isObjective(q.kind)){
      const choices=q.choices.map(c=>c.text.trim());
      if(choices.length<2||choices.length>8||choices.some(c=>!c||c.length>500)) return label+": enter 2–8 complete answer options (up to 500 characters each).";
      if(new Set(choices.map(c=>c.toLowerCase())).size!==choices.length) return label+": remove duplicate options.";
      if(q.choices.filter(c=>c.is_correct).length!==1) return label+": select exactly one correct answer.";
    }
  }
  return total>999999?"Total exam marks cannot exceed 9,999.99.":"";
}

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
  const [step,setStep]=useState<1|2|3|4|5>(3);
  const [draftTitle,setDraftTitle]=useState("");
  const [draftStart,setDraftStart]=useState("");
  const [draftEnd,setDraftEnd]=useState("");
  const [draftMinutes,setDraftMinutes]=useState(60);
  const [confirmed,setConfirmed]=useState(false);
  const [newKind,setNewKind]=useState<Kind>("mcq");
  const [collapsed,setCollapsed]=useState<number[]>([]);
  const settingsDirty=!!exam&&(draftTitle!==exam.title||draftStart!==localDateTime(exam.starts_at)||draftEnd!==localDateTime(exam.ends_at)||draftMinutes!==exam.duration_minutes);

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
      setDraftTitle(detail.exam.title);
      setDraftStart(localDateTime(detail.exam.starts_at));
      setDraftEnd(localDateTime(detail.exam.ends_at));
      setDraftMinutes(detail.exam.duration_minutes);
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

  const goToStep=(next:1|2|3|4|5)=>{setStep(next);setError("");setConfirmed(false);};
  useEffect(()=>{
    if(!draftDirty&&!settingsDirty)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[draftDirty,settingsDirty]);
  const saveSettings=async()=>{
    if(!draftTitle.trim()||draftTitle.trim().length>150){setError("Enter a valid exam title (up to 150 characters).");setStep(1);return;}
    const invalid=validateExamSchedule(draftStart,draftEnd,draftMinutes);
    if(invalid){setError(invalid);return;}
    setBusy(true);setError("");setMessage("");
    try{
      if(settingsDirty){
        const data=await request("",{method:"PATCH",body:JSON.stringify({title:draftTitle.trim(),starts_at:new Date(draftStart).toISOString(),ends_at:new Date(draftEnd).toISOString(),duration_minutes:draftMinutes})});
        setExam(data.exam);setDraftTitle(data.exam.title);setDraftStart(localDateTime(data.exam.starts_at));setDraftEnd(localDateTime(data.exam.ends_at));setDraftMinutes(data.exam.duration_minutes);
      }
      goToStep(3);
    }catch(err){if(err instanceof Error&&err.message!=="Unauthorized")setError(err.message);}
    finally{setBusy(false);}
  };
  const saveQuestions=async(next:3|4=3)=>{
    const invalid=questionError(questions);
    if(invalid){setError(invalid);setCollapsed([]);return;}
    setBusy(true);setError("");setMessage("");
    try{
      if(draftDirty){
        const data=await request("",{method:"PATCH",body:JSON.stringify({questions})});
        setExam(data.exam);setDraftDirty(false);
      }
      setMessage("Question paper saved as a draft.");
      goToStep(next);
    }catch(err){if(err instanceof Error&&err.message!=="Unauthorized")setError(err.message);}
    finally{setBusy(false);}
  };
  const releaseExam=async()=>{
    if(!exam||!confirmed||draftDirty||settingsDirty||busy)return;
    if(Date.parse(exam.ends_at)<=Date.now()){setError("The exam window has already ended. Update the schedule first.");return;}
    setBusy(true);setError("");setMessage("");
    try{
      await request("open/",{method:"POST"});
      setExam(current=>current?{...current,available_to_students:true}:current);
      setMessage("Exam released. Students can start only during the scheduled time window.");
      setTab("grading");
      await load();
    }catch(err){if(err instanceof Error&&err.message!=="Unauthorized")setError(err.message);}
    finally{setBusy(false);}
  };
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
  const liveMarks = questions.reduce((sum,q)=>sum+(Number.isFinite(Number(q.marks))?Number(q.marks):0),0);
  const objectiveCount=questions.filter(q=>isObjective(q.kind)).length;
  const paperType=objectiveCount===0?"Subjective":objectiveCount===questions.length?"Objective":"Mixed";
  const reviewDetails=exam?[
    ["Exam title",exam.title],["Class / Section",exam.classroom+" / "+exam.section],["Subject",exam.subject],
    ["Starts",new Date(exam.starts_at).toLocaleString()],["Ends",new Date(exam.ends_at).toLocaleString()],
    ["Time limit",exam.duration_minutes+" minutes"],["Question count",String(questions.length)],["Total marks",liveMarks.toFixed(2)],["Question paper",paperType],
  ]:[];

  return (
    <div ref={feedbackScopeRef} className="teacher-dashboard">
      <TeacherSidebar />
      <main className="teacher-dashboard-main">
        <TeacherTopbar name={teacher.name || teacher.username || "Teacher"} organization={teacher.organization || ""} />
        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <Link href="/teacher/online-exams" className="d-inline-block mb-3" onClick={e=>{if(busy||((draftDirty||settingsDirty)&&!window.confirm("Leave this draft? Unsaved changes will be lost.")))e.preventDefault();}}>← All Online Exams</Link>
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
                {canEdit ? <section className="tew-panel mb-3" aria-label="Exam creation wizard">
                  <div className="tew-panel-header"><div><span className="tew-kicker">EXAM CREATION</span><h5>Continue Exam Draft</h5><p>Your exam remains private until the final release step.</p></div><span className="tew-step-count">Step {step} of 5</span></div>
                  <ExamWizardSteps step={step}/>
                  {step===1&&<>
                    <WizardSection title="Exam Details" description="Edit the exam name. The assigned class and subject are fixed after draft creation.">
                      <div className="row g-3"><div className="col-md-6"><label className="form-label">Class / Section / Subject</label><div className="tew-note mt-0">{exam.classroom} / {exam.section} — {exam.subject}</div></div><div className="col-md-6"><label htmlFor="tew-draft-title" className="form-label">Exam Title *</label><input id="tew-draft-title" className="form-control" maxLength={150} disabled={busy} value={draftTitle} onChange={e=>setDraftTitle(e.target.value)}/></div></div>
                    </WizardSection>
                    <div className="tew-footer"><button type="button" className="btn btn-primary ms-auto" disabled={busy||!draftTitle.trim()} onClick={()=>goToStep(2)}>Next: Schedule →</button></div>
                  </>}
                  {step===2&&<>
                    <WizardSection title="Exam Schedule" description="Change the dates or per-student time limit. Times are shown in your local timezone.">
                      <div className="row g-3"><div className="col-md-4"><label htmlFor="tew-draft-start" className="form-label">Start Date and Time *</label><input id="tew-draft-start" type="datetime-local" className="form-control" disabled={busy} value={draftStart} onChange={e=>setDraftStart(e.target.value)}/></div><div className="col-md-4"><label htmlFor="tew-draft-end" className="form-label">End Date and Time *</label><input id="tew-draft-end" type="datetime-local" className="form-control" disabled={busy} value={draftEnd} onChange={e=>setDraftEnd(e.target.value)}/></div><div className="col-md-4"><label htmlFor="tew-draft-minutes" className="form-label">Time Limit (minutes) *</label><input id="tew-draft-minutes" type="number" min={1} max={360} step={1} className="form-control" disabled={busy} value={draftMinutes||""} onChange={e=>setDraftMinutes(Number(e.target.value))}/></div></div>
                      <div className="tew-note">Saving the schedule does not replace your question paper.</div>
                    </WizardSection>
                    <div className="tew-footer"><button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={()=>goToStep(1)}>← Back</button><button type="button" className="btn btn-primary" disabled={busy} onClick={()=>void saveSettings()}>{busy?"Saving...":"Save & Continue →"}</button></div>
                  </>}
                  {step===3&&<>
                    <div className="tew-section-title"><h6>Build Question Paper</h6><p>Add objective, subjective or mixed questions. Set the marks and correct answers for objective questions.</p></div>
                    <div className="tew-question-summary"><span>{questions.length} questions</span><span>{liveMarks.toFixed(2)} marks</span><span>{objectiveCount} objective</span><span>{questions.length-objectiveCount} subjective</span></div>
                  </>}
                  {(step===4||step===5)&&<>
                    <WizardSection title={step===4?"Review Question Paper":"Release Exam"} description={step===4?"Check your exam details, schedule, marks and correct answers before continuing.":"Confirm that your saved exam is ready for students."}>
                      <div className="tew-review-grid">{reviewDetails.map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
                      {step===4&&questions.map((q,i)=><article key={i} className="tew-question-review"><div className="d-flex justify-content-between flex-wrap gap-2"><strong>Question {i+1} · {kindLabels[q.kind]}</strong><small>{q.marks} marks</small></div><p>{q.prompt}</p>{isObjective(q.kind)&&<><ol type="A">{q.choices.map((c,j)=><li key={j}>{c.text}{c.is_correct&&<span className="tew-answer"> — Correct</span>}</li>)}</ol></>}</article>)}
                      {step===5&&<><div className="tew-release-warning"><strong>Important:</strong> After release, the question paper cannot be edited. Students can start only within the scheduled exam window. Results are published separately after grading.</div><label className="tew-release-check"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>I have reviewed the questions, marks, correct answers and schedule, and confirm the exam is ready.</label></>}
                    </WizardSection>
                    <div className="tew-footer"><button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={()=>goToStep(step===4?3:4)}>← Back</button><button type="button" className={step===4?"btn btn-primary":"btn btn-success"} disabled={busy||draftDirty||settingsDirty||(step===5&&!confirmed)} onClick={()=>step===4?goToStep(5):void releaseExam()}>{step===4?"Next: Release →":busy?"Releasing...":"Release Exam to Students"}</button></div>
                  </>}
                </section> : <>
                  <section className="tew-panel mb-3"><div className="tew-panel-header"><div><span className="tew-kicker">EXAM MANAGEMENT</span><h5>{exam.available_to_students?"Exam Released":"Exam Locked"}</h5><p>Manage submissions, grade subjective answers and publish final results.</p></div></div><ExamWizardSteps step={6}/><div className="tew-review-grid">{reviewDetails.map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div></section>
                  <div className="d-flex gap-2 flex-wrap mb-3">
                    <button className={`btn ${tab === "questions" ? "btn-primary" : "btn-outline-primary"}`} disabled={busy} onClick={() => setTab("questions")}>Question Paper</button>
                    <button className={`btn ${tab === "grading" ? "btn-primary" : "btn-outline-primary"}`} disabled={busy} onClick={() => setTab("grading")}>Student Submissions & Grading ({students.length})</button>
                  </div>
                </>}
                {(canEdit ? step===3 : tab==="questions") ? (
                  <div className="tew-panel">
                    {!canEdit && <div className="alert alert-info">Question paper is locked after release or the first attempt.</div>}
                    <fieldset disabled={busy}>
                      {questions.map((q, index) => (
                        <div className="border rounded-3 p-3 mb-3" key={index}>
                          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
                            <button type="button" className="btn btn-outline-secondary btn-sm" aria-expanded={!collapsed.includes(index)} onClick={()=>setCollapsed(items=>items.includes(index)?items.filter(i=>i!==index):[...items,index])}>{collapsed.includes(index)?"▸":"▾"} Question {index+1} · {kindLabels[q.kind]} · {q.marks||"0"} marks</button>
                            {canEdit && <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => { setQuestions(items => items.filter((_, i) => i !== index)); setCollapsed([]); setDraftDirty(true); }}>Remove</button>}
                          </div>
                          {!collapsed.includes(index)&&<><div className="row g-3 mb-3">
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
                      {canEdit&&<>
                        <div className="d-flex align-items-center gap-2 flex-wrap"><label htmlFor="tew-new-kind" className="form-label mb-0">New question type</label><select id="tew-new-kind" className="form-select w-auto" value={newKind} onChange={e=>setNewKind(e.target.value as Kind)}>{Object.entries(kindLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><button type="button" className="btn btn-outline-primary" disabled={questions.length>=200} onClick={()=>{setCollapsed(questions.map((_,i)=>i));setQuestions(items=>[...items,fresh(newKind)]);setDraftDirty(true);}}>+ Add Question</button></div>
                        <div className="tew-footer"><button type="button" className="btn btn-outline-secondary" onClick={()=>goToStep(2)}>← Back</button><div className="d-flex flex-wrap gap-2"><button type="button" className="btn btn-outline-primary" disabled={!draftDirty||!questions.length} onClick={()=>void saveQuestions(3)}>Save Draft</button><button type="button" className="btn btn-primary" disabled={!questions.length} onClick={()=>void saveQuestions(4)}>{busy?"Saving...":"Save & Review →"}</button></div></div>
                      </>}
                    </fieldset>
                  </div>
                ) : !canEdit ? (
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
                ) : null}
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
