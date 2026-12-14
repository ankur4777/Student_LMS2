"use client";

import { useMemo, useState } from "react";
import StudentIcon from "@/components/student/StudentIcon";
import { formatAdminDate, formatAdminDateTime, formatAdminTime } from "@/utils/adminFormat";
import { formatUiLabel } from "@/utils/uiLabel";
import type { LeaveRequestRecord } from "./LeaveQueue";

const FILTERS = [
  {key:"all", label:"Total Requests", tone:"blue"},
  {key:"pending", label:"Pending", tone:"amber"},
  {key:"approved", label:"Approved", tone:"green"},
  {key:"rejected", label:"Rejected", tone:"red"},
] as const;
type FilterKey = typeof FILTERS[number]["key"];
type Props = {
  items: LeaveRequestRecord[];
  counts: Record<FilterKey,number>;
  filter: string;
  setFilter: (value:string)=>void;
  loading: boolean;
  error: string;
  onRefresh: ()=>Promise<void>;
};

function StatusIcon({kind}:{kind:FilterKey}) {
  if(kind==="all") return <StudentIcon name="documents" size={21}/>;
  if(kind==="pending") return <StudentIcon name="clock" size={21}/>;
  return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/>{kind==="approved"?<path d="m8 12 3 3 5-6"/>:<path d="m9 9 6 6m0-6-6 6"/>}</svg>;
}

export default function StudentLeaveView({items,counts,filter,setFilter,loading,error,onRefresh}:Props) {
  const [search,setSearch]=useState("");
  const visible=useMemo(()=>{
    const term=search.trim().toLowerCase();
    return items.filter(item=>(filter==="all"||item.status===filter)&&(!term||[
      item.live_class.title,item.live_class.subject,item.live_class.section,item.live_class.teacher,item.parent_name,
      item.live_class.class_date,formatAdminDate(item.live_class.class_date),item.reason,item.admin_note
    ].some(value=>(value||"").toLowerCase().includes(term))));
  },[items,filter,search]);
  const clear=()=>{setFilter("all");setSearch("");};

  return <div className="sls-leave">
    <header className="sls-intro"><span className="sls-kicker">STUDENT PORTAL</span><h2>Leave Status</h2><p>Track leave requests submitted by your parent or guardian and view the College Admin&apos;s decision.</p></header>
    {error&&<div className="alert alert-danger sls-error" role="alert"><span>{error}</span><button type="button" className="btn btn-outline-danger btn-sm" disabled={loading} onClick={()=>void onRefresh()}>Try Again</button></div>}
    <div className="sls-stats" aria-label="Leave request summary">
      {FILTERS.map(item=><button key={item.key} type="button" disabled={loading} className={`sls-stat ${filter===item.key?"is-selected":""}`} aria-pressed={filter===item.key} onClick={()=>setFilter(item.key)}>
        <span className={`sls-icon sls-${item.tone}`}><StatusIcon kind={item.key}/></span><span className="sls-stat-copy"><small>{item.label}</small><strong className={`sls-value-${item.tone}`}>{loading||error?"—":counts[item.key]}</strong></span>
      </button>)}
    </div>
    <section className="sls-panel" aria-labelledby="sls-requests-heading">
      <div className="sls-heading"><span className="sls-icon sls-red"><StudentIcon name="calendar" size={22}/></span><div className="sls-heading-copy"><div className="sls-title"><h5 id="sls-requests-heading">My Leave Requests &amp; Decisions</h5>{!loading&&!error&&<span className="sls-count">{items.length} total</span>}</div><p>View requested classes, reasons, approval status and decision notes.</p></div><button type="button" className="btn btn-outline-primary btn-sm sls-refresh" disabled={loading} onClick={()=>void onRefresh()}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/></svg> Refresh</button></div>
      <div className="sls-filters"><div className="sls-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" className="form-control" aria-label="Search leave requests" placeholder="Search class, subject or reason..." value={search} onChange={e=>setSearch(e.target.value)}/></div>
        <select className="form-select" aria-label="Filter by request status" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All Statuses</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select>
      </div>
      {loading?<div className="sls-empty" role="status"><span className="spinner-border spinner-border-sm" aria-hidden="true"/> Loading leave requests...</div>:error?<div className="sls-empty">Unable to refresh leave requests. Please try again.</div>:!visible.length?<div className="sls-empty"><span className="sls-empty-icon"><StudentIcon name="calendar" size={28}/></span><strong>{items.length?"No matching leave requests":"No leave requests yet"}</strong><p>{items.length?"Try a different status or search term.":"Requests submitted by your parent or guardian will appear here."}</p>{(filter!=="all"||search)&&<button type="button" className="btn btn-outline-primary btn-sm" onClick={clear}>Clear Filters</button>}</div>:
      <div className="sls-list">
        <div className="sls-grid sls-table-head" aria-hidden="true"><span>Class / Subject</span><span>Class Schedule</span><span>Requested By</span><span>Status</span></div>
        {visible.map(item=><article key={item.id} className="sls-request">
          <div className="sls-grid sls-row">
            <div className="sls-class"><span className="sls-icon sls-blue"><StudentIcon name="classes" size={20}/></span><div><h6>{item.live_class.title}</h6><small>{item.live_class.subject} · Section {item.live_class.section}</small><small>Teacher: {item.live_class.teacher || "—"}</small></div></div>
            <div><span className="sls-mobile-label">Class Schedule</span><strong>{formatAdminDate(item.live_class.class_date)}</strong><small>{formatAdminTime(item.live_class.start_time)} – {formatAdminTime(item.live_class.end_time)}</small></div>
            <div><span className="sls-mobile-label">Requested By</span><strong>{item.parent_name||"—"}</strong><small>{formatAdminDateTime(item.created_at)}</small></div>
            <div><span className="sls-mobile-label">Status</span><span className={`sls-status sls-${item.status==="approved"?"green":item.status==="rejected"?"red":"amber"}`}><i aria-hidden="true"/>{formatUiLabel(item.status)}</span></div>
          </div>
          <div className="sls-request-details"><div><span>Leave Reason</span><p>{item.reason||"—"}</p></div><div><span>Admin Decision Note</span><p>{item.admin_note||(item.status==="pending"?"Awaiting College Admin review.":"No decision note provided.")}</p>{item.reviewed_at&&<small>Reviewed by {item.reviewed_by||"College Admin"} · {formatAdminDateTime(item.reviewed_at)}</small>}</div></div>
        </article>)}
      </div>}
      {!loading&&!error&&<div className="sls-footer" aria-live="polite">Showing {visible.length} of {items.length} requests</div>}
    </section>
    <aside className="sls-info"><span className="sls-icon sls-blue"><StudentIcon name="attendance" size={21}/></span><div><strong>How approved leave affects attendance</strong><p>Approved leave is recorded as excused when the relevant attendance is marked absent; teachers must still record attendance for the class.</p></div></aside>
  </div>;
}
