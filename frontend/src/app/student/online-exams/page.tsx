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
import { ExamExpiry } from "./ExamTiming";
import { formatAdminDateTime } from "@/utils/adminFormat";
import "./exam-list-refresh.css";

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

type ExamStatus = "attempted" | "active" | "in_progress" | "scheduled" | "closed" | "expired" | "unavailable";
type ExamFilter = "all" | ExamStatus;
const STATUS: Record<ExamStatus,{label:string;tone:string}> = {
  attempted:{label:"Attempted",tone:"green"},
  active:{label:"Active",tone:"teal"},
  in_progress:{label:"In Progress",tone:"amber"},
  scheduled:{label:"Upcoming",tone:"blue"},
  closed:{label:"Closed",tone:"red"},
  expired:{label:"Attempt Expired",tone:"red"},
  unavailable:{label:"Unavailable",tone:"slate"},
};
function examStatus(exam:Exam,now:number):ExamStatus {
  const state=exam.attempt?.state;
  if(state==="submitted"||state==="graded")return "attempted";
  const start=Date.parse(exam.starts_at),end=Date.parse(exam.ends_at);
  if(!Number.isFinite(start)||!Number.isFinite(end)||!Number.isFinite(now))return "unavailable";
  if(state==="in_progress"){
    const deadline=Date.parse(exam.attempt!.deadline);
    if(!Number.isFinite(deadline))return "unavailable";
    if(now>=Math.min(deadline,end))return "expired";
    return "in_progress";
  }
  if(now>=end)return "closed";
  return now<start?"scheduled":"active";
}
const FILTERS: {key:ExamFilter;label:string}[]=[
  {key:"all",label:"All"},{key:"scheduled",label:"Upcoming"},{key:"active",label:"Active"},
  {key:"in_progress",label:"In Progress"},{key:"attempted",label:"Attempted"},{key:"closed",label:"Closed"},
  {key:"expired",label:"Attempt Expired"},{key:"unavailable",label:"Unavailable"},
];

export default function StudentOnlineExamsPage() {
  const router = useRouter();
  const [serverOffset, setServerOffset] = useState(0);
  const now = useNow() + serverOffset;
  const [exams, setExams] = useState<Exam[]>([]);
  const [student, setStudent] = useState<Record<string,string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter,setFilter]=useState<ExamFilter>("all");
  const [search,setSearch]=useState("");

  useEffect(() => {
    const token = localStorage.getItem("student_access_token");
    if (!token) { router.replace("/student/login"); return; }
    try { setStudent(JSON.parse(localStorage.getItem("student_user") || "{}")); }
    catch { setStudent({}); }
    let active=true;
    let inFlight=false;
    const load = async () => {
      if(inFlight)return;
      inFlight=true;
      try {
        const response = await fetch(`${API_BASE}/api/results/student/online-exams/`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (response.status === 401) { router.replace("/student/login"); return; }
        const result = await response.json();
        if (!response.ok) throw new Error(result.detail || "Unable to load exams.");
        if(!active)return;
        setExams(result.exams || []);
        setError("");
        const serverTime=Date.parse(result.server_now);
        if(Number.isFinite(serverTime))setServerOffset(serverTime-Date.now());
      } catch (err) { if(active)setError(err instanceof Error ? err.message : "Unable to load exams."); }
      finally { inFlight=false;if(active)setLoading(false); }
    };
    const refresh=()=>{if(!document.hidden)void load();};
    void load();
    const interval=window.setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    window.addEventListener("lms:notifications-updated",refresh);
    document.addEventListener("visibilitychange",refresh);
    return()=>{active=false;window.clearInterval(interval);window.removeEventListener("focus",refresh);window.removeEventListener("lms:notifications-updated",refresh);document.removeEventListener("visibilitychange",refresh);};
  }, [router]);

  const entries=exams.map(exam=>({exam,status:examStatus(exam,now)}));
  const counts=Object.fromEntries(FILTERS.map(item=>[item.key,entries.filter(e=>item.key==="all"||e.status===item.key).length]));
  const term=search.trim().toLowerCase();
  const visible=entries.filter(({exam,status})=>(filter==="all"||status===filter)&&(!term||[exam.title,exam.subject,exam.classroom,exam.section].some(v=>(v||"").toLowerCase().includes(term))));
  const summaries=([
    {key:"all",label:"Total Exams",tone:"blue",icon:"exams"},
    {key:"scheduled",label:"Upcoming",tone:"amber",icon:"calendar"},
    {key:"active",label:"Active",tone:"teal",icon:"clock"},
    {key:"attempted",label:"Attempted",tone:"green",icon:"attendance"},
  ] as const);

  return (
    <div className="student-dashboard">
      <StudentSidebar />
      <main className="student-dashboard-main">
        <StudentTopbar name={student.name || student.username || "Student"} />
        <div className="student-dashboard-content">
          <div className="container-fluid">
            {isClassFeatureRestricted(error) ? <StudentFeatureRestricted featureName="Results" /> : (
              <div className="se-refresh">
                <header className="se-intro"><h2>Online Exams</h2><p>Take scheduled exams, track your attempts and view your results. Final marks require teacher publication.</p></header>
                {error&&<div className="alert alert-danger" role="alert">{error}</div>}
                <div className="se-stats" aria-label="Exam summary">
                  {summaries.map(item=><button type="button" key={item.key} disabled={loading} aria-pressed={filter===item.key} onClick={()=>setFilter(item.key)} className={`se-stat ${filter===item.key?"is-selected":""}`}><span className={`se-icon se-${item.tone}`}><StudentIcon name={item.icon} size={21}/></span><span><small>{item.label}</small><strong>{loading||error?"—":counts[item.key]}</strong></span></button>)}
                </div>
                <section className="se-panel" aria-labelledby="se-list-heading">
                  <div className="se-heading"><span className="se-icon se-red"><StudentIcon name="exams" size={22}/></span><div className="se-heading-copy"><h5 id="se-list-heading">My Online Exams</h5><p>View your schedule, attempts and published marks.</p></div><div className="se-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" className="form-control" aria-label="Search online exams" placeholder="Search exams..." value={search} onChange={e=>setSearch(e.target.value)}/></div></div>
                  <div className="se-filters" aria-label="Filter exams">{FILTERS.filter(item=>item.key!=="unavailable"||counts.unavailable>0).map(item=><button key={item.key} type="button" aria-pressed={filter===item.key} className={`se-filter ${filter===item.key?"is-active":""}`} onClick={()=>setFilter(item.key)}>{item.label}<span>{loading||error?"—":counts[item.key]}</span></button>)}</div>
                  {loading?<div className="se-empty" role="status">Loading online exams...</div>:error?<div className="se-empty">Unable to load exams. <button type="button" className="btn btn-outline-primary btn-sm" onClick={()=>window.location.reload()}>Try Again</button></div>:!visible.length?<div className="se-empty"><PortalEmptyIcon/><strong>{exams.length?"No matching exams":"No online exams available"}</strong><span>{exams.length?"Try a different search or status filter.":"Scheduled exams for your class and subjects will appear here."}</span>{search||filter!=="all"?<button type="button" className="btn btn-outline-primary btn-sm" onClick={()=>{setSearch("");setFilter("all");}}>Clear Filters</button>:<PortalEmptyActions links={[["My Classes","/student/classes"]]}/>}</div>:<div className="se-list">
                    {visible.map(({exam,status})=>{
                      const info=STATUS[status],attempt=exam.attempt;
                      const attempted=status==="attempted";
                      const ticking=status==="active"||status==="scheduled"||status==="in_progress";
                      const hasFinal=attempted&&attempt?.result_published===true&&attempt.overall_marks!==null;
                      const action=attempted||status==="expired"?"View Results":status==="in_progress"?"Continue Exam":status==="active"?"Start Exam":"View Exam";
                      return <article className="se-card student-exam-card" key={exam.id}>
                        <header className="se-card-head"><span className="se-icon se-red"><StudentIcon name="exams" size={22}/></span><div className="se-card-title"><h6>{exam.title}</h6><div className="se-context"><span>{exam.classroom} · Section {exam.section}</span><span>{exam.subject}</span></div></div><span className={`se-status se-${info.tone}`}><i aria-hidden="true"/>{info.label}</span></header>
                        <div className="se-details">
                          <div className="se-facts">
                            <div className="se-fact"><span className="se-icon se-blue"><StudentIcon name="assignments" size={17}/></span><div><small>Questions</small><strong>{exam.question_count}</strong></div></div>
                            <div className="se-fact"><span className="se-icon se-blue"><StudentIcon name="clock" size={17}/></span><div><small>Duration</small><strong>{exam.duration_minutes} min</strong></div></div>
                          </div>
                          <div className="se-schedule"><div><small><StudentIcon name="calendar" size={14}/> Starts</small><strong>{formatAdminDateTime(exam.starts_at)}</strong></div><div><small><StudentIcon name="calendar" size={14}/> Ends</small><strong>{formatAdminDateTime(exam.ends_at)}</strong></div></div>
                          <div className="se-timing">{ticking?<ExamExpiry deadline={status==="in_progress"?new Date(Math.min(Date.parse(attempt!.deadline),Date.parse(exam.ends_at))).toISOString():status==="scheduled"?exam.starts_at:exam.ends_at} now={now} label={status==="in_progress"?"Attempt Time Remaining":status==="scheduled"?"Exam Starts In":"Exam Expiry"} expiredLabel={status==="in_progress"?"Attempt expired":"Exam window closed"}/>:<div className="se-timing-state"><span className={`se-icon se-${attempted?"green":info.tone}`}><StudentIcon name={attempted?"attendance":"clock"} size={20}/></span><div><strong>{attempted?"Exam attempted":status==="expired"?"Attempt expired":status==="unavailable"?"Schedule unavailable":"Exam window closed"}</strong><small>{attempted?(now>=Date.parse(exam.ends_at)?"Exam window closed":"Your attempt is recorded"):status==="expired"?"Open exam to view result":status==="closed"?"No new attempts":"Check exam details"}</small></div></div>}</div>
                        </div>
                        {attempted&&attempt&&<div className="se-results">
                          <div className="se-score"><span className="se-icon se-blue"><StudentIcon name="results" size={20}/></span><div><small>Objective Score</small><strong>{attempt.objective_percentage===null?"N/A":`${attempt.objective_marks??"—"} / ${attempt.objective_maximum}`}</strong><span>{attempt.objective_percentage===null?"No objective questions":`${attempt.objective_percentage}%`}</span></div></div>
                          <div className={`se-score se-final ${hasFinal?"is-published":"is-pending"}`}><span className={`se-icon se-${hasFinal?"green":"amber"}`}><StudentIcon name={hasFinal?"results":"clock"} size={20}/></span><div><small>Final Result</small>{hasFinal?<><strong>{attempt.overall_marks} / {attempt.overall_maximum}{attempt.overall_percentage!==null?` (${attempt.overall_percentage}%)`:""}</strong><span>Published</span></>:<><strong>Pending Publication</strong><span>Awaiting teacher evaluation / publication</span></>}</div></div>
                        </div>}
                        <footer className="se-actions"><span className="se-action-note">{attempted?"View your attempt and available marks.":status==="in_progress"?"Your individual attempt timer is running.":status==="active"?"Start before the exam window closes.":status==="scheduled"?"Available from the scheduled start time.":""}</span><Link href={`/student/online-exams/${exam.id}`} className={`btn btn-sm ${attempted||status==="expired"||status==="active"||status==="in_progress"?"btn-primary":"btn-outline-secondary"}`}>{action} <StudentIcon name="arrow" size={15}/></Link></footer>
                      </article>;
                    })}
                  </div>}
                  {!loading&&!error&&<div className="se-footer">Showing {visible.length} of {exams.length} exams</div>}
                </section>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
