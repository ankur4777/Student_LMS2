"use client";
import { useRef as useFeedbackFormRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import ModuleQuizEditor from "@/components/recorded/ModuleQuizEditor";
import ModuleMaterials from "@/components/recorded/ModuleMaterials";
import "../../../teacher/dashboard/dashboard.css";
import "../../detail-pages.css";

const API_BASE=process.env.NEXT_PUBLIC_API_BASE_URL;
type LessonModule = {id:number;title:string;position:number};
type CourseLesson = {id:number;title:string;description?:string;position:number;module_id:number|null;is_active:boolean};
type LessonSort = "module-position" | "module-name" | "lesson-position";
function nextLessonPosition(lessons:any[], moduleId:string) {
 return String(Math.max(0,...(lessons||[]).filter(l=>String(l.module_id??"")===moduleId).map(l=>Number(l.position)))+1);
}
export default function RecordedCourseManagePage(){
  const courseFeedbackForm = useFeedbackFormRef<HTMLFormElement>(null);
  const moduleFeedbackForm = useFeedbackFormRef<HTMLFormElement>(null);
  const lessonFeedbackForm = useFeedbackFormRef<HTMLFormElement>(null);
 const {id}=useParams<{id:string}>();const router=useRouter();const [course,setCourse]=useState<any>(null);const [error,setError]=useState("");const [loading,setLoading]=useState(true);
 const [lesson,setLesson]=useState({title:"",description:"",position:"1",module_id:"",video:null as File|null});
 const [moduleForm,setModuleForm]=useState({id:0,title:"",description:"",position:"1"});
 const [moduleBusy,setModuleBusy]=useState(false);
 const [lessonModuleFilter,setLessonModuleFilter]=useState("all");
 const [lessonSort,setLessonSort]=useState<LessonSort>("module-position");
 const [success,setSuccess]=useState("");
 const [admin]=useState<any>(()=>{try{return JSON.parse(localStorage.getItem("college_admin_user")||"{}")}catch{return {}}});
 const load=useCallback(async()=>{const token=localStorage.getItem("college_admin_access_token");if(!token){router.replace("/college-admin/login");return}setLoading(true);try{const r=await feedbackFetch(`${API_BASE}/api/recorded-courses/college-admin/courses/${id}/`,{headers:{Authorization:`Bearer ${token}`}});const j=await r.json();if(!r.ok)throw new Error(j.detail||"Unable to load course.");setCourse(j.course);setModuleForm({id:0,title:"",description:"",position:String(Math.max(0,...(j.course.modules||[]).map((m:any)=>m.position))+1)});setLesson(old=>({...old,position:nextLessonPosition(j.course.lessons,old.module_id)}))}catch(e){setError(e instanceof Error?e.message:"Unable to load course.")}finally{setLoading(false)}},[id,router]);
 useEffect(()=>{setLessonModuleFilter("all");setLessonSort("module-position");},[id]);
 useEffect(()=>{void load()},[load]);
 async function moduleRequest(path:string,method:string,body?:object,feedbackForm?:HTMLFormElement|null){
  const token=localStorage.getItem("college_admin_access_token");
  if(!token){router.replace("/college-admin/login");throw new Error("Session expired.");}
  const r=await feedbackFetch(`${API_BASE}/api/recorded-courses/college-admin/${path}`,{method,headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},...(body?{body:JSON.stringify(body)}:{})}, feedbackForm);
  if(r.status===401){router.replace("/college-admin/login");throw new Error("Session expired.");}
  if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.detail||"Unable to save changes.");}
 }
 async function saveModule(e:FormEvent){
  e.preventDefault();setModuleBusy(true);setError("");setSuccess("");
  try{await moduleRequest(`courses/${id}/modules/${moduleForm.id?moduleForm.id+"/":""}`,moduleForm.id?"PATCH":"POST",{title:moduleForm.title,description:moduleForm.description,position:Number(moduleForm.position)},moduleFeedbackForm.current);setSuccess("Module saved successfully.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Unable to save module.");}finally{setModuleBusy(false);}
 }
 async function deleteModule(moduleId:number){
  if(!window.confirm("Delete this empty module?"))return;
  setModuleBusy(true);setError("");setSuccess("");
  try{await moduleRequest(`courses/${id}/modules/${moduleId}/`,"DELETE");setSuccess("Module deleted.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Unable to delete module.");}finally{setModuleBusy(false);}
 }
 async function moveLesson(lessonId:number,moduleId:string){
  setModuleBusy(true);setError("");setSuccess("");
  try{await moduleRequest(`lessons/${lessonId}/`,"PATCH",{module_id:moduleId||null,position:Number(nextLessonPosition(course.lessons,moduleId))});setSuccess("Lesson module updated.");await load();}
  catch(e){setError(e instanceof Error?e.message:"Unable to move lesson.");}finally{setModuleBusy(false);}
 }
 async function update(e:FormEvent){e.preventDefault();const token=localStorage.getItem("college_admin_access_token");if(!token)return;const r=await feedbackFetch(`${API_BASE}/api/recorded-courses/college-admin/courses/${id}/`,{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({title:course.title,description:course.description,instructor_name:course.instructor_name||"",thumbnail_url:course.thumbnail_url||"",price:course.price,access_duration_days:Number(course.access_duration_days),is_active:course.is_active})}, courseFeedbackForm.current);const j=await r.json();if(!r.ok){setError(j.detail||Object.values(j).join(", "));return}setCourse({...course,...j.course});}
 async function upload(e:FormEvent){e.preventDefault();if(!lesson.video)return;const token=localStorage.getItem("college_admin_access_token");if(!token)return;const fd=new FormData();fd.append("title",lesson.title);fd.append("description",lesson.description);fd.append("position",lesson.position);fd.append("video",lesson.video);if(lesson.module_id)fd.append("module_id",lesson.module_id);const r=await feedbackFetch(`${API_BASE}/api/recorded-courses/college-admin/courses/${id}/lessons/`,{method:"POST",headers:{Authorization:`Bearer ${token}`},body:fd}, lessonFeedbackForm.current);const j=await r.json();if(!r.ok){setError(j.detail||Object.values(j).join(", "));return}setLesson({title:"",description:"",position:nextLessonPosition([...(course.lessons||[]),j.lesson],lesson.module_id),module_id:lesson.module_id,video:null});await load();}
 if(loading)return <div className="p-5 text-center">Loading recorded course...</div>;if(!course)return <div className="p-5 text-danger">{error||"Course not found."}</div>;
 const courseModules:LessonModule[]=[...(course.modules||[])].sort((a,b)=>a.position-b.position||a.id-b.id);
 const courseLessons:CourseLesson[]=course.lessons||[];
 const moduleById=new Map(courseModules.map(m=>[String(m.id),m]));
 const moduleFilter=lessonModuleFilter==="all"||lessonModuleFilter==="unassigned"||moduleById.has(lessonModuleFilter)?lessonModuleFilter:"all";
 const visibleLessons=courseLessons.filter(l=>moduleFilter==="all"||(moduleFilter==="unassigned"?l.module_id==null:String(l.module_id)===moduleFilter)).sort((a,b)=>{
  const lessonOrder=()=>a.position-b.position||a.id-b.id;
  if(lessonSort==="lesson-position")return lessonOrder();
  const am=moduleById.get(String(a.module_id)),bm=moduleById.get(String(b.module_id));
  // Keep lessons without a module at the end in either module sort.
  if(!am||!bm)return am?-1:bm?1:lessonOrder();
  if(am.id===bm.id)return lessonOrder();
  if(lessonSort==="module-name")return am.title.localeCompare(bm.title,undefined,{numeric:true,sensitivity:"base"})||am.position-bm.position||am.id-bm.id;
  return am.position-bm.position||am.id-bm.id;
 });
 return <div className="teacher-dashboard college-detail-redesign detail-recorded-courses"><CollegeAdminSidebar/><main className="teacher-dashboard-main"><CollegeAdminTopbar name={admin.name||admin.username||"College Admin"} organization={admin.organization||""}/><div className="teacher-dashboard-content"><div className="container-fluid">
 <div className="mb-4"><button className="btn btn-link px-0" onClick={()=>router.push("/college-admin/recorded-courses")}>← Back to Recorded Courses</button><div className="d-flex flex-wrap justify-content-between align-items-center gap-2"><h2 className="fw-bold mb-1 college-detail-title">Manage Recorded Course</h2><button type="button" className="btn btn-outline-primary" onClick={()=>router.push(`/college-admin/recorded-courses/${id}/progress`)}>Student Progress Reports</button></div></div>{error&&<div className="alert alert-danger">{error}</div>}{success&&<div className="alert alert-success" role="status">{success}</div>}
 <div className="card border-0 shadow-sm mb-4"><div className="card-body"><h5 className="fw-bold mb-3 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="documents" size={17}/></span><span>Course Details</span></h5><form ref={courseFeedbackForm} onSubmit={update}><div className="row g-3"><div className="col-md-6"><label className="form-label">Title</label><input name="title" required className="form-control" value={course.title} onChange={e=>setCourse({...course,title:e.target.value})}/></div><div className="col-md-3"><label className="form-label">Price (₹)</label><input name="price" type="number" min="0" step=".01" required className="form-control" value={course.price} onChange={e=>setCourse({...course,price:e.target.value})}/></div><div className="col-md-3"><label className="form-label">Access Days</label><input name="access_duration_days" type="number" min="1" required className="form-control" value={course.access_duration_days} onChange={e=>setCourse({...course,access_duration_days:e.target.value})}/></div><div className="col-12"><label className="form-label">Description</label><textarea name="description" rows={3} className="form-control" value={course.description} onChange={e=>setCourse({...course,description:e.target.value})}/></div><div className="col-md-6"><label className="form-label">Instructor Name</label><input name="instructor_name" className="form-control" maxLength={160} value={course.instructor_name||""} onChange={e=>setCourse({...course,instructor_name:e.target.value})}/></div><div className="col-md-6"><label className="form-label">Thumbnail Image URL (HTTPS)</label><input name="thumbnail_url" className="form-control" type="url" value={course.thumbnail_url||""} onChange={e=>setCourse({...course,thumbnail_url:e.target.value})}/>{typeof course.thumbnail_url === "string" && course.thumbnail_url.startsWith("https://") && <img src={course.thumbnail_url} alt="Course thumbnail preview" referrerPolicy="no-referrer" style={{display:"block",maxWidth:"100%",width:160,height:90,objectFit:"cover",marginTop:8,borderRadius:8}} onError={e=>{e.currentTarget.style.display="none";}} key={course.thumbnail_url} />}</div><div className="col-12 d-flex justify-content-between"><div className="form-check"><input name="is_active" type="checkbox" className="form-check-input" checked={course.is_active} onChange={e=>setCourse({...course,is_active:e.target.checked})}/><label className="form-check-label">Active</label></div><button className="btn btn-primary">Save Changes</button></div></div></form></div></div>
 <div className="card border-0 shadow-sm mb-4"><div className="card-body">
 <h5 className="fw-bold mb-3 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="sections" size={17}/></span><span>Course Modules</span></h5>
 <form ref={moduleFeedbackForm} onSubmit={saveModule} className="row g-3 mb-3">
 <div className="col-md-7"><label htmlFor="module-title" className="form-label">Module Title</label><input id="module-title" required maxLength={180} className="form-control" value={moduleForm.title} onChange={e=>setModuleForm({...moduleForm,title:e.target.value})}/></div>
 <div className="col-md-3"><label htmlFor="module-position" className="form-label">Position</label><input id="module-position" required min={1} max={2147483647} type="number" className="form-control" value={moduleForm.position} onChange={e=>setModuleForm({...moduleForm,position:e.target.value})}/></div>
 <div className="col-12"><label htmlFor="module-description" className="form-label">Description</label><textarea id="module-description" className="form-control" value={moduleForm.description} onChange={e=>setModuleForm({...moduleForm,description:e.target.value})}/></div>
 <div className="col-12 d-flex gap-2 justify-content-end">{moduleForm.id!==0&&<button type="button" className="btn btn-outline-secondary" onClick={()=>setModuleForm({id:0,title:"",description:"",position:String(Math.max(0,...(course.modules||[]).map((m:any)=>m.position))+1)})}>Cancel</button>}<button disabled={moduleBusy} className="btn btn-primary">{moduleForm.id?"Save Module":"Add Module"}</button></div>
 </form>
 {!(course.modules||[]).length?<p className="text-muted mb-0">No modules yet. Existing lessons remain available.</p>:<div className="table-responsive"><table className="table align-middle college-detail-table"><thead><tr><th scope="col">Position</th><th scope="col">Module</th><th scope="col">Lessons</th><th scope="col">Actions</th></tr></thead><tbody>{course.modules.map((m:any)=><tr key={m.id}><td>{m.position}</td><td>{m.title}<div className="small text-muted">{m.description}</div></td><td>{(course.lessons||[]).filter((l:any)=>l.module_id===m.id).length}</td><td><div className="d-flex gap-2"><button type="button" disabled={moduleBusy} className="btn btn-sm btn-outline-primary" onClick={()=>setModuleForm({id:m.id,title:m.title,description:m.description,position:String(m.position)})}>Edit</button><button type="button" disabled={moduleBusy||(course.lessons||[]).some((l:any)=>l.module_id===m.id)} className="btn btn-sm btn-outline-danger" onClick={()=>void deleteModule(m.id)}>Delete</button></div></td></tr>)}</tbody></table></div>}
 </div></div>
 <ModuleQuizEditor courseId={id} modules={course.modules||[]}/>
 <ModuleQuizEditor courseId={id} modules={[]} finalExam/>
 <ModuleMaterials courseId={id} modules={course.modules||[]}/>
 <div className="card border-0 shadow-sm mb-4"><div className="card-body"><h5 className="fw-bold mb-3 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="live" size={17}/></span><span>Upload Lesson</span></h5><form ref={lessonFeedbackForm} onSubmit={upload}><div className="row g-3"><div className="col-md-6"><label htmlFor="upload-module" className="form-label">Module</label><select id="upload-module" className="form-select" value={lesson.module_id} onChange={e=>setLesson({...lesson,module_id:e.target.value,position:nextLessonPosition(course.lessons,e.target.value)})}><option value="">Unassigned</option>{(course.modules||[]).map((m:any)=><option key={m.id} value={m.id}>{m.title}</option>)}</select></div><div className="col-md-6"><label className="form-label">Lesson Title</label><input required className="form-control" value={lesson.title} onChange={e=>setLesson({...lesson,title:e.target.value})}/></div><div className="col-md-2"><label className="form-label">Position</label><input name="position" required min="1" type="number" className="form-control" value={lesson.position} onChange={e=>setLesson({...lesson,position:e.target.value})}/></div><div className="col-md-4"><label className="form-label">Video</label><input required accept=".mp4,.webm,.mov,video/*" type="file" className="form-control" onChange={e=>setLesson({...lesson,video:e.target.files?.[0]||null})}/></div><div className="col-12"><label className="form-label">Description</label><textarea className="form-control" value={lesson.description} onChange={e=>setLesson({...lesson,description:e.target.value})}/></div><div className="col-12 text-end"><button className="btn btn-success">Upload Lesson</button></div></div></form></div></div>
 <div className="card border-0 shadow-sm">
  <div className="card-body border-bottom">
   <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
    <div><h5 className="fw-bold mb-1 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="subjects" size={17}/></span><span>Lessons</span></h5><small className="text-muted" role="status">Showing {visibleLessons.length} of {courseLessons.length} lessons</small></div>
    <div className="d-flex align-items-end flex-wrap gap-2">
     <div style={{minWidth:160,flex:"1 1 160px"}}><label htmlFor="lessons-module-filter" className="form-label small mb-1">Filter by module</label><select id="lessons-module-filter" className="form-select form-select-sm" value={moduleFilter} onChange={e=>setLessonModuleFilter(e.target.value)}>
      <option value="all">All Modules</option>
      {courseModules.map(m=><option key={m.id} value={m.id}>{m.title} ({courseLessons.filter(l=>String(l.module_id)===String(m.id)).length})</option>)}
      <option value="unassigned">Unassigned ({courseLessons.filter(l=>l.module_id==null).length})</option>
     </select></div>
     <div style={{minWidth:180,flex:"1 1 180px"}}><label htmlFor="lessons-sort" className="form-label small mb-1">Sort by</label><select id="lessons-sort" className="form-select form-select-sm" value={lessonSort} onChange={e=>setLessonSort(e.target.value as LessonSort)}>
      <option value="module-position">Module order</option><option value="module-name">Module name (A–Z)</option><option value="lesson-position">Lesson position</option>
     </select></div>
     {(moduleFilter!=="all"||lessonSort!=="module-position")&&<button type="button" className="btn btn-sm btn-outline-secondary" onClick={()=>{setLessonModuleFilter("all");setLessonSort("module-position");}}>Reset</button>}
    </div>
   </div>
  </div>
  {!courseLessons.length?<div className="p-4 text-muted">No lessons uploaded yet.</div>:!visibleLessons.length?<div className="p-4 text-muted">No lessons in this module. <button type="button" className="btn btn-link btn-sm p-0" onClick={()=>setLessonModuleFilter("all")}>Show all lessons</button></div>:<div className="table-responsive">
   <table className="table align-middle mb-0 college-detail-table"><thead><tr><th scope="col">Position</th><th scope="col">Lesson</th><th scope="col">Module</th><th scope="col">Status</th></tr></thead>
    <tbody>{visibleLessons.map(l=><tr key={l.id}><td>{l.position}</td><td><div className="fw-semibold">{l.title}</div><small className="text-muted">{l.description||"-"}</small></td><td><select aria-label={`Module for ${l.title}`} className="form-select form-select-sm" disabled={moduleBusy} value={l.module_id??""} onChange={e=>void moveLesson(l.id,e.target.value)}><option value="">Unassigned</option>{courseModules.map(m=><option key={m.id} value={m.id}>{m.title}</option>)}</select></td><td><span className={`badge ${l.is_active?"bg-success":"bg-secondary"}`}>{l.is_active?"Active":"Inactive"}</span></td></tr>)}</tbody>
   </table>
  </div>}
 </div>
 </div></div></main></div>
}