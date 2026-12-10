"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AdminIcon from "@/components/college-admin/AdminIcon";
import { AccountSection, AccountField } from "@/components/college-admin/AccountCreateFields";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";
const API_BASE = getApiBaseUrl();
interface Session{id:number;name:string;is_active:boolean} interface ClassRoom{id:number;name:string;academic_session_id:number}
interface Component{id?:number;name:string;amount:string;description:string}
interface Structure{id:number;name:string;description:string;total_amount:string;due_date:string|null;is_active:boolean;academic_session:{id:number};class_room:{id:number};components:Component[]}
export default function FeeStructureForm({structureId}:{structureId?:string}){
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
 const router=useRouter(),[sessions,setSessions]=useState<Session[]>([]),[classes,setClasses]=useState<ClassRoom[]>([]),[name,setName]=useState(""),[description,setDescription]=useState(""),[sessionId,setSessionId]=useState(""),[classId,setClassId]=useState(""),[dueDate,setDueDate]=useState(""),[active,setActive]=useState(true),[components,setComponents]=useState<Component[]>([{name:"",amount:"",description:""}]),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState("");
 const token=useCallback(()=>{const t=localStorage.getItem("college_admin_access_token");if(!t)router.replace("/college-admin/login");return t},[router]);
 useEffect(()=>{let mounted=true;(async()=>{const t=token();if(!t)return;try{const setup=await feedbackFetch(`${API_BASE}/api/fees/college-admin/setup/`,{headers:{Authorization:`Bearer ${t}`}}, feedbackFormRef.current);const sj=await setup.json();if(!setup.ok)throw new Error(sj.detail||"Unable to load fee setup.");if(mounted){setSessions(sj.academic_sessions||[]);setClasses(sj.classes||[])}
 if(structureId){const r=await feedbackFetch(`${API_BASE}/api/fees/college-admin/structures/${structureId}/`,{headers:{Authorization:`Bearer ${t}`}}, feedbackFormRef.current);const j=await r.json();if(!r.ok)throw new Error(j.detail||"Unable to load fee structure.");const x=j.structure as Structure;if(mounted){setName(x.name);setDescription(x.description||"");setSessionId(String(x.academic_session.id));setClassId(String(x.class_room.id));setDueDate(x.due_date||"");setActive(x.is_active);setComponents(x.components.map(c=>({name:c.name,amount:String(c.amount),description:c.description||""})))}}}catch(e){if(mounted)setError(e instanceof Error?e.message:"Unable to load form.")}finally{if(mounted)setLoading(false)}})();return()=>{mounted=false}},[structureId,token]);
 const available=useMemo(()=>classes.filter(c=>!sessionId||String(c.academic_session_id)===sessionId),[classes,sessionId]);
 const total=useMemo(()=>components.reduce((s,c)=>s+(Number(c.amount)||0),0),[components]);
 const change=(i:number,key:keyof Component,value:string)=>setComponents(v=>v.map((c,n)=>n===i?{...c,[key]:value}:c));
 const submit=async(e:FormEvent)=>{e.preventDefault();const t=token();if(!t)return;setSaving(true);setError("");try{const url=structureId?`${API_BASE}/api/fees/college-admin/structures/${structureId}/`:`${API_BASE}/api/fees/college-admin/structures/`;const r=await feedbackFetch(url,{method:structureId?"PATCH":"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${t}`},body:JSON.stringify({name,description,academic_session_id:Number(sessionId),class_room_id:Number(classId),total_amount:total.toFixed(2),due_date:dueDate||null,is_active:active,components:components.map(c=>({...c,amount:Number(c.amount||0).toFixed(2)}))})}, feedbackFormRef.current);const j=await r.json();if(!r.ok){const msg=j.detail||j.components||j.total_amount||"Unable to save fee structure.";throw new Error(Array.isArray(msg)?msg.join(", "):String(msg))}router.replace("/college-admin/fees/structures")}catch(e){setError(e instanceof Error?e.message:"Unable to save fee structure.")}finally{setSaving(false)}};
 if(loading)return <div className="card border-0 shadow-sm"><div className="card-body py-5 text-center text-muted">Loading fee structure...</div></div>;
 return <>{error&&<div className="alert alert-danger" role="alert">{error}</div>}
 <form ref={feedbackFormRef} onSubmit={submit} className="student-create-main college-fee-form">
  <AccountSection title="Fee Structure Information" description="Choose the academic session, class and payment deadline." icon="fees">
   <div className="college-create-full"><AccountField id="fee-name" label="Structure Name" required><input id="fee-name" name="name" value={name} onChange={e=>setName(e.target.value)} required placeholder="e.g. Digital Marketing 2026-27 Fee"/></AccountField></div>
   <AccountField id="fee-academic_session_id" label="Academic Session" required><select className="form-select" id="fee-academic_session_id" name="academic_session_id" value={sessionId} onChange={e=>{setSessionId(e.target.value);setClassId("")}} required><option value="">Select Session</option>{sessions.map(x=><option key={x.id} value={x.id}>{x.name}{x.is_active?" (Active)":""}</option>)}</select></AccountField>
   <AccountField id="fee-class_room_id" label="Class" required><select className="form-select" id="fee-class_room_id" name="class_room_id" value={classId} onChange={e=>setClassId(e.target.value)} required><option value="">Select Class</option>{available.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></AccountField>
   <AccountField id="fee-description" label="Description"><input id="fee-description" name="description" placeholder="Optional description" value={description} onChange={e=>setDescription(e.target.value)}/></AccountField>
   <AccountField id="fee-due_date" label="Due Date"><input id="fee-due_date" name="due_date" type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)}/></AccountField>
  </AccountSection>
  <AccountSection title="Fee Components" description="Add individual charges. The total updates automatically." icon="documents">
    <div className="college-create-full college-fee-components">
      <div className="college-fee-component-toolbar"><span>{components.length} {components.length===1?"component":"components"}</span><button type="button" className="student-form-cancel" onClick={()=>setComponents(v=>[...v,{name:"",amount:"",description:""}])}><AdminIcon name="add" size={16}/> Add Component</button></div>
      {components.map((c,i)=><div className="college-fee-component" key={i}>
        <AccountField id={`fee-component-name-${i}`} label="Component Name" required><input id={`fee-component-name-${i}`} placeholder="e.g. Tuition fee" value={c.name} onChange={e=>change(i,"name",e.target.value)} required/></AccountField>
        <AccountField id={`fee-component-amount-${i}`} label="Amount (₹)" required><input id={`fee-component-amount-${i}`} type="number" min="0" step="0.01" placeholder="0.00" value={c.amount} onChange={e=>change(i,"amount",e.target.value)} required/></AccountField>
        <AccountField id={`fee-component-description-${i}`} label="Description"><input id={`fee-component-description-${i}`} placeholder="Optional" value={c.description} onChange={e=>change(i,"description",e.target.value)}/></AccountField>
        <button type="button" aria-label={`Remove fee component ${i+1}`} className="btn btn-outline-danger college-fee-remove" disabled={components.length===1} onClick={()=>setComponents(v=>v.filter((_,n)=>n!==i))}>×</button>
      </div>)}
      <div className="college-fee-total" aria-live="polite"><span>Total Fee</span><strong>₹{total.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2})}</strong></div>
    </div>
    <div className="college-create-full"><label className="college-fee-active" htmlFor="fee-active"><span><strong>Active Fee Structure</strong><small>Set the activation status of this fee structure.</small></span><input name="is_active" id="fee-active" className="college-fee-switch" type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/></label></div>
  </AccountSection>
  <div className="student-form-card student-account-create-footer"><div className="student-form-actions"><button type="button" className="student-form-cancel" onClick={()=>router.push("/college-admin/fees/structures")}>Cancel</button><button type="submit" className="student-form-submit" disabled={saving}>{saving?"Saving...":structureId?"Save Changes":"Create Fee Structure"}</button></div></div>
 </form></>
}