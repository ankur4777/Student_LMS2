"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";

import { useEffect, useRef, useState } from "react";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";

type Props = {
  type: "course" | "class";
  purchaseId: number;
  hasProof?: boolean;
  role: "student" | "parent" | "college-admin";
  onUploaded?: () => void;
};

export default function RecordedPurchaseProof({ type, purchaseId, hasProof, role, onUploaded }: Props) {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uploaded, setUploaded] = useState(false);
  const [preview, setPreview] = useState<{url: string; type: string} | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const endpoint = getApiBaseUrl() + "/api/recorded-courses/purchase-proofs/" + type + "/" + purchaseId + "/";
  const tokenKey = role === "college-admin" ? "college_admin_access_token" : role + "_access_token";

  useEffect(() => {
    return () => { requestRef.current?.abort(); };
  }, []);
  useEffect(() => {
    return () => { if (preview) URL.revokeObjectURL(preview.url); };
  }, [preview]);

  async function submit() {
    if (!file || busy) return;
    if (file.size === 0 || file.size > 5 * 1024 * 1024 || !/\.(pdf|png|jpe?g)$/i.test(file.name)) {
      setError("Select a PDF, PNG or JPEG file up to 5 MB.");
      return;
    }
    const token = localStorage.getItem(tokenKey);
    if (!token) { setError("Sign in again to submit proof."); return; }
    setBusy(true); setError("");
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      const form = new FormData();
      form.append("proof_document", file);
      const response = await feedbackFetch(endpoint, { method: "POST", headers: { Authorization: "Bearer " + token }, body: form, signal: controller.signal }, feedbackScopeRef.current);
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || "Unable to upload proof.");
      setUploaded(true); setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      onUploaded?.();
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Upload failed.");
    } finally { if (!controller.signal.aborted) setBusy(false); }
  }

  async function openProof() {
    if (busy) return;
    const token = localStorage.getItem(tokenKey);
    if (!token) { setError("Sign in again to view proof."); return; }
    setBusy(true); setError(""); setPreview(null);
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      const response = await feedbackFetch(endpoint, { headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: controller.signal }, feedbackScopeRef.current);
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.detail || "Unable to open proof.");
      }
      const blob = await response.blob();
      if (!["application/pdf", "image/png", "image/jpeg"].includes(blob.type)) throw new Error("Unsupported proof format.");
      if (!controller.signal.aborted) setPreview({ url: URL.createObjectURL(blob), type: blob.type });
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Preview failed.");
    } finally { if (!controller.signal.aborted) setBusy(false); }
  }

  return <div ref={feedbackScopeRef} className="mt-2">
    {role === "college-admin" ? <>
      {hasProof ? <button type="button" className="btn btn-sm btn-outline-secondary" disabled={busy} onClick={() => void openProof()}>{busy ? "Loading..." : "View Proof"}</button> : <small className="text-muted">No proof uploaded</small>}
      {preview && <div role="dialog" aria-label="Payment proof preview" className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3" style={{zIndex: 2000, background: "rgba(0,0,0,.6)"}}>
        <div className="card shadow w-100" style={{maxWidth: 760, maxHeight: "90vh"}}>
          <div className="card-header d-flex justify-content-between align-items-center"><strong>Payment Proof</strong><button type="button" className="btn-close" aria-label="Close preview" onClick={() => setPreview(null)} /></div>
          <div className="card-body overflow-auto">
            {preview.type === "application/pdf" ? <iframe title="Payment proof PDF" src={preview.url} sandbox="" style={{width:"100%", height:"60vh", border:0}} /> : <img src={preview.url} alt="Submitted payment proof" style={{maxWidth:"100%", maxHeight:"60vh", objectFit:"contain"}} />}
          </div>
          <div className="card-footer d-flex justify-content-end gap-2"><a className="btn btn-outline-secondary btn-sm" href={preview.url} download={preview.type === "application/pdf" ? "payment-proof.pdf" : preview.type === "image/png" ? "payment-proof.png" : "payment-proof.jpg"}>Download</a><button className="btn btn-secondary btn-sm" type="button" onClick={() => setPreview(null)}>Close</button></div>
        </div>
      </div>}
    </> : hasProof || uploaded ? <small className="text-success">Payment proof submitted</small> : <>
      <label className="form-label small mb-1">Upload Payment Proof</label>
      <input ref={inputRef} aria-label="Payment proof file" className="form-control form-control-sm" type="file" accept=".pdf,.png,.jpg,.jpeg" disabled={busy} onChange={e => setFile(e.target.files?.[0] || null)} />
      <div className="form-text">PDF, PNG or JPEG, up to 5 MB.</div>
      <button type="button" className="btn btn-sm btn-outline-primary mt-2" disabled={busy || !file} onClick={() => void submit()}>{busy ? "Uploading..." : "Submit Proof"}</button>
    </>}
    {error && <div role="alert" className="small text-danger mt-2">{error}</div>}
  </div>;
}
