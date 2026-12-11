"use client";
import AdminIcon from "@/components/college-admin/AdminIcon";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";
import { formatUiLabel } from "@/utils/uiLabel";
import { useCallback, useEffect, useState } from "react";
import useNow from "@/hooks/useNow";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";

type Reopen = { id: number; assignment_title: string; student_name: string; admission_number: string; reason: string; status: string; teacher_note: string; extended_until: string | null; reopen_enabled?: boolean };

export default function TeacherReopenRequests() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLElement>(null);
  const now = useNow();
  const [items, setItems] = useState<Reopen[]>([]);
  const [filter, setFilter] = useState("pending");
  const [deadlines, setDeadlines] = useState<Record<number, string>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const token = localStorage.getItem("teacher_access_token");
    if (!token) return;
    try {
      const response = await feedbackFetch(`${getApiBaseUrl()}/api/assignments/teacher/reopen-requests/`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }, feedbackScopeRef.current);
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Unable to load reopen requests.");
      setItems(data.requests || []);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to load reopen requests."); }
  }, []);
  useEffect(() => {
    const initialLoad = window.setTimeout(() => { void load(); }, 0);
    const refresh = () => { if (!document.hidden) void load(); };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    window.addEventListener("lms:notifications-updated", refresh);
    return () => { window.clearTimeout(initialLoad); window.clearInterval(timer); window.removeEventListener("focus", refresh); window.removeEventListener("lms:notifications-updated", refresh); };
  }, [load]);
  const review = async (id: number, action: "approved" | "rejected") => {
    if (busy !== null) return;
    const date = deadlines[id] ? new Date(deadlines[id]) : null;
    if (action === "approved" && (!date || !Number.isFinite(date.getTime()) || date.getTime() <= now)) { setError("Choose a future deadline before approving."); return; }
    setBusy(id); setError(""); setMessage("");
    try {
      const response = await feedbackFetch(`${getApiBaseUrl()}/api/assignments/teacher/reopen-requests/${id}/`, {
        method: "PATCH", headers: { Authorization: `Bearer ${localStorage.getItem("teacher_access_token")}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action, extended_until: date?.toISOString(), teacher_note: notes[id] || "" }),
      }, feedbackScopeRef.current);
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || "Unable to review request.");
      setMessage(result.message); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to review request."); }
    finally { setBusy(null); }
  };
  return <section ref={feedbackScopeRef} id="reopen-requests" className="card border-0 shadow-sm mb-4"><div className="card-body p-4">
    <div className="d-flex justify-content-between flex-wrap gap-2 mb-3"><h5 className="tm-heading fw-bold mb-0"><span className="tm-heading-icon"><AdminIcon name="pending" size={17}/></span>Assignment Reopen Requests <span className="badge bg-warning text-dark">{items.filter(item => item.status === "pending").length}</span></h5>
      <select className="form-select w-auto" aria-label="Reopen request status" value={filter} onChange={event => setFilter(event.target.value)}><option value="pending">Pending</option><option value="all">All Requests</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></div>
    {error && <div className="alert alert-danger" role="alert">{error}</div>}{message && <div className="alert alert-success" role="status">{message}</div>}
    {items.filter(item => filter === "all" || item.status === filter).length === 0 && <div className="tm-empty-inline"><span className="tm-heading-icon"><AdminIcon name="status" size={18}/></span><div><strong>No requests for this status</strong><p>Assignment reopening requests will appear here.</p></div></div>}
    {items.filter(item => filter === "all" || item.status === filter).map(item => <article className="border rounded p-3 mb-3" key={item.id}>
      <strong>{item.assignment_title}</strong><div>{item.student_name} · {item.admission_number} · <span className={`badge ${item.status === "approved" ? "bg-success" : item.status === "rejected" ? "bg-danger" : "bg-warning text-dark"}`}>{formatUiLabel(item.status)}</span></div>
      <p className="my-2" style={{ whiteSpace: "pre-wrap" }}>{item.reason}</p>
      {item.status === "pending" && item.reopen_enabled === false && <div className="alert alert-warning py-2 small">Assignment reopening is disabled for this class. Approval is unavailable until College Admin enables it.</div>}
      {item.status === "pending" ? <div className="row g-2"><div className="col-md-6"><label className="form-label" htmlFor={`reopen-deadline-${item.id}`}>New Deadline (Your Local Time)</label><input id={`reopen-deadline-${item.id}`} type="datetime-local" className="form-control" disabled={item.reopen_enabled === false} value={deadlines[item.id] || ""} onChange={event => setDeadlines(old => ({ ...old, [item.id]: event.target.value }))} /></div>
        <div className="col-md-6"><label className="form-label" htmlFor={`reopen-note-${item.id}`}>Teacher Note (Optional)</label><input id={`reopen-note-${item.id}`} className="form-control" maxLength={500} value={notes[item.id] || ""} onChange={event => setNotes(old => ({ ...old, [item.id]: event.target.value }))} /></div>
        <div className="col-12 d-flex gap-2"><button type="button" className="btn btn-success btn-sm" disabled={busy !== null || item.reopen_enabled !== true} onClick={() => void review(item.id, "approved")}>Approve & Reopen</button><button type="button" className="btn btn-outline-danger btn-sm" disabled={busy !== null} onClick={() => void review(item.id, "rejected")}>Reject</button></div></div> : <div className="small text-muted">{item.extended_until && <>New deadline: {new Date(item.extended_until).toLocaleString()} · </>}{item.teacher_note}</div>}
    </article>)}
  </div></section>;
}
