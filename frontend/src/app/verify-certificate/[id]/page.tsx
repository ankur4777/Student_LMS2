"use client";

import { useEffect,useState } from "react";
import { useParams } from "next/navigation";

const API_BASE=process.env.NEXT_PUBLIC_API_BASE_URL;
type Verified={certificate_id:string;student_name:string;course_name:string;college_name:string;completion_date:string};

export default function VerifyCertificatePage(){
  const {id}=useParams<{id:string}>();
  const [certificate,setCertificate]=useState<Verified|null>(null);
  const [status,setStatus]=useState<"loading"|"valid"|"invalid"|"error">("loading");
  useEffect(()=>{
    setStatus("loading");setCertificate(null);
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)){setStatus("invalid");return;}
    const controller=new AbortController();
    fetch(`${API_BASE}/api/recorded-courses/certificates/verify/${id}/`,{cache:"no-store",signal:controller.signal})
      .then(async res=>{
        if(controller.signal.aborted)return;
        if(res.status===404){setStatus("invalid");return;}
        if(!res.ok)throw new Error("Verification unavailable.");
        const data=await res.json();
        if(!controller.signal.aborted){setCertificate(data.certificate);setStatus(data.valid?"valid":"invalid");}
      }).catch(()=>{if(!controller.signal.aborted)setStatus("error");});
    return()=>controller.abort();
  },[id]);
  return <main className="container py-5" style={{maxWidth:700}}>
    <p className="text-primary fw-semibold">MySLS · Shabdd Learning Solution</p>
    <h1 className="h3 fw-bold mb-4">Certificate Verification</h1>
    <div className="card shadow-sm"><div className="card-body p-4">
      {status==="loading"?<p>Verifying certificate...</p>:status==="valid"&&certificate?<>
        <h2 className="h4 text-success">✓ Valid certificate</h2>
        <p>This certificate was issued by MySLS for the following recorded course completion.</p>
        <dl className="mb-0"><dt>Student</dt><dd className="text-break">{certificate.student_name}</dd><dt>Course</dt><dd className="text-break">{certificate.course_name}</dd><dt>College</dt><dd>{certificate.college_name}</dd><dt>Completion date</dt><dd>{new Date(certificate.completion_date).toLocaleDateString()}</dd><dt>Certificate ID</dt><dd className="text-break">{certificate.certificate_id}</dd></dl>
      </>:status==="invalid"?<div className="alert alert-danger mb-0">Certificate not found. Check the certificate ID.</div>:<div className="alert alert-warning mb-0">Verification is temporarily unavailable. Try again later.</div>}
    </div></div>
  </main>;
}
