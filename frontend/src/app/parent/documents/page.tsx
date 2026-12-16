"use client";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ParentSidebar from "@/components/parent/ParentSidebar";
import ParentTopbar from "@/components/parent/ParentTopbar";
import ParentIcon from "@/components/parent/ParentIcon";
import ParentFeatureRestricted, {isParentClassFeatureRestricted} from "@/components/parent/ParentFeatureRestricted";
import PortalEmptyActions, {PortalEmptyIcon} from "@/components/portal/PortalEmptyActions";
import {RecordHeading, RecordPicker, RecordStudent} from "@/components/parent/ParentRecordUI";
import {formatAdminName, formatAdminDateTime} from "@/utils/adminFormat";
import {parentChildRecordHref,resolveParentChildSelection} from "@/utils/parentChildSelection";
import "../../student/dashboard/dashboard.css";
import "../parent-records-refresh.css";
import "../../student/documents/documents-refresh.css";
import "./documents-refresh.css";

const API_BASE=process.env.NEXT_PUBLIC_API_BASE_URL;
const DOCUMENT_TYPES=[
 ["all","All"],["notes","Notes"],["syllabus","Syllabus"],["timetable","Timetable"],
 ["study_material","Study Material"],["worksheet","Worksheet"],["notice","Notice"],["other","Other"]
] as const;
type ParentUser={username?:string;name?:string;organization?:string};
type Child={student_profile_id:number;name:string;classroom_name:string;section_name:string;roll_number:string};
type DocumentItem={id:number;title:string;description:string;document_type:string;created_at:string;subject_name:string;teacher_name:string;classroom_name:string;section_name:string;filename:string};
function formatType(value:string){return DOCUMENT_TYPES.find(item=>item[0]===value)?.[1]||value.replaceAll("_"," ").replace(/\b\w/g,c=>c.toUpperCase())}
function fileInfo(filename:string){
 const ext=filename?.includes(".")?filename.split(".").pop()?.toLowerCase()||"":"";
 const tone=ext==="pdf"?"red":["doc","docx","odt","rtf"].includes(ext)?"blue":["xls","xlsx","csv","ods"].includes(ext)?"green":["ppt","pptx","odp"].includes(ext)?"amber":["jpg","jpeg","png","webp","gif","bmp"].includes(ext)?"purple":"slate";
 return {label:ext.slice(0,10).toUpperCase()||"File",tone};
}
function clearSession(){for(const key of ["parent_access_token","parent_refresh_token","parent_user"])localStorage.removeItem(key)}
export default function ParentDocumentsPage(){return <Suspense fallback={<div className="p-4" role="status">Loading documents...</div>}><ParentDocumentsRoute/></Suspense>}
function ParentDocumentsRoute(){
 const requested=useSearchParams().get("child");
 return <ParentDocumentsContent key={requested===null?"default":"child:"+requested} requested={requested}/>;
}
function ParentDocumentsContent({requested}:{requested:string|null}){
 const router=useRouter();
 const [parent,setParent]=useState<ParentUser>({});
 const [children,setChildren]=useState<Child[]>([]);
 const [selected,setSelected]=useState("");
 const [documents,setDocuments]=useState<DocumentItem[]>([]);
 const [loading,setLoading]=useState(true);
 const [refreshKey,setRefreshKey]=useState(0);
 const [error,setError]=useState("");
 const [downloadError,setDownloadError]=useState("");
 const [downloadingId,setDownloadingId]=useState<number|null>(null);
 const downloadRef=useRef<AbortController|null>(null);
 const [filter,setFilter]=useState("all");
 const [search,setSearch]=useState("");
 const [subject,setSubject]=useState("");
 const selectedChild=children.find(c=>String(c.student_profile_id)===selected);
 const restricted=isParentClassFeatureRestricted(error);
 const clearFilters=()=>{setFilter("all");setSearch("");setSubject("")};
 const counts=useMemo(()=>Object.fromEntries(DOCUMENT_TYPES.map(([type])=>[type,type==="all"?documents.length:documents.filter(doc=>doc.document_type===type).length])),[documents]);
 const subjects=useMemo(()=>Array.from(new Set(documents.map(doc=>doc.subject_name).filter(Boolean))).sort((a,b)=>a.localeCompare(b)),[documents]);
 const visible = useMemo(() => {
   const term = search.trim().toLowerCase();
   return documents.filter(doc => {
     const matchesType = filter === "all" || doc.document_type === filter;
     const matchesSubject = !subject || doc.subject_name === subject;
     const searchableFields = [
       doc.title, doc.description, doc.filename, doc.subject_name,
       doc.teacher_name, doc.classroom_name, doc.section_name,
       formatType(doc.document_type),
     ];
     const matchesSearch = !term || searchableFields.some(value =>
       String(value ?? "").toLowerCase().includes(term)
     );
     return matchesType && matchesSubject && matchesSearch;
   });
 }, [documents, filter, subject, search]);
 useEffect(()=>{
   try{setParent(JSON.parse(localStorage.getItem("parent_user")||"{}"))}catch{/* ignore invalid storage */}
   const token=localStorage.getItem("parent_access_token");
   if(!token){router.replace("/parent/login");return}
   const controller=new AbortController();const signal=controller.signal;
   async function fetchJson(url:string){
     const response=await fetch(url,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal});
     if(signal.aborted)throw new Error("Cancelled");
     if(response.status===401){clearSession();router.replace("/parent/login");throw new Error("Please sign in again.")}
     const data=await response.json().catch(()=>null);
     if(!response.ok)throw new Error(typeof data?.detail==="string"?data.detail:"Unable to load documents. Please try again.");
     if(!data)throw new Error("Invalid response from server.");
     return data;
   }
   async function load(){
     setLoading(true);setError("");setDocuments([]);setDownloadError("");
     try{
       const result=await fetchJson(API_BASE+"/api/accounts/parent/children/");
       if(signal.aborted)return;
       const list:Child[]=Array.isArray(result.children)?result.children:[];
       setChildren(list);
       // Keep the existing first-child default on the sidebar, but honor explicit linked-child links.
       const id=resolveParentChildSelection(list,requested===null?(list.length?String(list[0].student_profile_id):null):requested);
       setSelected(id);
       if(!id)return;
       const data=await fetchJson(API_BASE+"/api/documents/parent/student/"+encodeURIComponent(id)+"/");
       if(!signal.aborted)setDocuments(Array.isArray(data.documents)?data.documents:[]);
     }catch(err){if(!signal.aborted)setError(err instanceof Error?err.message:"Unable to load documents.")}
     finally{if(!signal.aborted)setLoading(false)}
   }
   void load();return()=>controller.abort();
 },[router,requested,refreshKey]);
 useEffect(()=>()=>{downloadRef.current?.abort()},[]);
 async function downloadDocument(doc:DocumentItem){
   if(downloadRef.current||!selectedChild||loading||error)return;
   const token=localStorage.getItem("parent_access_token");
   if(!token){router.replace("/parent/login");return}
   const controller=new AbortController();downloadRef.current=controller;
   setDownloadingId(doc.id);setDownloadError("");
   try{
     const response=await fetch(API_BASE+"/api/documents/parent/student/"+encodeURIComponent(selected)+"/"+doc.id+"/download/",{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:controller.signal});
     if(controller.signal.aborted)return;
     if(response.status===401){clearSession();router.replace("/parent/login");return}
     if(!response.ok){const data=await response.json().catch(()=>null);throw new Error(typeof data?.detail==="string"?data.detail:"Unable to download document. It may no longer be available.")}
     const blob=await response.blob();if(controller.signal.aborted)return;
     const url=URL.createObjectURL(blob);
     const anchor=window.document.createElement("a");anchor.href=url;anchor.download=doc.filename||doc.title||"document";
     window.document.body.appendChild(anchor);
     try{anchor.click()}finally{anchor.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000)}
   }catch(err){if(!controller.signal.aborted)setDownloadError(err instanceof Error?err.message:"Unable to download document.")}
   finally{if(downloadRef.current===controller)downloadRef.current=null;if(!controller.signal.aborted)setDownloadingId(null)}
 }
 const summaryItems=[{key:"all",label:"Total Documents",tone:"blue",icon:"documents"},{key:"notes",label:"Notes",tone:"green",icon:"assignments"},{key:"study_material",label:"Study Materials",tone:"purple",icon:"courses"},{key:"worksheet",label:"Worksheets",tone:"amber",icon:"documents"}] as const;
 return <div className="student-dashboard"><ParentSidebar/><main className="student-dashboard-main"><ParentTopbar name={formatAdminName(parent.name)||parent.username||"Parent"} organization={parent.organization||""}/><div className="student-dashboard-content"><div className="container-fluid pr-refresh pr-documents">
 <RecordHeading title="Documents" description="Find published class notes, worksheets and study materials for your linked child."/>
 <RecordPicker list={children} value={selected} disabled={loading||downloadingId!==null} allowEmpty={false} onChange={id=>{if(id&&children.some(c=>String(c.student_profile_id)===id))router.replace(parentChildRecordHref("/parent/documents",id),{scroll:false})}}/>
 {selectedChild&&<RecordStudent student={selectedChild}/>}
 {restricted?<ParentFeatureRestricted featureName="Documents" childName={selectedChild?.name}/>:<>
 {error&&<div className="alert alert-danger sd-docs-error" role="alert"><span>{error}</span><button type="button" className="btn btn-outline-primary btn-sm" disabled={loading} onClick={()=>setRefreshKey(k=>k+1)}>Try Again</button></div>}
 {downloadError&&<div className="alert alert-danger" role="alert">{downloadError} <button type="button" className="btn btn-outline-secondary btn-sm" onClick={()=>setDownloadError("")}>Dismiss</button></div>}
 <div className="sd-docs">
 <div className="sd-docs-stats" aria-label="Document summary">{summaryItems.map(item=><button type="button" key={item.key} className={"sd-docs-stat "+(filter===item.key?"is-selected":"")} aria-pressed={filter===item.key} disabled={loading||!!error||!selected} onClick={()=>setFilter(item.key)}><span className={"sd-docs-icon sd-docs-"+item.tone}><ParentIcon name={item.icon} size={21}/></span><span><small>{item.label}</small><strong>{loading||error||!selected?"—":counts[item.key]||0}</strong></span></button>)}</div>
 <section className="sd-docs-panel pr-panel" aria-labelledby="parent-documents-heading">
 <div className="sd-docs-heading"><span className="sd-docs-icon sd-docs-red"><ParentIcon name="documents" size={22}/></span><div className="sd-docs-heading-copy"><div className="sd-docs-title"><h5 id="parent-documents-heading">Class Documents</h5>{!loading&&!error&&selected&&<span className="sd-docs-count">{documents.length} total</span>}</div><p>Browse published resources shared by your child&apos;s teachers.</p></div></div>
 <div className="sd-docs-controls"><div className="sd-docs-search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input className="form-control" type="search" aria-label="Search documents" placeholder="Search title, file or teacher..." value={search} onChange={e=>setSearch(e.target.value)} disabled={loading||!!error||!selected}/></div><select className="form-select" aria-label="Filter by subject" value={subject} onChange={e=>setSubject(e.target.value)} disabled={loading||!!error||!selected}><option value="">All Subjects</option>{subjects.map(v=><option key={v} value={v}>{v}</option>)}</select></div>
 <div className="sd-docs-filters" aria-label="Document categories">{DOCUMENT_TYPES.map(([value,label])=><button key={value} type="button" className={"sd-docs-filter "+(filter===value?"is-active":"")} aria-pressed={filter===value} disabled={loading||!!error||!selected} onClick={()=>setFilter(value)}>{label}<span>{loading||error||!selected?"—":counts[value]||0}</span></button>)}</div>
 {loading?<div className="sd-docs-empty" role="status">Loading documents...</div>:error?<div className="sd-docs-empty">Unable to load documents. Select a linked child or try again.</div>:!selected?<div className="sd-docs-empty"><PortalEmptyIcon/><strong>{children.length?"Select a child":"No linked children"}</strong><p>Published documents are available for linked students.</p><PortalEmptyActions links={[["My Children","/parent/children"]]}/></div>:!visible.length?<div className="sd-docs-empty"><PortalEmptyIcon/><strong>{documents.length?"No matching documents":"No documents yet"}</strong><p>{documents.length?"Try another search or filter.":"Published class documents will appear here."}</p>{search||subject||filter!=="all"?<button type="button" className="btn btn-outline-primary btn-sm" onClick={clearFilters}>Clear Filters</button>:<PortalEmptyActions links={[["My Children","/parent/children"],["Assignments",parentChildRecordHref("/parent/assignments",selected)]]}/>}</div>:<div className="sd-docs-list">
 <div className="sd-docs-grid sd-docs-table-head" aria-hidden="true"><span>Document / File</span><span>Subject / Class</span><span>Teacher</span><span>Uploaded</span><span>Action</span></div>
 {visible.map(doc=>{const file=fileInfo(doc.filename);return <article className="sd-docs-grid sd-docs-row" key={doc.id}><div className="sd-docs-name"><span className={"sd-docs-icon sd-docs-file-icon sd-docs-"+file.tone}><ParentIcon name="documents" size={19}/><span>{file.label}</span></span><div><h6>{doc.title}</h6><span className="sd-docs-type">{formatType(doc.document_type)}</span><small>{doc.filename||"—"}</small>{doc.description&&<p className="sd-docs-description">{doc.description}</p>}</div></div>
 <div><span className="sd-docs-mobile-label">Subject / Class</span><strong>{doc.subject_name||"—"}</strong><small>{[doc.classroom_name,doc.section_name?"Section "+doc.section_name:""].filter(Boolean).join(" · ")||"—"}</small></div>
 <div><span className="sd-docs-mobile-label">Teacher</span><strong>{formatAdminName(doc.teacher_name)||"—"}</strong></div><div><span className="sd-docs-mobile-label">Uploaded</span><strong>{formatAdminDateTime(doc.created_at)}</strong></div>
 <div className="sd-docs-action"><button type="button" className="btn btn-outline-primary btn-sm" disabled={downloadingId!==null} onClick={()=>void downloadDocument(doc)} aria-label={"Download "+doc.title}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3"/></svg>{downloadingId===doc.id?"Downloading...":"Download"}</button></div></article>})}</div>}
 {!loading&&!error&&selected&&<div className="sd-docs-footer" aria-live="polite">Showing {visible.length} of {documents.length} documents</div>}
 </section></div></>}
 </div></div></main></div>;
}
