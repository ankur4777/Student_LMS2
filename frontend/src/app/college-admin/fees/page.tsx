"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";
import { formatUiLabel } from "@/utils/uiLabel";

import { formatAdminMoney as money, formatAdminDate as formatDate, formatAdminDateTime } from "@/utils/adminFormat";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import ManagementSummary from "@/components/college-admin/ManagementSummary";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";
import "../../teacher/dashboard/dashboard.css";
import "../detail-pages.css";
import "../manage-pages.css";

const API_BASE = getApiBaseUrl();

type FeeStatus = "pending" | "partially_paid" | "paid" | "overdue";
interface Admin { username?: string; name?: string; organization?: string; }
interface StudentFee {
  id:number; student:{id:number;student_profile_id:number;name:string;username:string;admission_number:string}; academic_session:{id:number;name:string};
  fee_structure:{id:number;name:string}; enrollment:null|{id:number;roll_number:string;class_room_id:number;section_id:number;class_room:string;section:string};
  payable_amount:string; paid_amount:string; outstanding_amount:string; due_date:string; status:FeeStatus;
}
function savedAdmin():Admin { if(typeof window==="undefined") return {}; try{return JSON.parse(localStorage.getItem("college_admin_user")||"{}")}catch{return {}} }


const badge=(s:FeeStatus)=>s==="paid"?"bg-success":s==="overdue"?"bg-danger":s==="partially_paid"?"bg-info text-dark":"bg-warning text-dark";

export default function FeesPage(){
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
 const router=useRouter(); const [admin]=useState<Admin>(savedAdmin); const [fees,setFees]=useState<StudentFee[]>([]);
 const [loading,setLoading]=useState(true); const [error,setError]=useState(""); const [search,setSearch]=useState(""); const [status,setStatus]=useState("");
 const [proofs,setProofs]=useState<any[]>([]); const [reviewing,setReviewing]=useState<number|null>(null);
 const [proofError,setProofError]=useState(""); const [proofLoading,setProofLoading]=useState(true);
 const [previewing,setPreviewing]=useState<number|null>(null);
 const [preview,setPreview]=useState<{url:string;mime:string;id:number}|null>(null);
 useEffect(()=>()=>{if(preview) URL.revokeObjectURL(preview.url)},[preview]);
 const clear=useCallback(()=>{["college_admin_access_token","college_admin_refresh_token","college_admin_user"].forEach(k=>localStorage.removeItem(k));},[]);
 const load=useCallback(async()=>{const token=localStorage.getItem("college_admin_access_token"); if(!token){router.replace("/college-admin/login");return}
  setLoading(true);setError("");try{const r=await feedbackFetch(`${API_BASE}/api/fees/college-admin/student-fees/`,{headers:{Authorization:`Bearer ${token}`}}, feedbackScopeRef.current);
  if(r.status===401){clear();router.replace("/college-admin/login");return} const j=await r.json(); if(!r.ok) throw new Error(j.detail||"Unable to load fees."); setFees(j.student_fees||[])}
  catch(e){setError(e instanceof Error?e.message:"Unable to load fees.")}finally{setLoading(false)}},[clear,router]);
 const loadProofs=useCallback(async()=>{const token=localStorage.getItem("college_admin_access_token");if(!token)return;setProofLoading(true);setProofError("");try{const r=await feedbackFetch(`${API_BASE}/api/fees/college-admin/payment-proofs/?status=pending`,{headers:{Authorization:`Bearer ${token}`}}, feedbackScopeRef.current);if(r.status===401){clear();router.replace("/college-admin/login");return}const j=await r.json();if(!r.ok)throw new Error(j.detail||"Unable to load payment proofs.");setProofs(j.payment_proofs||[])}catch(e){setProofs([]);setProofError(e instanceof Error?e.message:"Unable to load payment proofs.")}finally{setProofLoading(false)}},[clear,router]);
 const openProof=async(id:number)=>{const token=localStorage.getItem("college_admin_access_token");if(!token){router.replace("/college-admin/login");return}setPreviewing(id);setPreview(null);setProofError("");try{const r=await feedbackFetch(`${API_BASE}/api/fees/college-admin/payment-proofs/${id}/preview/`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store"}, feedbackScopeRef.current);if(r.status===401){clear();router.replace("/college-admin/login");return}if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.detail||"Unable to open payment proof.")}const mime=(r.headers.get("content-type")||"").split(";")[0];if(!["application/pdf","image/png","image/jpeg","image/webp"].includes(mime))throw new Error("Unsupported payment proof format.");const blob=await r.blob();setPreview({url:URL.createObjectURL(blob),mime,id})}catch(e){setProofError(e instanceof Error?e.message:"Unable to open payment proof.")}finally{setPreviewing(null)}};
 useEffect(()=>{void load();void loadProofs()},[load,loadProofs]);
 const reviewProof=async(id:number,action:"approve"|"reject")=>{const token=localStorage.getItem("college_admin_access_token");if(!token)return;setReviewing(id);setError("");try{const r=await feedbackFetch(`${API_BASE}/api/fees/college-admin/payment-proofs/${id}/review/`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({action})}, feedbackScopeRef.current);const j=await r.json();if(!r.ok)throw new Error(j.detail||"Unable to review payment proof.");setPreview(null);await Promise.all([load(),loadProofs()])}catch(e){setError(e instanceof Error?e.message:"Unable to review payment proof.")}finally{setReviewing(null)}};

 const visible=useMemo(()=>fees.filter(f=>{const q=search.trim().toLowerCase(); const hit=!q||f.student.name.toLowerCase().includes(q)||f.student.admission_number?.toLowerCase().includes(q)||f.enrollment?.roll_number?.toLowerCase().includes(q); return hit&&(!status||f.status===status)}),[fees,search,status]);
 const totals=useMemo(()=>fees.reduce((a,f)=>{a.payable+=Number(f.payable_amount);a.paid+=Number(f.paid_amount);a.pending+=Number(f.outstanding_amount);if(f.status==="overdue")a.overdue+=Number(f.outstanding_amount);return a},{payable:0,paid:0,pending:0,overdue:0}),[fees]);
 return <div ref={feedbackScopeRef} className="teacher-dashboard college-detail-redesign college-manage-redesign manage-fees"><CollegeAdminSidebar/><main className="teacher-dashboard-main"><CollegeAdminTopbar name={admin.name||admin.username||"College Admin"} organization={admin.organization||""}/>
 <div className="teacher-dashboard-content"><div className="container-fluid">
  <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap mb-4"><div><h2 className="fw-bold mb-1">Fees Management</h2><p className="text-muted mb-0">Track assigned fees, collections and outstanding balances.</p></div>
   <div className="d-flex gap-2 flex-wrap"><Link href="/college-admin/fees/structures" className="btn btn-outline-primary">Fee Structures</Link><Link href="/college-admin/fees/assign" className="btn btn-primary">Assign Fee</Link></div></div>
  {error&&<div className="alert alert-danger">{error}</div>}
  {proofError&&<div className="alert alert-danger" role="alert">{proofError} <button type="button" className="btn btn-sm btn-outline-danger ms-2" onClick={()=>void loadProofs()}>Retry</button></div>}
  {preview&&<section className="card border-0 shadow-sm mb-4" aria-label="Payment proof preview"><div className="card-body"><div className="d-flex justify-content-between align-items-center gap-2 flex-wrap mb-3"><h5 className="mb-0 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="fees" size={17}/></span><span>Payment Proof Preview</span></h5><div className="d-flex gap-2"><a className="btn btn-outline-primary btn-sm" href={preview.url} target="_blank" rel="noopener noreferrer">Open Full Size</a><button type="button" className="btn btn-outline-secondary btn-sm" onClick={()=>setPreview(null)}>Close Preview</button></div></div>{preview.mime==="application/pdf"?<iframe title="Payment proof PDF" src={preview.url} sandbox="" style={{width:"100%",height:480,border:0}}/>:<img src={preview.url} alt="Submitted payment proof" className="img-fluid d-block mx-auto" style={{maxHeight:480,objectFit:"contain"}}/>}</div></section>}
  {proofLoading&&<p className="text-muted" role="status">Loading payment proofs...</p>}
  {proofs.length>0&&<div className="card border-0 shadow-sm mb-4"><div className="card-body">
   <div className="d-flex justify-content-between align-items-center mb-3"><div><h5 className="fw-bold mb-1 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="fees" size={17}/></span><span>Payment Proofs Awaiting Verification</span></h5><p className="text-muted mb-0">Review student payment proof before marking the fee as paid.</p></div><span className="badge bg-warning text-dark">{proofs.length} Pending</span></div>
   <div className="table-responsive"><table className="table align-middle mb-0 college-detail-table"><thead><tr><th scope="col">Student</th><th scope="col">Amount</th><th scope="col">Submitted</th><th scope="col">Proof</th><th scope="col">Actions</th></tr></thead><tbody>
    {proofs.map((p:any)=><tr key={p.id}><td>{p.student?.user_id?<Link className="lms-entity-link" href={`/college-admin/students/${p.student.user_id}`}>{p.student?.name||"-"}</Link>:(p.student?.name||"-")}</td><td>{money(p.amount)}</td><td>{p.created_at?formatAdminDateTime(p.created_at):"-"}</td><td>{p.proof_document?<button type="button" className="btn btn-outline-secondary btn-sm" disabled={previewing!==null} onClick={()=>void openProof(p.id)}>{previewing===p.id?"Loading...":"View Proof"}</button>:"-"}</td><td><div className="d-flex gap-2"><button className="btn btn-success btn-sm" disabled={reviewing===p.id} onClick={()=>void reviewProof(p.id,"approve")}>Approve</button><button className="btn btn-outline-danger btn-sm" disabled={reviewing===p.id} onClick={()=>void reviewProof(p.id,"reject")}>Reject</button></div></td></tr>)}
   </tbody></table></div>
  </div></div>}
  <ManagementSummary items={[{label:"Total Payable",value:money(totals.payable),icon:"fees",tone:"blue"},{label:"Total Collected",value:money(totals.paid),icon:"status",tone:"green"},{label:"Total Pending",value:money(totals.pending),icon:"pending",tone:totals.pending>0?"amber":"slate"},{label:"Overdue Amount",value:money(totals.overdue),icon:"calendar",tone:totals.overdue>0?"red":"slate"}]}/>
  <div className="card border-0 shadow-sm mb-4 management-filter-card"><div className="card-body"><h5 className="college-detail-heading fw-bold mb-3"><span className="college-detail-heading-icon"><AdminIcon name="search" size={17}/></span><span>Fee Filters</span></h5><div className="fee-filter-grid"><div><label className="form-label" htmlFor="fee-student-search">Search Student</label><div className="fee-search-field"><AdminIcon name="search" size={16}/><input id="fee-student-search" type="search" aria-label="Search student fees" className="form-control" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search student, admission or roll number"/></div></div><div><label className="form-label" htmlFor="fee-status-filter">Status</label><select id="fee-status-filter" aria-label="Fee status" className="form-select" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All Status</option><option value="pending">Pending</option><option value="partially_paid">Partially Paid</option><option value="paid">Paid</option><option value="overdue">Overdue</option></select></div><div className="fee-filter-clear"><button type="button" className="btn btn-outline-secondary w-100" disabled={!search&&!status} onClick={()=>{setSearch("");setStatus("")}}>Clear Filters</button></div></div></div></div>
  {loading?<div className="card border-0 shadow-sm"><div className="card-body py-5 text-center text-muted">Loading fees...</div></div>:visible.length===0?<div className="card border-0 shadow-sm"><div className="card-body py-5 text-center"><h5 className="fw-bold">{fees.length?"No Matching Fees":"No Student Fees"}</h5><p className="text-muted mb-3">{fees.length?"Try a different search or clear the filters.":"Assigned student fees will appear here."}</p>{fees.length?<button className="btn btn-outline-primary" onClick={()=>{setSearch("");setStatus("")}}>Clear Filters</button>:<Link href="/college-admin/fees/assign" className="btn btn-primary">Assign First Fee</Link>}</div></div>:
  <div className="card border-0 shadow-sm"><div className="table-responsive"><table className="table align-middle mb-0 college-detail-table"><thead><tr><th scope="col">Student</th><th scope="col">Class / Section</th><th scope="col">Session</th><th scope="col">Fee Structure</th><th scope="col">Payable</th><th scope="col">Paid</th><th scope="col">Pending</th><th scope="col">Due Date</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead><tbody>{visible.map(f=><tr key={f.id}><td><div className="fw-semibold"><Link className="lms-entity-link" href={`/college-admin/students/${f.student.id}`}>{f.student.name}</Link></div><small className="text-muted">{f.enrollment?.roll_number?<Link className="lms-entity-link lms-entity-link-muted" href={`/college-admin/enrollments/${f.enrollment.id}/edit`}>{f.enrollment.roll_number}</Link>:(f.student.admission_number||"-")}</small></td><td>{f.enrollment?<><Link className="lms-entity-link" href={`/college-admin/classes/${f.enrollment.class_room_id}/edit`}>{f.enrollment.class_room}</Link>{" / "}<Link className="lms-entity-link lms-entity-link-muted" href={`/college-admin/classes/${f.enrollment.class_room_id}/edit`}>{f.enrollment.section}</Link></>:"-"}</td><td><Link className="lms-entity-link" href={`/college-admin/academic-sessions/${f.academic_session.id}/edit`}>{f.academic_session.name}</Link></td><td><Link className="lms-entity-link" href={`/college-admin/fees/structures/${f.fee_structure.id}/edit`}>{f.fee_structure.name}</Link></td><td>{money(f.payable_amount)}</td><td>{money(f.paid_amount)}</td><td>{money(f.outstanding_amount)}</td><td>{formatDate(f.due_date)}</td><td><span className={`badge ${badge(f.status)}`}>{formatUiLabel(f.status)}</span></td><td><Link className="btn btn-outline-primary btn-sm" href={`/college-admin/fees/student-fees/${f.id}`}>View</Link></td></tr>)}</tbody></table></div></div>}
 </div></div></main></div>
}