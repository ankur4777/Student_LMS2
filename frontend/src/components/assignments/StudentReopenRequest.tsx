"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";
import { useState } from "react";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";

export default function StudentReopenRequest({ assignmentId, onSent }: { assignmentId: number; onSent: () => void }) {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async () => {
    if (busy) return;
    if (reason.trim().length < 5) { setError("Please explain why you need the assignment reopened."); return; }
    const token = localStorage.getItem("student_access_token");
    if (!token) { setError("Please sign in again."); return; }
    setBusy(true); setError("");
    try {
      const response = await feedbackFetch(`${getApiBaseUrl()}/api/assignments/student/${assignmentId}/reopen/`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ reason }),
      }, feedbackScopeRef.current);
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || "Unable to send request.");
      setOpen(false); setReason(""); onSent();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to send request."); }
    finally { setBusy(false); }
  };
  return <div ref={feedbackScopeRef} className="mt-3">
    {!open ? <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setOpen(true)}>Request Teacher to Reopen</button> : <div className="border rounded p-3">
      <label htmlFor={`reopen-reason-${assignmentId}`} className="form-label">Why do you need more time?</label>
      <textarea name="reason" id={`reopen-reason-${assignmentId}`} className="form-control mb-2" maxLength={1000} rows={3} value={reason} onChange={event => setReason(event.target.value)} disabled={busy} />
      <div className="d-flex gap-2"><button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void send()}>{busy ? "Sending..." : "Send Reopen Request"}</button>
        <button type="button" className="btn btn-outline-secondary btn-sm" disabled={busy} onClick={() => setOpen(false)}>Cancel</button></div>
    </div>}
    {error && <div className="text-danger small mt-2" role="alert">{error}</div>}
  </div>;
}
