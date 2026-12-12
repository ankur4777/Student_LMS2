"use client";
import VideoSourceInput from "@/components/recorded/VideoSourceInput";

import { useRef as useFeedbackFormRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import ModuleQuizEditor from "@/components/recorded/ModuleQuizEditor";
import ModuleMaterials from "@/components/recorded/ModuleMaterials";
import CourseThumbnailUpload from "@/components/recorded/CourseThumbnailUpload";
import "../course-setup.css";
import "../../../teacher/dashboard/dashboard.css";
import "../../detail-pages.css";

const API_BASE=process.env.NEXT_PUBLIC_API_BASE_URL;
type LessonModule = {id:number;title:string;position:number};
type CourseLesson = {id:number;title:string;description?:string;position:number;module_id:number|null;is_active:boolean;video_source?:"file"|"link";video_provider?:string};
const setupSteps = [{id:"details",label:"Course Details"},{id:"modules",label:"Modules"},{id:"lessons",label:"Video Lessons"},{id:"quizzes",label:"Module Quizzes"},{id:"materials",label:"Study Materials"},{id:"exam",label:"Final Examination"},{id:"review",label:"Review & Activate"}] as const;
type SetupStep = typeof setupSteps[number]["id"];
type LessonSort = "module-position" | "module-name" | "lesson-position";
function nextLessonPosition(lessons:any[], moduleId:string) {
 return String(Math.max(0,...(lessons||[]).filter(l=>String(l.module_id??"")===moduleId).map(l=>Number(l.position)))+1);
}
export default function RecordedCourseManagePage(){
  const courseFeedbackForm = useFeedbackFormRef<HTMLFormElement>(null);
  const moduleFeedbackForm = useFeedbackFormRef<HTMLFormElement>(null);
  const lessonFeedbackForm = useFeedbackFormRef<HTMLFormElement>(null);
 const {id}=useParams<{id:string}>();const router=useRouter();const [course,setCourse]=useState<any>(null);const [error,setError]=useState("");const [loading,setLoading]=useState(true);
 const [lesson,setLesson]=useState({title:"",description:"",position:"1",module_id:"",video:null as File|null,videoUrl:""});
 const [lessonInputKey,setLessonInputKey]=useState(0);
 const [editingVideoId,setEditingVideoId]=useState<number|null>(null);
 const [replacementFile,setReplacementFile]=useState<File|null>(null);
 const [replacementUrl,setReplacementUrl]=useState("");
 const [moduleForm,setModuleForm]=useState({id:0,title:"",description:"",position:"1"});
 const [moduleBusy,setModuleBusy]=useState(false);
 const [lessonModuleFilter,setLessonModuleFilter]=useState("all");
 const [lessonSort,setLessonSort]=useState<LessonSort>("module-position");
 const [success,setSuccess]=useState("");
 const [step,setStep]=useState<SetupStep>("details");const [thumbnail,setThumbnail]=useState<File|null>(null);const [courseBusy,setCourseBusy]=useState(false);const [lessonBusy,setLessonBusy]=useState(false);
 useEffect(()=>{const value=new URLSearchParams(window.location.search).get("setup");if(setupSteps.some(item=>item.id===value))setStep(value as SetupStep);else setStep("details");},[id]);
 function navigateStep(value:SetupStep){setStep(value);setError("");setSuccess("");const url=new URL(window.location.href);url.searchParams.set("setup",value);window.history.replaceState(window.history.state,"",url);window.scrollTo({top:0,behavior:"auto"});}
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
 async function update(e:FormEvent){e.preventDefault();if(courseBusy)return;const token=localStorage.getItem("college_admin_access_token");if(!token){router.replace("/college-admin/login");return;}setError("");setSuccess("");setCourseBusy(true);
  try{const fd=new FormData();for(const [key,value] of Object.entries({title:course.title,description:course.description,instructor_name:course.instructor_name||"",price:course.price,access_duration_days:course.access_duration_days}))fd.append(key,String(value));if(thumbnail)fd.append("thumbnail_image",thumbnail);
  const r=await feedbackFetch(`${API_BASE}/api/recorded-courses/college-admin/courses/${id}/`,{method:"PATCH",headers:{Authorization:`Bearer ${token}`},body:fd},courseFeedbackForm.current);const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.detail||Object.values(j).join(", ")||"Unable to save course.");setCourse((old:any)=>({...old,...j.course}));setThumbnail(null);navigateStep("modules");setSuccess("Course details saved.");
  }catch(err){setError(err instanceof Error?err.message:"Unable to save course.");}finally{setCourseBusy(false);}}
 async function setActivation(active:boolean){if(courseBusy)return;if(active && !window.confirm("Activate this course and make it available to eligible students?"))return;setCourseBusy(true);setError("");setSuccess("");
  try{const token=localStorage.getItem("college_admin_access_token");if(!token){router.replace("/college-admin/login");return;}const r=await feedbackFetch(`${API_BASE}/api/recorded-courses/college-admin/courses/${id}/`,{method:"PATCH",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({is_active:active})});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.detail||Object.values(j).join(", ")||"Unable to update status.");setCourse((old:any)=>({...old,...j.course}));setSuccess(active?"Course activated successfully.":"Course deactivated.");
  }catch(err){setError(err instanceof Error?err.message:"Unable to update status.");}finally{setCourseBusy(false);}}
 async function upload(e:FormEvent){e.preventDefault();if((!lesson.video&&!lesson.videoUrl.trim())||lessonBusy)return;const token=localStorage.getItem("college_admin_access_token");if(!token){router.replace("/college-admin/login");return;}setLessonBusy(true);setError("");setSuccess("");try{const fd=new FormData();fd.append("title",lesson.title);fd.append("description",lesson.description);fd.append("position",lesson.position);if(lesson.video)fd.append("video",lesson.video);else fd.append("video_url",lesson.videoUrl.trim());if(lesson.module_id)fd.append("module_id",lesson.module_id);const r=await feedbackFetch(`${API_BASE}/api/recorded-courses/college-admin/courses/${id}/lessons/`,{method:"POST",headers:{Authorization:`Bearer ${token}`},body:fd},lessonFeedbackForm.current);const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.detail||Object.values(j).join(", ")||"Unable to upload lesson.");setLesson({title:"",description:"",position:nextLessonPosition([...(course.lessons||[]),j.lesson],lesson.module_id),module_id:lesson.module_id,video:null,videoUrl:""});setLessonInputKey(value=>value+1);setSuccess("Lesson uploaded successfully.");await load();}catch(err){setError(err instanceof Error?err.message:"Unable to upload lesson.");}finally{setLessonBusy(false);}}

 async function replaceLessonVideo(e:FormEvent){e.preventDefault();if(editingVideoId===null||lessonBusy||(!replacementFile&&!replacementUrl.trim()))return;if(!window.confirm("Replace this video? Existing watch progress for this lesson will reset if the source changes."))return;const token=localStorage.getItem("college_admin_access_token");if(!token){router.replace("/college-admin/login");return;}setLessonBusy(true);setError("");setSuccess("");try{const fd=new FormData();if(replacementFile)fd.append("video",replacementFile);else fd.append("video_url",replacementUrl.trim());const response=await feedbackFetch(`${API_BASE}/api/recorded-courses/college-admin/lessons/${editingVideoId}/`,{method:"PATCH",headers:{Authorization:`Bearer ${token}`},body:fd});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.detail||Object.values(result).join(", ")||"Unable to replace video.");setEditingVideoId(null);setReplacementFile(null);setReplacementUrl("");setSuccess("Lesson video updated.");await load();}catch(err){setError(err instanceof Error?err.message:"Unable to replace video.");}finally{setLessonBusy(false);}}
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
 const stepIndex=setupSteps.findIndex(item=>item.id===step);
 const activeLessons=courseLessons.filter(l=>l.is_active);
 const modulesWithoutLessons=courseModules.filter(m=>!activeLessons.some(l=>l.module_id===m.id));
 const ready=courseModules.length>0&&modulesWithoutLessons.length===0;
 const legacyReady=courseModules.length===0&&activeLessons.length>0;
 const busy=moduleBusy||courseBusy||lessonBusy;
 const nextStep=()=>{if(step==="details"){courseFeedbackForm.current?.requestSubmit();return;}if(step==="modules"&&!courseModules.length){setError("Add and save at least one module before continuing.");return;}if(step==="lessons"&&!ready){setError("Upload at least one active video lesson for every module before continuing.");return;}if(stepIndex<setupSteps.length-1)navigateStep(setupSteps[stepIndex+1].id);};
 return <div className="teacher-dashboard college-detail-redesign detail-recorded-courses course-setup-page"><CollegeAdminSidebar/><main className="teacher-dashboard-main"><CollegeAdminTopbar name={admin.name||admin.username||"College Admin"} organization={admin.organization||""}/><div className="teacher-dashboard-content"><div className="container-fluid">
 <div className="mb-4"><button className="btn btn-link px-0" onClick={()=>router.push("/college-admin/recorded-courses")}>← Back to Recorded Courses</button><div className="d-flex flex-wrap justify-content-between align-items-center gap-2"><h2 className="fw-bold mb-1 college-detail-title">{course.is_active?"Manage Recorded Course":"Set Up Recorded Course"}</h2><button type="button" className="btn btn-outline-primary" onClick={()=>router.push(`/college-admin/recorded-courses/${id}/progress`)}>Student Progress Reports</button></div></div>{error&&<div className="alert alert-danger">{error}</div>}{success&&<div className="alert alert-success" role="status">{success}</div>}
 <section className="course-setup-banner"><div><h3>{course.title}</h3><p>Step {stepIndex+1} of {setupSteps.length} · {setupSteps[stepIndex].label}</p></div><span className={`badge ${course.is_active?"bg-success":"bg-secondary"}`}>{course.is_active?"Active":"Inactive draft"}</span></section>
 <nav className="course-setup-steps" aria-label="Course setup steps">{setupSteps.map((item,i)=><button key={item.id} type="button" disabled={busy} aria-current={step===item.id?"step":undefined} className={step===item.id?"current":""} onClick={()=>navigateStep(item.id)}><span>{i+1}</span>{item.label}</button>)}</nav>
 <p className="course-setup-hint">Save changes in each section before continuing. Modules and lessons are required for a new course setup; quizzes, materials and final examination can be configured before activation or later.</p>
 <div hidden={step!=="details"}>
 <div className="card border-0 shadow-sm mb-4"><div className="card-body"><h5 className="fw-bold mb-3 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="documents" size={17}/></span><span>Course Details</span></h5><form ref={courseFeedbackForm} onSubmit={update}><div className="row g-3"><div className="col-md-6"><label className="form-label">Title</label><input name="title" required className="form-control" value={course.title} onChange={e=>setCourse({...course,title:e.target.value})}/></div><div className="col-md-3"><label className="form-label">Price (₹)</label><input name="price" type="number" min="0" step=".01" required className="form-control" value={course.price} onChange={e=>setCourse({...course,price:e.target.value})}/></div><div className="col-md-3"><label className="form-label">Access Days</label><input name="access_duration_days" type="number" min="1" required className="form-control" value={course.access_duration_days} onChange={e=>setCourse({...course,access_duration_days:e.target.value})}/></div><div className="col-12"><label className="form-label">Description</label><textarea name="description" rows={3} className="form-control" value={course.description} onChange={e=>setCourse({...course,description:e.target.value})}/></div><div className="col-md-6"><label className="form-label">Instructor Name</label><input name="instructor_name" className="form-control" maxLength={160} value={course.instructor_name||""} onChange={e=>setCourse({...course,instructor_name:e.target.value})}/></div><div className="col-md-6"><CourseThumbnailUpload key={course.thumbnail_url||"empty"} file={thumbnail} currentUrl={course.thumbnail_url} onChange={setThumbnail} disabled={courseBusy}/></div><div className="col-12 text-end"><button type="submit" className="btn btn-primary" disabled={courseBusy}>{courseBusy?"Saving...":"Save & Continue →"}</button></div></div></form></div></div></div>
 <div hidden={step!=="modules"}><div className="card border-0 shadow-sm mb-4"><div className="card-body">
 <h5 className="fw-bold mb-3 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="sections" size={17}/></span><span>Course Modules</span></h5>
 <form ref={moduleFeedbackForm} onSubmit={saveModule} className="row g-3 mb-3">
 <div className="col-md-7"><label htmlFor="module-title" className="form-label">Module Title</label><input id="module-title" required maxLength={180} className="form-control" value={moduleForm.title} onChange={e=>setModuleForm({...moduleForm,title:e.target.value})}/></div>
 <div className="col-md-3"><label htmlFor="module-position" className="form-label">Position</label><input id="module-position" required min={1} max={2147483647} type="number" className="form-control" value={moduleForm.position} onChange={e=>setModuleForm({...moduleForm,position:e.target.value})}/></div>
 <div className="col-12"><label htmlFor="module-description" className="form-label">Description</label><textarea id="module-description" className="form-control" value={moduleForm.description} onChange={e=>setModuleForm({...moduleForm,description:e.target.value})}/></div>
 <div className="col-12 d-flex gap-2 justify-content-end">{moduleForm.id!==0&&<button type="button" className="btn btn-outline-secondary" onClick={()=>setModuleForm({id:0,title:"",description:"",position:String(Math.max(0,...(course.modules||[]).map((m:any)=>m.position))+1)})}>Cancel</button>}<button disabled={moduleBusy} className="btn btn-primary">{moduleForm.id?"Save Module":"Add Module"}</button></div>
 </form>
 {!(course.modules||[]).length?<p className="text-muted mb-0">No modules yet. Existing lessons remain available.</p>:<div className="table-responsive"><table className="table align-middle college-detail-table"><thead><tr><th scope="col">Position</th><th scope="col">Module</th><th scope="col">Lessons</th><th scope="col">Actions</th></tr></thead><tbody>{course.modules.map((m:any)=><tr key={m.id}><td>{m.position}</td><td>{m.title}<div className="small text-muted">{m.description}</div></td><td>{(course.lessons||[]).filter((l:any)=>l.module_id===m.id).length}</td><td><div className="d-flex gap-2"><button type="button" disabled={moduleBusy} className="btn btn-sm btn-outline-primary" onClick={()=>setModuleForm({id:m.id,title:m.title,description:m.description,position:String(m.position)})}>Edit</button><button type="button" disabled={moduleBusy||(course.lessons||[]).some((l:any)=>l.module_id===m.id)} className="btn btn-sm btn-outline-danger" onClick={()=>void deleteModule(m.id)}>Delete</button></div></td></tr>)}</tbody></table></div>}
 </div></div></div>
 <div hidden={step!=="quizzes"}><p className="text-muted small">Select each module and save or publish its quiz before continuing.</p><ModuleQuizEditor courseId={id} modules={course.modules||[]}/></div>
 <div hidden={step!=="exam"}><ModuleQuizEditor courseId={id} modules={[]} finalExam/></div>
 <div hidden={step!=="materials"}><ModuleMaterials courseId={id} modules={course.modules||[]}/></div>
 <div hidden={step!=="lessons"}>
 <div className="card border-0 shadow-sm mb-4"><div className="card-body"><h5 className="fw-bold mb-3 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="live" size={17}/></span><span>Upload Lesson</span></h5><form ref={lessonFeedbackForm} onSubmit={upload}><div className="row g-3"><div className="col-md-6"><label htmlFor="upload-module" className="form-label">Module</label><select id="upload-module" className="form-select" value={lesson.module_id} onChange={e=>setLesson({...lesson,module_id:e.target.value,position:nextLessonPosition(course.lessons,e.target.value)})}><option value="">Unassigned</option>{(course.modules||[]).map((m:any)=><option key={m.id} value={m.id}>{m.title}</option>)}</select></div><div className="col-md-6"><label className="form-label">Lesson Title</label><input required className="form-control" value={lesson.title} onChange={e=>setLesson({...lesson,title:e.target.value})}/></div><div className="col-md-2"><label className="form-label">Position</label><input name="position" required min="1" type="number" className="form-control" value={lesson.position} onChange={e=>setLesson({...lesson,position:e.target.value})}/></div><div className="col-12"><VideoSourceInput key={lessonInputKey} id="lesson-video-source" file={lesson.video} url={lesson.videoUrl} required disabled={lessonBusy} onChange={(file,url)=>setLesson(old=>({...old,video:file,videoUrl:url}))}/></div><div className="col-12"><label className="form-label">Description</label><textarea className="form-control" value={lesson.description} onChange={e=>setLesson({...lesson,description:e.target.value})}/></div><div className="col-12 text-end"><button className="btn btn-success" disabled={lessonBusy}>{lessonBusy?"Uploading...":"Upload Lesson"}</button></div></div></form></div></div>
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
  {editingVideoId!==null && <form className="p-3 border-bottom" onSubmit={replaceLessonVideo}><h6>Replace video: {courseLessons.find(item=>item.id===editingVideoId)?.title}</h6><VideoSourceInput key={editingVideoId} id="replace-lesson-source" file={replacementFile} url={replacementUrl} required disabled={lessonBusy} onChange={(file,url)=>{setReplacementFile(file);setReplacementUrl(url);}}/><div className="d-flex gap-2 mt-2"><button type="submit" className="btn btn-primary" disabled={lessonBusy}>{lessonBusy?"Saving...":"Save Video"}</button><button type="button" className="btn btn-outline-secondary" disabled={lessonBusy} onClick={()=>setEditingVideoId(null)}>Cancel</button></div></form>}
  {!courseLessons.length?<div className="p-4 text-muted">No lessons uploaded yet.</div>:!visibleLessons.length?<div className="p-4 text-muted">No lessons in this module. <button type="button" className="btn btn-link btn-sm p-0" onClick={()=>setLessonModuleFilter("all")}>Show all lessons</button></div>:<div className="table-responsive">
   <table className="table align-middle mb-0 college-detail-table"><thead><tr><th scope="col">Position</th><th scope="col">Lesson</th><th scope="col">Module</th><th scope="col">Status</th></tr></thead>
    <tbody>{visibleLessons.map(l=><tr key={l.id}><td>{l.position}</td><td><div className="fw-semibold">{l.title}</div><small className="text-muted">{l.description||"-"}</small><div className="mt-1"><small className="text-muted">{l.video_provider==="youtube"?"YouTube":l.video_provider==="drive"?"Google Drive":l.video_source==="link"?"Video link":"Uploaded file"}</small> <button type="button" className="btn btn-sm btn-outline-primary" disabled={lessonBusy} onClick={()=>{setEditingVideoId(l.id);setReplacementFile(null);setReplacementUrl("");}}>Replace Video</button></div></td><td><select aria-label={`Module for ${l.title}`} className="form-select form-select-sm" disabled={moduleBusy} value={l.module_id??""} onChange={e=>void moveLesson(l.id,e.target.value)}><option value="">Unassigned</option>{courseModules.map(m=><option key={m.id} value={m.id}>{m.title}</option>)}</select></td><td><span className={`badge ${l.is_active?"bg-success":"bg-secondary"}`}>{l.is_active?"Active":"Inactive"}</span></td></tr>)}</tbody>
   </table>
  </div>}
 </div></div>
 {step==="review"&&<div className="card border-0 shadow-sm mb-4"><div className="card-body">
 <h5 className="college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="status" size={17}/></span><span>Review Course &amp; Activate</span></h5>
 <div className="course-review-grid"><div><small>Course</small><strong>{course.title}</strong></div><div><small>Modules</small><strong>{courseModules.length}</strong></div><div><small>Active video lessons</small><strong>{activeLessons.length}</strong></div><div><small>Access duration</small><strong>{course.access_duration_days} days</strong></div></div>
 {!ready&&!legacyReady&&!course.is_active&&<div className="alert alert-warning mt-3">Add at least one module and one active video lesson to each module before activating through setup.{modulesWithoutLessons.length>0&&<div>Missing lessons: {modulesWithoutLessons.map(m=>m.title).join(", ")}</div>}</div>}
 {legacyReady&&<p className="text-muted small mt-3">This course has unassigned active lessons. Existing courses can still be activated without modules; use the Modules and Video Lessons steps to organize them.</p>}
 <p className="text-muted small mt-3">Review and publish any required quizzes and final examination in their respective steps. Activation makes the course available under the existing purchase and access rules.</p>
 <div className="d-flex flex-wrap justify-content-end gap-2"><button type="button" className="btn btn-outline-secondary" onClick={()=>router.push("/college-admin/recorded-courses")}>Finish &amp; Return</button><button type="button" className={`btn ${course.is_active?"btn-outline-danger":"btn-success"}`} disabled={courseBusy||(!course.is_active&&!ready&&!legacyReady)} onClick={()=>void setActivation(!course.is_active)}>{courseBusy?"Saving...":course.is_active?"Deactivate Course":"Activate Course"}</button></div>
 </div></div>}
 <div className="course-setup-footer"><button type="button" className="btn btn-outline-secondary" disabled={busy||stepIndex===0} onClick={()=>navigateStep(setupSteps[stepIndex-1].id)}>← Previous</button><span>Step {stepIndex+1} of {setupSteps.length}</span>{step!=="review"?<button type="button" className="btn btn-primary" disabled={busy} onClick={nextStep}>Next: {setupSteps[stepIndex+1].label} →</button>:<button type="button" className="btn btn-outline-primary" onClick={()=>router.push("/college-admin/recorded-courses")}>Back to Courses</button>}</div>
 </div></div></main></div>
}