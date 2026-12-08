"use client";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

export default function CertificateLookup(){
  const [id,setId]=useState("");
  const router=useRouter();
  function submit(e:FormEvent){e.preventDefault();router.push("/verify-certificate/"+encodeURIComponent(id.trim()));}
  return <main className="container py-5" style={{maxWidth:650}}><h1 className="h3">MySLS Certificate Verification</h1>
    <p>Enter the certificate ID printed on your course completion certificate.</p>
    <form onSubmit={submit}><label className="form-label" htmlFor="certificate-id">Certificate ID</label><input id="certificate-id" required maxLength={36} className="form-control mb-3" value={id} onChange={e=>setId(e.target.value)}/><button className="btn btn-primary">Verify Certificate</button></form>
  </main>;
}
