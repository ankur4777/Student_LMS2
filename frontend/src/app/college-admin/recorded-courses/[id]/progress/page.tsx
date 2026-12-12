"use client";
import { formatUiLabel } from "@/utils/uiLabel";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import "../../../../teacher/dashboard/dashboard.css";
import "../../../detail-pages.css";
import "../../../manage-pages.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;
type Attempt = {number:number; title:string; status:string; score_percent:number|null; total_questions:number; correct_count:number|null; submitted_at:string|null};
type Module = {module_id:number; title:string; position:number; status:string; lesson_count:number; completed_lessons:number; quiz_required:boolean; quiz_passed:boolean; quiz_attempts:Attempt[]};
type Lesson = {id:number; title:string; module_id:number|null; watched_percent:number; video_provider?:string; completion_method?:string; completed:boolean; updated_at:string|null};
type Student = {
  access_id:number; student_name:string; admission_number:string; access_status:string;
  learning_status:string; lesson_percent:number; completed_lessons:number; lesson_count:number;
  average_watched_percent:number|null; self_reported_completed_lessons?:number; completed_modules:number; module_count:number;
  required_quizzes:number; passed_required_quizzes:number; exam_status:string; exam_best_score:number|null;
  exam_attempts:number; certificate_status:string; certificate_id:string|null;
  last_activity:string|null; access_expires_at:string|null; certificate_issued_at:string|null;
  modules?:Module[]; lessons?:Lesson[]; final_exam_results?:Attempt[];
};
type Report = {course:{id:number;title:string}; summary:{students:number;active_access:number;learning_completed:number;final_exam_passed:number;certificates_issued:number;average_lesson_percent:number}; students:Student[]; page:number; page_size:number};
const label = formatUiLabel;
const date = (value:string|null) => value ? new Date(value).toLocaleString() : "—";

function Attempts({items}:{items:Attempt[]}) {
  return items.length===0 ? <p className="small text-muted mb-2">No attempts yet.</p> :
  <div className="table-responsive"><table className="table table-sm college-detail-table"><thead><tr><th scope="col">Attempt</th><th scope="col">Score</th><th scope="col">Result</th><th scope="col">Submitted</th></tr></thead>
  <tbody>{items.map(a=><tr key={a.number}><td>{a.number}</td><td>{a.score_percent===null?"—":`${a.correct_count}/${a.total_questions} (${a.score_percent}%)`}</td><td>{label(a.status)}</td><td>{date(a.submitted_at)}</td></tr>)}</tbody></table></div>;
}

export default function CourseProgressPage(){
  const {id}=useParams<{id:string}>();
  const router=useRouter();
  const [admin,setAdmin]=useState<{name?:string;username?:string;organization?:string}>({});
  const [search,setSearch]=useState("");
  const [filters,setFilters]=useState({access_status:"",learning_status:"",exam_status:"",certificate_status:""});
  const [page,setPage]=useState(1);
  const [report,setReport]=useState<Report|null>(null);
  const [detail,setDetail]=useState<Student|null>(null);
  const [detailId,setDetailId]=useState<number|null>(null);
  const [detailLoading,setDetailLoading]=useState(false);
  const [detailError,setDetailError]=useState("");
  const [loading,setLoading]=useState(true);
  const [exporting,setExporting]=useState(false);
  const [error,setError]=useState("");
  const base=`${API_BASE}/api/recorded-courses/college-admin/courses/${id}/progress/`;
  const request=useCallback(async(path:string,signal?:AbortSignal)=>{
    const token=localStorage.getItem("college_admin_access_token");
    if(!token){router.replace("/college-admin/login");throw new Error("Session expired.");}
    const response=await fetch(base+path,{headers:{Authorization:`Bearer ${token}`},cache:"no-store",signal});
    if(response.status===401)router.replace("/college-admin/login");
    if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.detail||"Unable to load report.");}
    return response;
  },[base,router]);
  const query = new URLSearchParams({...filters,search}).toString();
  useEffect(()=>{try{setAdmin(JSON.parse(localStorage.getItem("college_admin_user")||"{}"));}catch{}},[]);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setError("");
    const timer=window.setTimeout(()=>{
      request(`?${query}&page=${page}`,controller.signal).then(r=>r.json()).then(data=>{
        if(!controller.signal.aborted)setReport(data);
      }).catch(err=>{if(!controller.signal.aborted){setError(err.message);setReport(null);}})
        .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    },250);
    return()=>{window.clearTimeout(timer);controller.abort();};
  },[request,query,page]);
  useEffect(()=>{
    setDetail(null);setDetailError("");
    if(detailId===null){setDetailLoading(false);return;}
    const controller=new AbortController();
    setDetailLoading(true);
    request(`${detailId}/`,controller.signal).then(r=>r.json()).then(data=>{
      if(!controller.signal.aborted)setDetail(data.student);
    }).catch(err=>{if(!controller.signal.aborted)setDetailError(err.message);})
      .finally(()=>{if(!controller.signal.aborted)setDetailLoading(false);});
    return()=>controller.abort();
  },[request,detailId]);
  function changeFilter(field:keyof typeof filters,value:string){setPage(1);setDetailId(null);setFilters(old=>({...old,[field]:value}));}
  async function download(){
    setExporting(true);setError("");
    try{const res=await request(`?${query}&export=csv`);const url=URL.createObjectURL(await res.blob());const a=document.createElement("a");
      a.href=url;a.download=`course-${id}-progress.csv`;document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(err){setError(err instanceof Error?err.message:"Export failed.");}finally{setExporting(false);}
  }
  const filterFields: {field:keyof typeof filters;title:string;values:string[]}[]=[
    {field:"access_status",title:"Access",values:["active","expired","revoked","inactive","scheduled"]},
    {field:"learning_status",title:"Learning",values:["not_started","in_progress","completed"]},
    {field:"exam_status",title:"Final Exam",values:["not_started","in_progress","passed","failed"]},
    {field:"certificate_status",title:"Certificate",values:["issued","eligible","not_eligible"]},
  ];
  return <div className="teacher-dashboard college-detail-redesign college-manage-redesign manage-recorded-courses-id-progress"><CollegeAdminSidebar/><main className="teacher-dashboard-main">
    <CollegeAdminTopbar name={admin.name||admin.username||"College Admin"} organization={admin.organization||""}/>
    <div className="teacher-dashboard-content"><div className="container-fluid">
      <Link href={`/college-admin/recorded-courses/${id}`} className="btn btn-link px-0">← Back to Manage Course</Link>
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3"><div><h2 className="fw-bold mb-1">Student Progress Reports</h2><p className="text-muted mb-0">{report?.course.title||"Recorded course"}</p></div><button type="button" className="btn btn-outline-primary" disabled={exporting||loading} onClick={()=>void download()}>{exporting?"Exporting...":"Export CSV"}</button></div>
      <div className="card card-body border-0 shadow-sm mb-3"><div className="row g-3">
        <div className="col-lg-4"><label htmlFor="report-search" className="form-label">Search Students</label><input id="report-search" className="form-control" placeholder="Name or admission number" value={search} onChange={e=>{setSearch(e.target.value);setPage(1);setDetailId(null);}}/></div>
        {filterFields.map(filter=><div className="col-md-6 col-lg-2" key={filter.field}><label htmlFor={filter.field} className="form-label">{filter.title}</label><select id={filter.field} className="form-select" value={filters[filter.field]} onChange={e=>changeFilter(filter.field,e.target.value)}><option value="">All</option>{filter.values.map(v=><option value={v} key={v}>{label(v)}</option>)}</select></div>)}
      </div></div>
      {error&&<div className="alert alert-danger" role="alert">{error}</div>}
      {loading?<div className="card card-body">Loading progress reports...</div>:report&&<>
        <p className="small text-muted">Summary reflects the current filters. Learning completion excludes the final exam; lesson progress is based on completed videos.</p>
        <div className="row g-3 mb-3">{[
          ["Students",report.summary.students],["Active access",report.summary.active_access],
          ["Learning completed",report.summary.learning_completed],["Final exam passed",report.summary.final_exam_passed],
          ["Certificates issued",report.summary.certificates_issued],["Avg. lesson completion",report.summary.average_lesson_percent+"%"]
        ].map(([title,value])=><div className="col-6 col-lg-4 col-xl-2" key={title}><div className="card card-body border-0 shadow-sm h-100"><div className="small text-muted">{title}</div><strong className="fs-4">{value}</strong></div></div>)}</div>
        <div className="card border-0 shadow-sm mb-3"><div className="table-responsive"><table className="table align-middle mb-0 college-detail-table"><thead><tr><th scope="col">Student</th><th scope="col">Access</th><th scope="col">Lessons</th><th scope="col">Modules</th><th scope="col">Required Quizzes</th><th scope="col">Final Exam</th><th scope="col">Certificate</th><th scope="col">Action</th></tr></thead><tbody>
          {report.students.length===0?<tr><td colSpan={8} className="text-muted p-4">No matching students.</td></tr>:report.students.map(s=><tr key={s.access_id}><td><strong>{s.student_name}</strong><div className="small text-muted">{s.admission_number}</div></td><td>{label(s.access_status)}</td><td style={{minWidth:120}}>{s.completed_lessons}/{s.lesson_count} ({s.lesson_percent}%)<div className="progress mt-1" style={{height:6}} role="progressbar" aria-label="Lesson completion" aria-valuenow={s.lesson_percent} aria-valuemin={0} aria-valuemax={100}><div className="progress-bar" style={{width:`${s.lesson_percent}%`}}/></div></td><td>{s.completed_modules}/{s.module_count}</td><td>{s.passed_required_quizzes}/{s.required_quizzes}</td><td>{label(s.exam_status)}{s.exam_best_score!==null&&<div className="small">{s.exam_best_score}%</div>}</td><td>{label(s.certificate_status)}</td><td><button type="button" className="btn btn-sm btn-outline-primary" onClick={()=>setDetailId(s.access_id)}>View Details</button></td></tr>)}
        </tbody></table></div><div className="card-body d-flex justify-content-between align-items-center flex-wrap gap-2"><small>Page {page} · {report.summary.students} matching students</small><div className="d-flex gap-2"><button type="button" className="btn btn-sm btn-outline-secondary" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</button><button type="button" className="btn btn-sm btn-outline-secondary" disabled={page*report.page_size>=report.summary.students} onClick={()=>setPage(p=>p+1)}>Next</button></div></div></div>
      </>}
      {detailId!==null&&<section className="card card-body border-0 shadow-sm mb-4" aria-label="Individual student progress">
        <div className="d-flex justify-content-between align-items-center mb-3"><h5 className="mb-0 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="students" size={17}/></span><span>Individual Student Progress</span></h5><button type="button" className="btn btn-sm btn-outline-secondary" onClick={()=>setDetailId(null)}>Close</button></div>
        {detailLoading?<p>Loading student details...</p>:detailError?<div className="alert alert-danger">{detailError}</div>:detail&&<>
          <h5>{detail.student_name} <small className="text-muted">{detail.admission_number}</small></h5>
          <p className="small">Learning: {label(detail.learning_status)} · Average tracked video watched: {detail.average_watched_percent===null?"N/A":detail.average_watched_percent+"%"} · Self-reported lessons: {detail.self_reported_completed_lessons||0} · Last activity: {date(detail.last_activity)} · Access expires: {date(detail.access_expires_at)}</p>
          <h6 className="fw-bold">Modules and Quiz Attempts</h6>
          {detail.modules?.length===0&&<p className="text-muted small">No active course modules.</p>}
          {detail.modules?.map(module=><div className="border rounded p-3 mb-2" key={module.module_id}><strong>Module {module.position}: {module.title}</strong><p className="small mb-1">{label(module.status)} · {module.completed_lessons}/{module.lesson_count} lessons complete · {module.quiz_required?(module.quiz_passed?"Required quiz passed":"Required quiz pending"):"No published quiz required"}</p><Attempts items={module.quiz_attempts}/></div>)}
          <h6 className="fw-bold mt-3">Video Lesson Progress</h6><div className="table-responsive"><table className="table table-sm college-detail-table"><thead><tr><th scope="col">Lesson</th><th scope="col">Watched</th><th scope="col">Completed</th></tr></thead><tbody>{detail.lessons?.map(l=><tr key={l.id}><td>{l.title}</td><td>{l.video_provider==="drive"?"Not tracked":l.watched_percent+"%"}</td><td>{l.completed?(l.video_provider==="drive"?"Yes (self-reported)":"Yes"):"No"}</td></tr>)}</tbody></table></div>
          <h6 className="fw-bold">Final Examination History</h6><Attempts items={detail.final_exam_results||[]}/>
          <h6 className="fw-bold">Certificate</h6><p>{label(detail.certificate_status)}{detail.certificate_id&&<> · <Link href={`/verify-certificate/${detail.certificate_id}`} target="_blank" rel="noopener noreferrer">Verify Certificate</Link> · Issued {date(detail.certificate_issued_at)}</>}</p>
        </>}
      </section>}
    </div></div>
  </main></div>;
}
