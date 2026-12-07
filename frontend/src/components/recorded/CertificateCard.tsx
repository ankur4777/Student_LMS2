"use client";

import { useState } from "react";
import Link from "next/link";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;
export type Certificate = {
  certificate_id: string; student_name: string; course_name: string;
  college_name: string; completion_date: string; score_percent: string;
  verification_path: string;
};

export default function CertificateCard({certificate}: {certificate: Certificate}) {
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [copied,setCopied] = useState(false);
  async function download() {
    setBusy(true);setError("");
    try {
      const token = localStorage.getItem("student_access_token");
      if (!token) throw new Error("Please sign in again.");
      const response = await fetch(`${API_BASE}/api/recorded-courses/student/certificates/${certificate.certificate_id}/download/`,{
        headers:{Authorization:`Bearer ${token}`},cache:"no-store"
      });
      if (!response.ok) throw new Error("Unable to download certificate.");
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement("a");
      a.href=url;a.download=`MySLS-certificate-${certificate.certificate_id}.pdf`;
      document.body.appendChild(a);a.click();a.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch (err) {setError(err instanceof Error?err.message:"Download failed.");}
    finally {setBusy(false);}
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.origin + certificate.verification_path);
      setCopied(true);
    } catch {setError("Copy the verification link from the verification page instead.");}
  }
  return <article className="card border shadow-sm mb-3"><div className="card-body">
    <div className="small text-success fw-semibold mb-2">✓ Certificate issued</div>
    <h5 className="fw-bold text-break">{certificate.course_name}</h5>
    <p className="mb-2">{certificate.student_name} · {certificate.college_name}</p>
    <p className="small text-muted mb-2">Completed {new Date(certificate.completion_date).toLocaleDateString()} · Final exam score: {certificate.score_percent}%</p>
    <p className="small text-break">Certificate ID: {certificate.certificate_id}</p>
    {error && <div className="alert alert-warning" role="alert">{error}</div>}
    <div className="d-flex gap-2 flex-wrap">
      <button type="button" className="btn btn-primary" disabled={busy} onClick={()=>void download()}>{busy?"Downloading...":"Download PDF"}</button>
      <Link className="btn btn-outline-primary" href={certificate.verification_path} target="_blank" rel="noopener noreferrer">Verify certificate</Link>
      <button type="button" className="btn btn-outline-secondary" onClick={()=>void copy()}>{copied?"Link copied":"Copy verification link"}</button>
    </div>
    <small className="text-muted d-block mt-2">Anyone with the verification link can see your name, course, college and completion date.</small>
  </div></article>;
}
