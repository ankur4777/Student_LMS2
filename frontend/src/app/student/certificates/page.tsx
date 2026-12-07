"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import StudentSidebar from "@/components/student/studentsidebar";
import StudentTopbar from "@/components/student/studentTopbar";
import CertificateCard, { type Certificate } from "@/components/recorded/CertificateCard";
import "../dashboard/dashboard.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

export default function StudentCertificatesPage() {
  const router=useRouter();
  const [student,setStudent]=useState<{name?:string;username?:string;organization?:string}>({});
  const [certificates,setCertificates]=useState<Certificate[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  useEffect(()=>{
    try{setStudent(JSON.parse(localStorage.getItem("student_user")||"{}"));}catch{}
    const token=localStorage.getItem("student_access_token");
    if(!token){router.replace("/student/login");return;}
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
  },[router]);
  return <div className="student-dashboard"><StudentSidebar/><main className="student-dashboard-main">
    <StudentTopbar name={student.name||student.username||"Student"} organization={student.organization||""}/>
    <div className="student-dashboard-content"><div className="container-fluid">
      <Link href="/student/recorded-courses" className="btn btn-link px-0">← Back to Recorded Courses</Link>
      <h1 className="h3 fw-bold">My Certificates</h1><p className="text-muted">Your earned course completion certificates.</p>
      {loading?<p>Loading certificates...</p>:error?<div className="alert alert-danger">{error}</div>:certificates.length===0?
        <div className="card card-body">No certificates issued yet. Complete a recorded course and pass its final examination.</div>:
        certificates.map(cert=><CertificateCard key={cert.certificate_id} certificate={cert}/>)}
    </div></div>
  </main></div>;
}
