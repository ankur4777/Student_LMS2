"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";
import DeadlineCountdown from "@/components/common/DeadlineCountdown";
import { formatUiLabel } from "@/utils/uiLabel";
import PortalEmptyActions, { PortalEmptyIcon } from "@/components/portal/PortalEmptyActions";

import { FormEvent, useEffect, useState } from "react";
import useNow from "@/hooks/useNow";
import StudentReopenRequest from "@/components/assignments/StudentReopenRequest";

import { useRouter } from "next/navigation";

import StudentSidebar from "@/components/student/studentsidebar";
import StudentTopbar from "@/components/student/studentTopbar";
import StudentFeatureRestricted, { isClassFeatureRestricted } from "@/components/student/StudentFeatureRestricted";

import StudentIcon from "@/components/student/StudentIcon";
import "../dashboard/dashboard.css";
import "../../teacher/assignments/assignments.css";
import "./assignments.css";
import "./assignments-refresh.css";
import { formatAdminDate, formatAdminDateTime } from "@/utils/adminFormat";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface StudentUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface Submission {
  id: number;
  status: "submitted" | "late" | "graded";
  submitted_at: string;
  marks_obtained: string | number | null;
  feedback: string;
}

interface Assignment {
  id: number;
  title: string;
  instructions: string;
  due_date: string;
  due_time: string | null;
  created_at: string;

  subject_name: string;
  section_name: string;
  classroom_name: string;
  teacher_name: string;

  has_attachment: boolean;
  attachment_filename: string | null;

  submitted: boolean;
  can_submit?: boolean;
  reopen_enabled?: boolean;
  deadline_at: string;
  reopen_request?: { status: string; teacher_note: string; extended_until: string | null } | null;
  status?: string;
  submission: Submission | null;
}

type FilterType =
  | "all"
  | "expired"
  | "pending"
  | "submitted"
  | "late"
  | "graded";

function AssignmentExpiry({ assignment, now }: { assignment: Assignment; now: number }) {
  if (assignment.submitted) return <span className="sa-deadline-state sa-green"><span aria-hidden="true">✓</span> Submission received</span>;
  if (assignment.status === "closed") return <span className="sa-deadline-state sa-red">Session closed</span>;

  const deadline = Date.parse(assignment.deadline_at);
  if (!Number.isFinite(deadline) || !Number.isFinite(now)) {
    return <span className="small text-muted">Deadline Unavailable</span>;
  }
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  const parts = [
    { label: "Days", value: Math.floor(seconds / 86400) },
    { label: "Hours", value: Math.floor(seconds % 86400 / 3600) },
    { label: "Minutes", value: Math.floor(seconds % 3600 / 60) },
    { label: "Seconds", value: seconds % 60 },
  ];
  return (
    <div className="text-center" role="timer" aria-live="off" aria-label={seconds === 0 ? "Assignment expired" : parts.map(part => part.value + " " + part.label).join(", ") + " remaining"}>
      <div className="student-assignment-expiry-title">{seconds===0?"Assignment Expiry":"Time Remaining"}</div>
      <div className="student-assignment-clock" aria-hidden="true">
        {parts.map(part => (
          <div key={part.label} className="student-assignment-clock-part">
            <div className="student-assignment-clock-label">{part.label}</div>
            <div className="student-assignment-clock-digits">{String(part.value).padStart(2, "0")}</div>
          </div>
        ))}
      </div>
      {seconds === 0 ? <div className="small text-danger fw-semibold mt-1">Expired — Submissions Closed</div> :
        seconds <= 300 ? <div className="small text-danger fw-semibold mt-1">Deadline Approaching</div> : null}
      <div className="visually-hidden">Your expiry (local time): {new Date(deadline).toLocaleString()}</div>
      {assignment.reopen_request?.status === "approved" && assignment.reopen_request.extended_until && (
        <div className="small text-muted mt-1 text-break">Extended expiry: {new Date(deadline).toLocaleString()}</div>
      )}
    </div>
  );
}

function formatAssignmentDueTime(value: string | null) {
  if (!value) return "End of Day";
  const [hour, minute] = value.split(":").map(Number);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return value;
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

export default function StudentAssignmentsPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const [serverOffset, setServerOffset] = useState(0);
  const now = useNow() + serverOffset;

  const [student, setStudent] = useState<StudentUser>({});
  const [assignments, setAssignments] = useState<Assignment[]>([]);

  const [loading, setLoading] = useState(true);

  const [filter, setFilter] = useState<FilterType>("all");
  const [search,setSearch]=useState("");

  const [selectedAssignment, setSelectedAssignment] =
    useState<Assignment | null>(null);

  const [submissionText, setSubmissionText] = useState("");
  const [submissionFile, setSubmissionFile] =
    useState<File | null>(null);

  const [submittingId, setSubmittingId] =
    useState<number | null>(null);
  const [downloadingAttachmentId, setDownloadingAttachmentId] =
    useState<number | null>(null);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submissionError, setSubmissionError] = useState("");

  useEffect(() => {
    const token = localStorage.getItem("student_access_token");
    const savedStudent = localStorage.getItem("student_user");

    if (!token) {
      router.replace("/student/login");
      return;
    }

    if (savedStudent) {
      try {
        setStudent(JSON.parse(savedStudent));
      } catch {
        // Ignore invalid localStorage data.
      }
    }

    void loadAssignments(token);
    const refresh = () => { if (!document.hidden) void loadAssignments(token, true); };
    window.addEventListener("focus", refresh);
    window.addEventListener("lms:notifications-updated", refresh);
    const interval = window.setInterval(refresh, 30000);
    return () => { window.removeEventListener("focus", refresh); window.removeEventListener("lms:notifications-updated", refresh); window.clearInterval(interval); };
  }, [router]);

  const clearStudentSession = () => {
    localStorage.removeItem("student_access_token");
    localStorage.removeItem("student_refresh_token");
    localStorage.removeItem("student_user");
  };

  const loadAssignments = async (token: string, quiet = false) => {
    try {
      if (!quiet) setLoading(true);
      setError("");

      const response = await feedbackFetch(
        `${API_BASE}/api/assignments/student/`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }, feedbackFormRef.current
      );

      if (response.status === 401) {
        clearStudentSession();
        router.replace("/student/login");
        return;
      }

      const contentType = response.headers.get("content-type");

      let result: any = null;

      if (contentType?.includes("application/json")) {
        result = await response.json();
      } else {
        const text = await response.text();

        console.error(
          "Student assignments API returned HTML:",
          text
        );

        throw new Error(
          `Server error (${response.status}). Check the Django terminal.`
        );
      }

      if (!response.ok) {
        throw new Error(
          result?.detail || "Unable to load assignments."
        );
      }

      const latest: Assignment[] = result.assignments || [];
      setAssignments(latest);
      setSelectedAssignment(old => old ? latest.find(item => item.id === old.id) || null : null);
      if (result.server_now) setServerOffset(Date.parse(result.server_now) - Date.now());
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load assignments."
      );
    } finally {
      setLoading(false);
    }
  };

  const getAssignmentStatus = (
    assignment: Assignment
  ): FilterType => {
    if (!assignment.submitted) {
      return assignment.status === "closed" || now >= Date.parse(assignment.deadline_at) ? "expired" : "pending";
    }

    if (assignment.submission?.status === "graded") {
      return "graded";
    }

    if (assignment.submission?.status === "late") {
      return "late";
    }

    return "submitted";
  };

  const term=search.trim().toLowerCase();
  const filteredAssignments=assignments.filter(item=>(filter==="all"||getAssignmentStatus(item)===filter)&&(!term||[item.title,item.subject_name,item.classroom_name,item.section_name,item.teacher_name,item.instructions,item.attachment_filename,item.due_date].some(value=>(value||"").toLowerCase().includes(term))));

  const countByStatus = (status: FilterType) => {
    if (status === "all") {
      return assignments.length;
    }

    return assignments.filter(
      (assignment) =>
        getAssignmentStatus(assignment) === status
    ).length;
  };

  const openSubmitForm = (assignment: Assignment) => {
    if (assignment.submitted || getAssignmentStatus(assignment) === "expired" || assignment.can_submit === false) return;
    setSelectedAssignment(assignment);
    setSubmissionText("");
    setSubmissionFile(null);
    setMessage("");
    setSubmissionError("");

    const fileInput = document.getElementById(
      "student-assignment-file"
    ) as HTMLInputElement | null;

    if (fileInput) {
      fileInput.value = "";
    }
  };

  const closeSubmitForm = () => {
    setSelectedAssignment(null);
    setSubmissionText("");
    setSubmissionFile(null);
    setSubmissionError("");
  };

  useEffect(() => {
    if (!selectedAssignment) {
      return;
    }

    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && submittingId === null) {
        closeSubmitForm();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [selectedAssignment, submittingId]);

  const handleSubmitAssignment = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    if (!selectedAssignment) {
      return;
    }

    const token = localStorage.getItem("student_access_token");

    if (!token) {
      router.replace("/student/login");
      return;
    }

    if (selectedAssignment.submitted || selectedAssignment.can_submit === false && getAssignmentStatus(selectedAssignment) !== "expired") { setSubmissionError("This assignment is no longer accepting your submission."); return; }
    if (getAssignmentStatus(selectedAssignment) === "expired") {
      setSubmissionError(selectedAssignment.reopen_enabled === false ? "This assignment has expired and reopening is disabled for your class." : "This assignment has expired. Request reopening from your teacher.");
      return;
    }
    if (!submissionText.trim() && !submissionFile) {
      setSubmissionError("Please enter an answer or upload a file.");
      return;
    }

    try {
      setSubmittingId(selectedAssignment.id);
      setMessage("");
      setSubmissionError("");

      const formData = new FormData();

      formData.append(
        "submission_text",
        submissionText.trim()
      );

      if (submissionFile) {
        formData.append("attachment", submissionFile);
      }

      const response = await feedbackFetch(
        `${API_BASE}/api/assignments/student/${selectedAssignment.id}/submit/`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        }, feedbackFormRef.current
      );

      if (response.status === 401) {
        clearStudentSession();
        router.replace("/student/login");
        return;
      }

      const contentType = response.headers.get("content-type");

      let result: any = null;

      if (contentType?.includes("application/json")) {
        result = await response.json();
      } else {
        const text = await response.text();

        console.error(
          "Assignment submission API returned HTML:",
          text
        );

        throw new Error(
          `Server error (${response.status}). Check the Django terminal.`
        );
      }

      if (!response.ok) {
        throw new Error(
          result?.detail ||
            "Unable to submit assignment."
        );
      }

      setMessage("Assignment submitted successfully.");

      closeSubmitForm();

      await loadAssignments(token);
    } catch (err) {
      setSubmissionError(
        err instanceof Error
          ? err.message
          : "Unable to submit assignment."
      );
    } finally {
      setSubmittingId(null);
    }
  };

  const handleDownloadAttachment = async (
    assignment: Assignment
  ) => {
    const token = localStorage.getItem("student_access_token");

    if (!token) {
      router.replace("/student/login");
      return;
    }

    try {
      setDownloadingAttachmentId(assignment.id);
      setError("");

      const response = await feedbackFetch(
        `${API_BASE}/api/assignments/student/${assignment.id}/attachment/`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }, feedbackFormRef.current
      );

      if (response.status === 401) {
        clearStudentSession();
        router.replace("/student/login");
        return;
      }

      if (!response.ok) {
        const contentType = response.headers.get("content-type");
        let detail = "Unable to download assignment attachment.";

        if (contentType?.includes("application/json")) {
          const result = await response.json();
          detail = result?.detail || detail;
        }

        throw new Error(detail);
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");

      anchor.href = url;
      anchor.download =
        assignment.attachment_filename ||
        `assignment-${assignment.id}-attachment`;

      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to download assignment attachment."
      );
    } finally {
      setDownloadingAttachmentId(null);
    }
  };

  const filters: {key:FilterType;label:string;tone:string}[] = [
    {key:"all",label:"Total Assignments",tone:"blue"},{key:"pending",label:"Pending",tone:"amber"},
    {key:"expired",label:"Expired",tone:"red"},{key:"submitted",label:"Submitted",tone:"green"},
    {key:"late",label:"Late",tone:"amber"},{key:"graded",label:"Graded",tone:"purple"},
  ];
  const statusBadge = (assignment:Assignment) => {
    const status=getAssignmentStatus(assignment);
    const item=filters.find(f=>f.key===status);
    return <span className={`sa-status sa-${item?.tone||"blue"}`}><i aria-hidden="true"/>{assignment.status==="closed"&&!assignment.submitted?"Session Closed":item?.label||"Pending"}</span>;
  };

  const featureRestricted = isClassFeatureRestricted(error);

  return (
    <div className="student-dashboard">
      <StudentSidebar />

      <main className="student-dashboard-main">
        <StudentTopbar
          name={student.name || student.username || "Student"}
        />

        <div className="student-dashboard-content">
          <div className="container-fluid">

            {featureRestricted ? (
              <StudentFeatureRestricted featureName="Assignments" />
            ) : (
              <>
            <div className="sa-refresh">
              <header className="sa-intro"><h2>Assignments</h2><p>Manage your coursework, track deadlines and view teacher feedback.</p></header>
              {message&&<div className="alert alert-success" role="status">{message}</div>}
              {error&&<div className="alert alert-danger sa-error" role="alert"><span>{error}</span><button type="button" className="btn btn-outline-danger btn-sm" disabled={loading} onClick={()=>{const token=localStorage.getItem("student_access_token");if(token)void loadAssignments(token);else router.replace("/student/login");}}>Try Again</button></div>}
              <div className="sa-stats" aria-label="Assignment summary">
                {filters.map(item=><button key={item.key} type="button" className={`sa-stat ${filter===item.key?"is-selected":""}`} disabled={loading} aria-pressed={filter===item.key} onClick={()=>setFilter(item.key)}><span className={`sa-icon sa-${item.tone}`}><StudentIcon name={item.key==="pending"||item.key==="late"?"clock":item.key==="graded"?"results":item.key==="submitted"?"exams":item.key==="expired"?"calendar":"assignments"} size={20}/></span><span><small>{item.label}</small><strong>{loading||error?"—":countByStatus(item.key)}</strong></span></button>)}
              </div>
              <section className="sa-panel" aria-labelledby="sa-heading">
                <div className="sa-heading"><span className="sa-icon sa-red"><StudentIcon name="assignments" size={22}/></span><div className="sa-heading-copy"><h5 id="sa-heading">My Assignments</h5><p>View instructions, attachments, submission status and results.</p></div><div className="sa-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" className="form-control" aria-label="Search assignments" placeholder="Search assignments..." value={search} onChange={e=>setSearch(e.target.value)}/></div></div>
                <div className="sa-filters" aria-label="Filter assignments">{filters.map(item=><button type="button" key={item.key} className={`sa-filter ${filter===item.key?"is-active":""}`} aria-pressed={filter===item.key} onClick={()=>setFilter(item.key)}>{item.key==="all"?"All":item.label}<span>{loading||error?"—":countByStatus(item.key)}</span></button>)}</div>
                {loading?<div className="sa-empty" role="status">Loading assignments...</div>:error?<div className="sa-empty">Unable to refresh assignments. Please try again.</div>:filteredAssignments.length===0?<div className="sa-empty"><PortalEmptyIcon/><strong>{assignments.length?"No matching assignments":"No assignments yet"}</strong><span>{assignments.length?"Try another search or status filter.":"New assignments from your teachers will appear here."}</span>{search||filter!=="all"?<button type="button" className="btn btn-outline-primary btn-sm" onClick={()=>{setSearch("");setFilter("all");}}>Clear Filters</button>:<PortalEmptyActions links={[["My Classes","/student/classes"]]}/>}</div>:<div className="sa-list">
                  {filteredAssignments.map(assignment=>{
                    const status=getAssignmentStatus(assignment);
                    return <article className="sa-card student-assignment-compact" key={assignment.id}>
                      <header className="sa-card-head"><span className="sa-icon sa-red"><StudentIcon name="assignments" size={22}/></span><div className="sa-card-title"><h6>{assignment.title}</h6><div className="sa-context"><span>{assignment.classroom_name} · Section {assignment.section_name}</span><span>{assignment.subject_name}</span><small>Teacher: {assignment.teacher_name}</small></div></div>{statusBadge(assignment)}</header>
                      {assignment.instructions&&<div className="sa-instructions"><small>Instructions</small><p>{assignment.instructions}</p></div>}
                      <div className="sa-details">
                        <div className="sa-facts">
                          <div className="sa-fact"><span className="sa-icon sa-blue"><StudentIcon name="calendar" size={17}/></span><div><small>Due Date</small><strong>{formatAdminDate(assignment.due_date)}</strong></div></div>
                          <div className="sa-fact"><span className="sa-icon sa-blue"><StudentIcon name="clock" size={17}/></span><div><small>Due Time</small><strong>{formatAssignmentDueTime(assignment.due_time)}</strong></div></div>
                          <div className="sa-fact sa-attachment"><span className="sa-icon sa-blue"><StudentIcon name="documents" size={17}/></span><div><small>Attachment</small><strong>{assignment.has_attachment?assignment.attachment_filename||"File Attached":"No Attachment"}</strong>{assignment.has_attachment&&<button type="button" className="btn btn-outline-success btn-sm sa-download" onClick={()=>void handleDownloadAttachment(assignment)} disabled={downloadingAttachmentId!==null}><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3"/></svg>{downloadingAttachmentId===assignment.id?"Downloading...":"Download"}</button>}</div></div>
                        </div>
                        <div className="sa-deadline"><AssignmentExpiry assignment={assignment} now={now}/></div>
                      </div>
                      {assignment.submission&&<div className="sa-submission-date"><StudentIcon name="clock" size={15}/> Submitted {formatAdminDateTime(assignment.submission.submitted_at)}</div>}
                      {assignment.submission?.status==="graded"&&<section className="sa-result" aria-label="Assignment result"><div className="sa-grade"><span className="sa-icon sa-green"><StudentIcon name="results" size={21}/></span><div><small>Marks / Grade</small><strong>{assignment.submission.marks_obtained??"—"}</strong></div></div><div className="sa-feedback"><small>Teacher Feedback</small><p>{assignment.submission.feedback||"No feedback provided."}</p></div></section>}
                      {assignment.reopen_request&&<div className="sa-reopen-note"><strong>Reopen request: {formatUiLabel(assignment.reopen_request.status)}</strong>{assignment.reopen_request.status==="pending"&&<p>Awaiting your teacher&apos;s decision.</p>}{assignment.reopen_request.teacher_note&&<p>Teacher note: {assignment.reopen_request.teacher_note}</p>}</div>}
                      <footer className="sa-actions">
                        {!assignment.submitted&&status==="expired"&&assignment.status!=="closed"&&assignment.reopen_enabled===false&&<span className="sa-action-note">Assignment reopening is disabled for your class.</span>}
                        {!assignment.submitted&&status==="expired"&&assignment.status!=="closed"&&assignment.reopen_enabled===true&&assignment.reopen_request?.status!=="pending"&&<div className="sa-reopen"><StudentReopenRequest assignmentId={assignment.id} onSent={()=>{setMessage("Reopen request sent. Your teacher must approve a new deadline before you can upload.");const token=localStorage.getItem("student_access_token");if(token)void loadAssignments(token,true);}}/></div>}
                        {assignment.submitted?<span className="sa-submitted"><span aria-hidden="true">✓</span> Submitted</span>:status==="expired"?<span className="sa-deadline-state sa-red">{assignment.status==="closed"?"Session Closed":"Expired — submissions closed"}</span>:<button type="button" className="btn btn-primary btn-sm sa-submit" disabled={assignment.can_submit===false} onClick={()=>openSubmitForm(assignment)}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/></svg>{assignment.can_submit===false?"Submission Unavailable":"Submit Assignment"}</button>}
                      </footer>
                    </article>;
                  })}
                </div>}
                {!loading&&!error&&<div className="sa-footer" aria-live="polite">Showing {filteredAssignments.length} of {assignments.length} assignments</div>}
              </section>
            </div>

            {/* SUBMIT ASSIGNMENT POPUP */}
            {selectedAssignment && (
              <div
                className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3"
                style={{
                  zIndex: 1080,
                  background: "rgba(15, 23, 42, 0.58)",
                  backdropFilter: "blur(2px)",
                }}
                role="presentation"
                onMouseDown={(event) => {
                  if (
                    event.target === event.currentTarget &&
                    submittingId === null
                  ) {
                    closeSubmitForm();
                  }
                }}
              >
                <div
                  className="bg-white rounded-4 shadow-lg w-100 sa-submit-dialog"
                  style={{
                    maxWidth: "760px",
                    maxHeight: "90vh",
                    overflowY: "auto",
                  }}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="submit-assignment-title"
                  onMouseDown={(event) => event.stopPropagation()}
                >
                  <div className="p-3 p-md-4">
                    <div className="d-flex justify-content-between align-items-start gap-3 mb-4">
                      <div>
                        <h4
                          id="submit-assignment-title"
                          className="fw-bold mb-1"
                        >
                          Submit Assignment
                        </h4>

                        <p className="text-muted mb-0">
                          {selectedAssignment.title}
                        </p>
                      </div>

                      <button
                        type="button"
                        className="btn-close"
                        aria-label="Close"
                        onClick={closeSubmitForm}
                        disabled={submittingId !== null}
                      />
                    </div>

                    {submissionError && (
                      <div className="alert alert-danger">
                        {submissionError}
                      </div>
                    )}

                    {!selectedAssignment.submitted && selectedAssignment.status !== "closed" && <DeadlineCountdown deadline={selectedAssignment.deadline_at} now={now} prominent expiredLabel={selectedAssignment.reopen_enabled === false ? "Expired — reopening disabled" : "Expired — upload blocked until reopening is approved"}/>}
                    {selectedAssignment.status === "closed" && <div className="alert alert-danger">Academic session closed. Upload is blocked.</div>}
                    {selectedAssignment.submitted && <div className="alert alert-success">Assignment already submitted.</div>}
                    <form ref={feedbackFormRef} onSubmit={handleSubmitAssignment}>
                      <div className="row g-3">
                        <div className="col-12">
                          <label className="form-label" htmlFor="sa-answer">
                            Your Answer
                          </label>

                          <textarea
                            id="sa-answer"
                            className="form-control"
                            rows={6}
                            readOnly={selectedAssignment.submitted || selectedAssignment.can_submit === false || getAssignmentStatus(selectedAssignment) === "expired"}
                            value={submissionText}
                            onChange={(event) =>
                              setSubmissionText(event.target.value)
                            }
                            placeholder="Write your answer here..."
                            autoFocus
                          />

                          <small className="text-muted">
                            You can write an answer, upload a file,
                            or both.
                          </small>
                        </div>

                        <div className="col-12">
                          <label className="form-label" htmlFor="student-assignment-file">
                            Upload File
                          </label>

                          <input
                            id="student-assignment-file"
                            disabled={selectedAssignment.submitted || selectedAssignment.can_submit === false || getAssignmentStatus(selectedAssignment) === "expired"}
                            type="file"
                            className="form-control"
                            onChange={(event) =>
                              setSubmissionFile(
                                event.target.files?.[0] || null
                              )
                            }
                          />
                        </div>

                        <div className="col-12">
                          <div className="d-flex flex-wrap gap-2 pt-2">
                            <button
                              type="submit"
                              className="btn assignment-submit-action"
                              disabled={
                                submittingId ===
                                selectedAssignment.id || selectedAssignment.submitted || selectedAssignment.can_submit === false || getAssignmentStatus(selectedAssignment) === "expired"
                              }
                            >
                              {submittingId === selectedAssignment.id
                                ? "Submitting..."
                                : "Submit Assignment"}
                            </button>

                            <button
                              type="button"
                              className="btn btn-outline-secondary"
                              onClick={closeSubmitForm}
                              disabled={submittingId !== null}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      </div>
                    </form>
                  </div>
                </div>
              </div>
            )}
              </>
            )}

          </div>
        </div>
      </main>
    </div>
  );
}
