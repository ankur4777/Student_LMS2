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

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;
type Course={id:number;title:string;description:string;instructor_name?:string;thumbnail_url?:string;price:string;access_duration_days:number;is_active:boolean;lesson_count:number};
function CourseThumbnail({url}:{url?:string}) {
 const [failedUrl,setFailedUrl]=useState<string|null>(null);
 return <div className="flex-shrink-0 rounded border bg-light overflow-hidden position-relative d-flex align-items-center justify-content-center" style={{width:84,height:56}}>
  <span className="small text-muted" aria-label="Default course thumbnail">Course</span>
  {url?.startsWith("https://") && failedUrl!==url && <img src={url} alt="" referrerPolicy="no-referrer" loading="lazy" className="position-absolute w-100 h-100" style={{objectFit:"cover"}} onError={()=>setFailedUrl(url)}/>}
 </div>;
}

export default function RecordedCoursesPage(){
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
 const router=useRouter(); const [courses,setCourses]=useState<Course[]>([]); const [loading,setLoading]=useState(true); const [error,setError]=useState("");
 const [showCreate,setShowCreate]=useState(false);
 const [form,setForm]=useState({title:"",description:"",instructor_name:"",thumbnail_url:"",price:"",access_duration_days:"180",is_active:false});
 const [admin]=useState<any>(()=>{try{return JSON.parse(localStorage.getItem("college_admin_user")||"{}")}catch{return {}}});
 const load=useCallback(async()=>{const token=localStorage.getItem("college_admin_access_token");if(!token){router.replace("/college-admin/login");return}
  setLoading(true);try{const r=await feedbackFetch(`${API_BASE}/api/recorded-courses/college-admin/courses/`,{headers:{Authorization:`Bearer ${token}`}}, feedbackFormRef.current);const j=await r.json();if(!r.ok)throw new Error(j.detail||"Unable to load recorded courses.");setCourses(j.courses||[])}catch(e){setError(e instanceof Error?e.message:"Unable to load recorded courses.")}finally{setLoading(false)}},[router]);
 useEffect(()=>{void load()},[load]);
 async function create(e:FormEvent){e.preventDefault();const token=localStorage.getItem("college_admin_access_token");if(!token)return;setError("");
  const r=await feedbackFetch(`${API_BASE}/api/recorded-courses/college-admin/courses/`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({...form,access_duration_days:Number(form.access_duration_days)})}, feedbackFormRef.current);
  const j=await r.json();if(!r.ok){setError(j.detail||Object.values(j).join(", "));return}setForm({title:"",description:"",instructor_name:"",thumbnail_url:"",price:"",access_duration_days:"180",is_active:false});setShowCreate(false);await load();}

 return <div className="teacher-dashboard college-detail-redesign college-manage-redesign manage-recorded-courses"><CollegeAdminSidebar/><main className="teacher-dashboard-main"><CollegeAdminTopbar name={admin.name||admin.username||"College Admin"} organization={admin.organization||""}/>
 <div className="teacher-dashboard-content"><div className="container-fluid"><div className="d-flex justify-content-between align-items-start flex-wrap gap-3 mb-4"><div><h2 className="fw-bold mb-1">Recorded Courses</h2><p className="text-muted mb-0">Create paid recorded courses and manage their lessons.</p></div><button type="button" className="btn btn-primary" aria-expanded={showCreate} onClick={()=>setShowCreate(v=>!v)}>{showCreate?"Close Form":"Create Course"}</button></div>
 {error&&<div className="alert alert-danger">{error}</div>}
 {showCreate && <div className="card border-0 shadow-sm mb-4"><div className="card-body"><h5 className="fw-bold mb-3 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="subjects" size={17}/></span><span>Create Recorded Course</span></h5><form ref={feedbackFormRef} onSubmit={create}><div className="row g-3">
 <div className="col-md-6"><label className="form-label">Course Title</label><input required className="form-control" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></div>
 <div className="col-md-3"><label className="form-label">Price (₹)</label><input required min="0" step="0.01" type="number" className="form-control" value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/></div>
 <div className="col-md-3"><label className="form-label">Access Duration (Days)</label><input name="access_duration_days" required min="1" type="number" className="form-control" value={form.access_duration_days} onChange={e=>setForm({...form,access_duration_days:e.target.value})}/></div>
 <div className="col-12"><label className="form-label">Description</label><textarea className="form-control" rows={3} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></div>
 <div className="col-md-6"><label className="form-label">Instructor Name</label><input className="form-control" maxLength={160} value={form.instructor_name} onChange={e=>setForm({...form,instructor_name:e.target.value})}/></div>
 <div className="col-md-6"><label className="form-label">Thumbnail Image URL (HTTPS)</label><input className="form-control" type="url" placeholder="https://..." value={form.thumbnail_url} onChange={e=>setForm({...form,thumbnail_url:e.target.value})}/></div>
 <div className="col-12 d-flex justify-content-between align-items-center gap-3"><p className="text-muted small mb-0">Courses start inactive. Add an active lesson before activating a course.</p><button className="btn btn-primary">Create Course</button></div>
 </div></form></div></div>}
 <div className="card border-0 shadow-sm"><div className="card-body border-bottom"><h5 className="fw-bold mb-0 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="subjects" size={17}/></span><span>Courses</span></h5></div>{loading?<div className="p-5 text-center text-muted">Loading...</div>:courses.length===0?<div className="p-5 text-center text-muted">No recorded courses created yet.</div>:<div className="table-responsive"><table className="table align-middle mb-0 college-detail-table"><thead><tr><th scope="col">Course</th><th scope="col">Price</th><th scope="col">Access</th><th scope="col">Lessons</th><th scope="col">Status</th><th></th></tr></thead><tbody>{courses.map(c=><tr key={c.id}><td><div className="d-flex align-items-start gap-3"><CourseThumbnail url={c.thumbnail_url} /><div><div className="fw-semibold">{c.title}</div><small className="text-muted d-block">{c.instructor_name ? `Instructor: ${c.instructor_name}` : "Instructor to be announced"}</small><small className="text-muted">{c.description||"No description"}</small></div></div></td><td>{money(c.price)}</td><td>{c.access_duration_days} days</td><td>{c.lesson_count}</td><td><span className={`badge ${c.is_active?"bg-success":"bg-secondary"}`}>{c.is_active?"Active":"Inactive"}</span></td><td><Link href={`/college-admin/recorded-courses/${c.id}`} className="btn btn-outline-primary btn-sm">Manage</Link></td></tr>)}</tbody></table></div>}</div>
 </div></div></main></div>
}