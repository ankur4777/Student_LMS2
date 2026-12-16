"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;
type Material = {id: number; title: string; description: string; original_filename: string; size_bytes: number; is_published: boolean};
type Module = {id: number; title: string; position: number};
type Form = {id: number; title: string; description: string; is_published: boolean};
const emptyForm = (): Form => ({id:0,title:"",description:"",is_published:false});

function message(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(message).filter(Boolean).join("; ");
  if (value && typeof value === "object") return Object.entries(value).map(([k,v]) => k + ": " + message(v)).join("; ");
  return "";
}

export default function ModuleMaterials({courseId, modules, studentModuleId}: {
  courseId: string; modules?: Module[]; studentModuleId?: number;
}) {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const admin = studentModuleId === undefined;
  const router = useRouter();
  const [selected, setSelected] = useState("");
  const moduleId = admin ? selected : String(studentModuleId);
  const validModule = !admin || Boolean(modules?.some(m => String(m.id) === moduleId));
  const [items, setItems] = useState<Material[]>([]);
  const [form, setForm] = useState<Form>(emptyForm);
  const [file, setFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [preview, setPreview] = useState<{url:string; title:string} | null>(null);
  const base = `${API_BASE}/api/recorded-courses/${admin ? "college-admin/courses" : "student/my-courses"}/${courseId}/modules/${moduleId}/materials/`;

  const request = useCallback(async (path="", init:RequestInit={}) => {
    const role = admin ? "college_admin" : "student";
    const token = localStorage.getItem(role + "_access_token");
    if (!token) {router.replace(admin ? "/college-admin/login" : "/student/login"); throw new Error("Session expired.");}
    const res = await feedbackFetch(base + path, {...init, headers:{Authorization:`Bearer ${token}`},cache:"no-store"}, feedbackFormRef.current);
    if (res.status === 401) router.replace(admin ? "/college-admin/login" : "/student/login");
    if (!res.ok) throw new Error(message(await res.json().catch(() => ({}))) || "Unable to access study materials.");
    return res;
  }, [admin, base, router]);

  useEffect(() => {
    setItems([]);setForm(emptyForm());setFile(null);setError("");setSuccess("");setPreview(null);
    if (fileInput.current) fileInput.current.value="";
    if (!moduleId || !validModule) {setLoading(false);return;}
    const controller = new AbortController();
    setLoading(true);
    request("",{signal:controller.signal}).then(res=>res.json()).then(data=>{
      if (!controller.signal.aborted) setItems(data.materials || []);
    }).catch(err=>{if (!controller.signal.aborted) setError(err.message);})
      .finally(()=>{if (!controller.signal.aborted) setLoading(false);});
    return ()=>controller.abort();
  }, [moduleId, validModule, request]);

  useEffect(() => () => {if (preview) URL.revokeObjectURL(preview.url);}, [preview]);

  function reset() {setForm(emptyForm());setFile(null);if(fileInput.current)fileInput.current.value="";}
  async function save(e:FormEvent) {
    e.preventDefault();if(!validModule || busy)return;
    if (!form.id && !file) {setError("Select a document.");return;}
    if (file && file.size > 25*1024*1024) {setError("Maximum file size is 25 MB.");return;}
    setBusy(true);setError("");setSuccess("");
    try {
      const body=new FormData();
      body.append("title",form.title);body.append("description",form.description);body.append("is_published",String(form.is_published));
      if(file)body.append("file",file);
      const res=await request(form.id ? form.id+"/" : "",{method:form.id?"PATCH":"POST",body});
      const {material}=await res.json();
      setItems(old=>form.id?old.map(item=>item.id===material.id?material:item):[...old,material]);
      reset();setSuccess("Study material saved.");
    } catch(err){setError(err instanceof Error?err.message:"Unable to save material.");}
    finally{setBusy(false);}
  }
  async function remove(item:Material){
    if(!window.confirm("Delete "+item.title+"?"))return;
    setBusy(true);setError("");setSuccess("");
    try{await request(item.id+"/",{method:"DELETE"});setItems(old=>old.filter(m=>m.id!==item.id));if(form.id===item.id)reset();setSuccess("Material deleted.");}
    catch(err){setError(err instanceof Error?err.message:"Unable to delete material.");}finally{setBusy(false);}
  }
  async function download(item:Material, view=false){
    setBusy(true);setError("");
    try{
      const res=await request(item.id+"/");const blob=await res.blob();
      const url=URL.createObjectURL(blob);
      if(view){setPreview({url,title:item.title});}
      else{const link=document.createElement("a");link.href=url;link.download=item.original_filename;document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
    }catch(err){setError(err instanceof Error?err.message:"Unable to download material.");}finally{setBusy(false);}
  }

  return <section className={"card border-0 shadow-sm mb-4 mt-3"+(admin?"":" slr-materials")}><div className="card-body">
    {admin?<h5 className="fw-bold">Study Materials</h5>:<div className="slr-resource-heading"><span className="slr-icon slr-blue"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 2h8l4 4v16H6zM14 2v5h5M9 12h6M9 16h6"/></svg></span><div><h5 className="fw-bold">Study Materials</h5><small>Resources for this module</small></div><span className="slr-module-state slr-blue">{loading?"—":items.length} files</span></div>}
    {admin && <><label htmlFor="materials-module" className="form-label">Select Module</label><select id="materials-module" className="form-select mb-3" disabled={busy} value={selected} onChange={e=>setSelected(e.target.value)}>
      <option value="">Choose Module</option>{modules?.map(m=><option key={m.id} value={m.id}>Module {m.position}: {m.title}</option>)}
    </select></>}
    {error && <div role="alert" className="alert alert-danger">{error}</div>}
    {success && <div role="status" className="alert alert-success">{success}</div>}
    {moduleId && validModule && <>
      {admin && <form ref={feedbackFormRef} onSubmit={save} className="row g-3 mb-4">
        <div className="col-md-6"><label htmlFor="material-title" className="form-label">Title</label><input id="material-title" required maxLength={180} className="form-control" disabled={busy} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></div>
        <div className="col-md-6"><label htmlFor="material-file" className="form-label">{form.id?"Replace File (Optional)":"Document"}</label><input ref={fileInput} id="material-file" type="file" accept=".pdf,.docx,.pptx" required={!form.id} className="form-control" disabled={busy} onChange={e=>setFile(e.target.files?.[0]||null)}/><small className="text-muted">PDF, DOCX, PPTX · max 25 MB</small></div>
        <div className="col-12"><label htmlFor="material-description" className="form-label">Description</label><textarea id="material-description" className="form-control" disabled={busy} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></div>
        <div className="col-12"><div className="form-check"><input id="material-published" type="checkbox" className="form-check-input" checked={form.is_published} disabled={busy} onChange={e=>setForm({...form,is_published:e.target.checked})}/><label htmlFor="material-published" className="form-check-label">Publish for Students</label></div></div>
        <div className="col-12 d-flex gap-2 justify-content-end">{form.id!==0&&<button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={reset}>Cancel</button>}<button className="btn btn-primary" disabled={busy||loading}>{busy?"Saving...":form.id?"Save Changes":"Upload Material"}</button></div>
      </form>}
      {loading ? <p className="text-muted">Loading study materials...</p> : items.length===0 ? <p className={"text-muted mb-0"+(admin?"":" slr-assessment-note")}>No study materials available.</p> : items.map(item=><div key={item.id} className="border rounded p-3 mb-2">
        <div className="fw-semibold text-break">{item.title} {admin&&<span className={`badge ${item.is_published?"bg-success":"bg-secondary"}`}>{item.is_published?"Published":"Draft"}</span>}</div>
        {item.description&&<div className="small text-break">{item.description}</div>}
        <div className="text-muted small text-break mb-2">{item.original_filename} · {(item.size_bytes/1024/1024).toFixed(2)} MB</div>
        <div className="d-flex flex-wrap gap-2">
          {item.original_filename.toLowerCase().endsWith(".pdf")&&<button type="button" className="btn btn-sm btn-outline-primary" disabled={busy} onClick={()=>void download(item,true)}>View PDF</button>}
          <button type="button" className="btn btn-sm btn-outline-primary" disabled={busy} onClick={()=>void download(item)}>Download</button>
          {admin&&<><button type="button" className="btn btn-sm btn-outline-secondary" disabled={busy} onClick={()=>{reset();setForm({id:item.id,title:item.title,description:item.description,is_published:item.is_published});}}>Edit</button><button type="button" className="btn btn-sm btn-outline-danger" disabled={busy} onClick={()=>void remove(item)}>Delete</button></>}
        </div>
      </div>)}
      {preview&&<div className="border rounded p-2 mt-3"><div className="d-flex justify-content-between align-items-center mb-2"><strong>{preview.title}</strong><button type="button" className="btn btn-sm btn-outline-secondary" onClick={()=>setPreview(null)}>Close Preview</button></div><iframe title={preview.title} src={preview.url} sandbox="" style={{width:"100%",height:480,border:0}}/><small className="text-muted">If your browser blocks PDF previews, use Download.</small></div>}
    </>}
  </div></section>;
}
