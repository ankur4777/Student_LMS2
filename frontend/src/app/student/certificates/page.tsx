"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import StudentSidebar from "@/components/student/studentsidebar";
import StudentTopbar from "@/components/student/studentTopbar";
import CertificateCard, { type Certificate } from "@/components/recorded/CertificateCard";
import "../dashboard/dashboard.css";
import "../recorded-courses/catalog-refresh.css";
import StudentIcon from "@/components/student/StudentIcon";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

export default function StudentCertificatesPage() {
  const router=useRouter();
  const [student,setStudent]=useState<{name?:string;username?:string;organization?:string}>({});
  const [certificates,setCertificates]=useState<Certificate[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [search,setSearch]=useState("");
  const [refreshKey,setRefreshKey]=useState(0);
  useEffect(()=>{
    try{setStudent(JSON.parse(localStorage.getItem("student_user")||"{}"));}catch{}
    const token=localStorage.getItem("student_access_token");
    if(!token){router.replace("/student/login");return;}
    setLoading(true);setError("");
    const controller=new AbortController();
    fetch(`${API_BASE}/api/recorded-courses/student/certificates/`,{
      headers:{Authorization:`Bearer ${token}`},cache:"no-store",signal:controller.signal
    }).then(async response=>{
      if(response.status===401){router.replace("/student/login");return;}
      if(!response.ok)throw new Error("Unable to load certificates.");
      const data=await response.json();if(!controller.signal.aborted)setCertificates(data.certificates||[]);
    }).catch(err=>{if(!controller.signal.aborted)setError(err.message);})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[router,refreshKey]);
  const term=search.trim().toLowerCase();
  const visible=certificates.filter(cert=>[cert.course_name,cert.college_name,cert.student_name,cert.certificate_id].some(value=>(value||"").toLowerCase().includes(term)));
  return <div className="student-dashboard"><StudentSidebar/><main className="student-dashboard-main">
    <StudentTopbar name={student.name||student.username||"Student"} organization={student.organization||""}/>
    <div className="student-dashboard-content"><div className="container-fluid">
      <div className="scatalog scat-certificates">
        <Link href="/student/recorded-courses" className="scat-back">← Back to Recorded Courses</Link>
        <header className="scat-intro"><div><span className="scat-kicker">LEARNING LIBRARY</span><h1>My Certificates</h1><p>View, download and verify your earned course completion certificates.</p></div><Link href="/student/recorded-classes" className="btn btn-outline-primary btn-sm">My Learning Library <StudentIcon name="arrow" size={16}/></Link></header>
        <div className="scat-cert-summary"><div className="scat-stat"><span className="scat-icon scat-green"><StudentIcon name="results" size={23}/></span><span><small>Certificates Earned</small><strong>{loading||error?"—":certificates.length}</strong></span></div><div className="scat-cert-help"><span className="scat-icon scat-blue"><StudentIcon name="courses" size={22}/></span><div><strong>How to earn your certificate</strong><p>Complete a recorded course and pass its final examination.</p></div></div></div>
        {error&&<div className="alert alert-danger scat-error" role="alert"><span>{error}</span><button type="button" className="btn btn-outline-danger btn-sm" disabled={loading} onClick={()=>setRefreshKey(key=>key+1)}>Try Again</button></div>}
        <section className="scat-panel" aria-labelledby="scat-certificate-heading">
          <div className="scat-heading"><span className="scat-icon scat-red"><StudentIcon name="results" size={22}/></span><div className="scat-heading-copy"><h2 id="scat-certificate-heading">Earned Certificates <span className="scat-count">{loading||error?"—":certificates.length}</span></h2><p>Your academic achievements, in one place.</p></div>{certificates.length>0&&<div className="scat-search"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input className="form-control" type="search" aria-label="Search certificates" placeholder="Search certificates..." value={search} onChange={e=>setSearch(e.target.value)}/></div>}</div>
          {loading?<div className="scat-empty" role="status">Loading certificates...</div>:error?<div className="scat-empty">Unable to load certificates. Please try again.</div>:!visible.length?<div className="scat-empty scat-cert-empty"><span className="scat-empty-icon"><StudentIcon name="results" size={32}/></span><strong>{certificates.length?"No matching certificates":"No certificates issued yet"}</strong><p>{certificates.length?"Try another search term.":"Complete a recorded course and pass its final examination to earn a certificate."}</p>{certificates.length?<button type="button" className="btn btn-outline-primary btn-sm" onClick={()=>setSearch("")}>Clear Search</button>:<Link href="/student/recorded-courses" className="btn btn-primary btn-sm">Explore Recorded Courses <StudentIcon name="arrow" size={16}/></Link>}</div>:<div className="scat-certificate-grid">{visible.map(cert=><CertificateCard key={cert.certificate_id} certificate={cert}/>)}</div>}
          {!loading&&!error&&<div className="scat-footer">Showing {visible.length} of {certificates.length} certificates</div>}
        </section>
      </div>
    </div></div>
  </main></div>;
}
