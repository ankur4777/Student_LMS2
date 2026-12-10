"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { formatAdminMoney as money } from "@/utils/adminFormat";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import "../../teacher/dashboard/dashboard.css";
import "../detail-pages.css";
import "../manage-pages.css";
import ManagementSummary from "@/components/college-admin/ManagementSummary";
import CourseThumbnailUpload, {courseThumbnailSrc} from "@/components/recorded/CourseThumbnailUpload";
import "./course-setup.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;
type Course={id:number;title:string;description:string;instructor_name?:string;thumbnail_url?:string;price:string;access_duration_days:number;is_active:boolean;lesson_count:number};
function CourseThumbnail({url}:{url?:string}) {
 const [failedUrl,setFailedUrl]=useState<string|null>(null);
 return <div className="flex-shrink-0 rounded border bg-light overflow-hidden position-relative d-flex align-items-center justify-content-center" style={{width:84,height:56}}>
  <span className="small text-muted" aria-label="Default course thumbnail">Course</span>
  {courseThumbnailSrc(url) && failedUrl!==url && <img src={courseThumbnailSrc(url)} alt="" referrerPolicy="no-referrer" loading="lazy" className="position-absolute w-100 h-100" style={{objectFit:"cover"}} onError={()=>setFailedUrl(url??null)}/>}
 </div>;
}

export default function RecordedCoursesPage(){
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
 const router=useRouter(); const [courses,setCourses]=useState<Course[]>([]); const [loading,setLoading]=useState(true); const [error,setError]=useState("");
 const [showCreate,setShowCreate]=useState(false);
 const [form,setForm]=useState({title:"",description:"",instructor_name:"",price:"",access_duration_days:"180"});
 const [thumbnail,setThumbnail]=useState<File|null>(null);const [creating,setCreating]=useState(false);
 const [admin]=useState<any>(()=>{try{return JSON.parse(localStorage.getItem("college_admin_user")||"{}")}catch{return {}}});
 const load=useCallback(async()=>{const token=localStorage.getItem("college_admin_access_token");if(!token){router.replace("/college-admin/login");return}
  setLoading(true);try{const r=await feedbackFetch(`${API_BASE}/api/recorded-courses/college-admin/courses/`,{headers:{Authorization:`Bearer ${token}`}}, feedbackFormRef.current);const j=await r.json();if(!r.ok)throw new Error(j.detail||"Unable to load recorded courses.");setCourses(j.courses||[])}catch(e){setError(e instanceof Error?e.message:"Unable to load recorded courses.")}finally{setLoading(false)}},[router]);
 useEffect(()=>{void load()},[load]);
 async function create(e:FormEvent){
  e.preventDefault();if(creating)return;const token=localStorage.getItem("college_admin_access_token");if(!token){router.replace("/college-admin/login");return;}
  setError("");setCreating(true);
  try{
   const fd=new FormData();Object.entries(form).forEach(([key,value])=>fd.append(key,value));fd.append("is_active","false");if(thumbnail)fd.append("thumbnail_image",thumbnail);
   const r=await feedbackFetch(`${API_BASE}/api/recorded-courses/college-admin/courses/`,{method:"POST",headers:{Authorization:`Bearer ${token}`},body:fd},feedbackFormRef.current);
   const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.detail||Object.values(j).join(", ")||"Unable to create course.");
   router.push(`/college-admin/recorded-courses/${j.course.id}?setup=modules`);
  }catch(err){setError(err instanceof Error?err.message:"Unable to create course.");}finally{setCreating(false);}
 }

 return <div className="teacher-dashboard college-detail-redesign college-manage-redesign manage-recorded-courses"><CollegeAdminSidebar/><main className="teacher-dashboard-main"><CollegeAdminTopbar name={admin.name||admin.username||"College Admin"} organization={admin.organization||""}/>
 <div className="teacher-dashboard-content"><div className="container-fluid"><div className="d-flex justify-content-between align-items-start flex-wrap gap-3 mb-4"><div><h2 className="fw-bold mb-1">Recorded Courses</h2><p className="text-muted mb-0">Create paid recorded courses and manage their lessons.</p></div><button type="button" className="btn btn-primary" disabled={creating} aria-expanded={showCreate} onClick={()=>setShowCreate(v=>!v)}>{showCreate?"Close Form":<><AdminIcon name="add" size={16}/> Create Course</>}</button></div>
 {error&&<div className="alert alert-danger" role="alert">{error}</div>}
 <ManagementSummary items={[{label:"Recorded Courses",value:courses.length,icon:"subjects",tone:"blue"},{label:"Active Courses",value:courses.filter(c=>c.is_active).length,icon:"status",tone:"green"},{label:"Inactive Courses",value:courses.filter(c=>!c.is_active).length,icon:"pending",tone:"slate"},{label:"Total Lessons",value:courses.reduce((total,c)=>total+c.lesson_count,0),icon:"live",tone:"purple"}]}/>
 {showCreate && <div className="card border-0 shadow-sm mb-4 management-course-form"><div className="card-body"><h5 className="fw-bold mb-3 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="subjects" size={17}/></span><span>Step 1 of 7 · Course Details</span></h5><p className="text-muted small mb-3">Save your course details to continue to modules, lessons, quizzes and the final review.</p><ol className="course-create-steps" aria-label="Course creation steps">{["Course Details","Modules","Video Lessons","Module Quizzes","Study Materials","Final Examination","Review & Activate"].map((label,i)=><li key={label} aria-current={i===0?"step":undefined}><span>{i+1}</span>{label}</li>)}</ol><form ref={feedbackFormRef} onSubmit={create}><div className="management-course-grid">
 <div className="management-course-title"><label htmlFor="course-title" className="form-label">Course Title <span className="text-danger">*</span></label><input id="course-title" name="title" placeholder="Enter course title" required className="form-control" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></div>
 <div className="management-course-small"><label htmlFor="course-price" className="form-label">Price (₹) <span className="text-danger">*</span></label><input id="course-price" name="price" placeholder="0.00" required min="0" step="0.01" type="number" className="form-control" value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/></div>
 <div className="management-course-small"><label htmlFor="course-access_duration_days" className="form-label">Access Duration (Days) <span className="text-danger">*</span></label><input id="course-access_duration_days" name="access_duration_days" required min="1" type="number" className="form-control" value={form.access_duration_days} onChange={e=>setForm({...form,access_duration_days:e.target.value})}/></div>
 <div className="management-course-full"><label htmlFor="course-description" className="form-label">Description</label><textarea id="course-description" name="description" placeholder="Enter course overview" className="form-control" rows={2} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></div>
 <div className="management-course-half"><label htmlFor="course-instructor_name" className="form-label">Instructor Name</label><input id="course-instructor_name" name="instructor_name" placeholder="Enter instructor name" className="form-control" maxLength={160} value={form.instructor_name} onChange={e=>setForm({...form,instructor_name:e.target.value})}/></div>
 <div className="management-course-half"><CourseThumbnailUpload file={thumbnail} onChange={setThumbnail} disabled={creating}/></div>
 <div className="management-course-actions"><p className="text-muted small mb-0"><span className="course-draft-label">Inactive draft</span> Save your details first, then add modules and active video lessons before activation.</p><button type="submit" className="btn btn-primary" disabled={creating}>{creating?"Saving Course...":"Save & Continue to Modules →"}</button></div>
 </div></form></div></div>}
 <div className="card border-0 shadow-sm"><div className="card-body border-bottom"><h5 className="fw-bold mb-0 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="subjects" size={17}/></span><span>Courses</span></h5></div>{loading?<div className="p-5 text-center text-muted">Loading...</div>:courses.length===0?<div className="p-5 text-center text-muted">No recorded courses created yet.</div>:<div className="table-responsive"><table className="table align-middle mb-0 college-detail-table"><thead><tr><th scope="col">Course</th><th scope="col">Price</th><th scope="col">Access</th><th scope="col">Lessons</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead><tbody>{courses.map(c=><tr key={c.id}><td><div className="d-flex align-items-start gap-3"><CourseThumbnail url={c.thumbnail_url} /><div><div className="fw-semibold">{c.title}</div><small className="text-muted d-block">{c.instructor_name ? `Instructor: ${c.instructor_name}` : "Instructor to be announced"}</small><small className="text-muted">{c.description||"No description"}</small></div></div></td><td>{money(c.price)}</td><td>{c.access_duration_days} days</td><td>{c.lesson_count}</td><td><span className={`badge ${c.is_active?"bg-success":"bg-secondary"}`}>{c.is_active?"Active":"Inactive"}</span></td><td><Link href={`/college-admin/recorded-courses/${c.id}`} className="btn btn-outline-primary btn-sm">{c.is_active?"Manage":"Manage / Continue Setup"}</Link></td></tr>)}</tbody></table></div>}</div>
 </div></div></main></div>
}