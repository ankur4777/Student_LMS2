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
  if (assignment.submitted) return <span className="small text-success fw-semibold">Submission Received</span>;
  if (assignment.status === "closed") return <span className="small text-danger fw-semibold">Session Closed</span>;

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
      <div className="student-assignment-expiry-title">Assignment Expiry:</div>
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
      setSelectedAssignment(old => old ? latest.find(item => item.id === old.id) || old : null);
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

  const filteredAssignments = filter === "all" ? assignments : assignments.filter(assignment => getAssignmentStatus(assignment) === filter);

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
    if (getAssignmentStatus(assignment) === "expired" || assignment.can_submit === false) return;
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
      window.URL.revokeObjectURL(url);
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

  const statusBadge = (assignment: Assignment) => {
    const status = getAssignmentStatus(assignment);

    if (status === "expired") return <span className="badge bg-danger">Expired</span>;
    if (status === "graded") {
      return (
        <span className="badge bg-primary">
          Graded
        </span>
      );
    }

    if (status === "late") {
      return (
        <span className="badge bg-danger">
          Late
        </span>
      );
    }

    if (status === "submitted") {
      return (
        <span className="badge bg-success portal-submitted">
          Submitted
        </span>
      );
    }

    return (
      <span className="badge bg-warning text-dark">
        Pending
      </span>
    );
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
                <div className="mb-4">
              <h2 className="fw-bold mb-1">
                Assignments
              </h2>

              <p className="text-muted mb-0">
                View assignments and submit your work.
              </p>
            </div>

            {message && (
              <div className="alert alert-success">
                {message}
              </div>
            )}

            {error && (
              <div className="alert alert-danger">
                {error}
              </div>
            )}

            {/* FILTERS */}
            <div className="card border-0 shadow-sm mb-4">
              <div className="card-body">
                <div className="d-flex flex-wrap gap-2">

                  {(
                    [
                      ["all", "All"],
                      ["pending", "Pending"],
                      ["expired", "Expired"],
                      ["submitted", "Submitted"],
                      ["late", "Late"],
                      ["graded", "Graded"],
                    ] as [FilterType, string][]
                  ).map(([value, label]) => (
                    <button
                      type="button"
                      key={value}
                      className={`btn ${
                        filter === value
                          ? "btn-primary"
                          : "btn-outline-secondary"
                      }`}
                      onClick={() => setFilter(value)}
                    >
                      {`${label} (${countByStatus(value)})`}
                    </button>
                  ))}

                </div>
              </div>
            </div>

            {/* ASSIGNMENT LIST */}
            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading assignments...
                </div>
              </div>
            ) : filteredAssignments.length === 0 ? (
              <div className="card border-0 shadow-sm">
                <div className="portal-empty-state card-body py-5 text-center"><PortalEmptyIcon />
                  <h6>No Assignments Found</h6>
                  <p className="text-muted mb-0">
                    There are no assignments in this category.
                  </p><PortalEmptyActions links={[["My Classes","/student/classes"]]} />
                </div>
              </div>
            ) : (
              <div className="d-grid gap-3">
                {filteredAssignments.map((assignment) => (
                  <article className="teacher-assignment-card student-assignment-compact" key={assignment.id}>
                    <div className="teacher-assignment-card-main student-assignment-body">
                      <div className="teacher-assignment-title-wrap">
                        <span className="teacher-assignment-icon">
                          <StudentIcon name="assignments" size={20} />
                        </span>
                        <div className="teacher-assignment-title-content">
                          <div className="teacher-assignment-title-row">
                            <h6>{assignment.title}</h6>
                            {statusBadge(assignment)}
                          </div>
                          <div className="teacher-assignment-context">
                            <span>{assignment.classroom_name}</span>
                            <span>{assignment.section_name}</span>
                            <span>{assignment.subject_name}</span>
                            <div className="small text-muted text-break ms-1">Teacher: {assignment.teacher_name}</div>
                          </div>
                        </div>
                      </div>

                      {assignment.instructions && (
                        <p className="teacher-assignment-instructions text-break student-assignment-instructions">
                          {assignment.instructions}
                        </p>
                      )}

                      <div className="student-assignment-details">
                        <div className="student-assignment-facts">
                          <div className="student-assignment-fact">
                            <span className="teacher-assignment-meta-icon"><StudentIcon name="calendar" size={18} /></span>
                            <div>
                              <div className="small text-muted">Due Date</div>
                              <div className="fw-semibold small">{assignment.due_date}</div>
                            </div>
                          </div>
                          <div className="student-assignment-fact">
                            <span className="teacher-assignment-meta-icon"><StudentIcon name="clock" size={18} /></span>
                            <div>
                              <div className="small text-muted">Due Time</div>
                              <div className="fw-semibold small">{formatAssignmentDueTime(assignment.due_time)}</div>
                            </div>
                          </div>
                          <div className="student-assignment-fact student-assignment-attachment">
                            <span className="teacher-assignment-meta-icon"><StudentIcon name="documents" size={18} /></span>
                            <div style={{ minWidth: 0 }}>
                              <div className="small text-muted">Attachment</div>
                              <div className="fw-semibold small text-break">{assignment.has_attachment ? assignment.attachment_filename || "File Attached" : "No Attachment"}</div>
                              {assignment.has_attachment && (
                                <button type="button" className="btn assignment-download-action btn-sm mt-1"
                                  onClick={() => void handleDownloadAttachment(assignment)}
                                  disabled={downloadingAttachmentId === assignment.id}>
                                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3"/></svg>{" "}
                                  {downloadingAttachmentId === assignment.id ? "Downloading..." : "Download"}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="student-assignment-expiry-panel">
                          <AssignmentExpiry assignment={assignment} now={now} />
                        </div>
                      </div>
                      {assignment.submission && (
                        <div className="small text-muted mt-2 text-break">
                          Submitted {new Date(assignment.submission.submitted_at).toLocaleString()}
                        </div>
                      )}

                      {assignment.reopen_request && <div className="small mb-3 text-break">
                        Reopen request: <strong>{formatUiLabel(assignment.reopen_request.status)}</strong>
                        {assignment.reopen_request.status === "pending" && " — awaiting your teacher's decision"}
                        {assignment.reopen_request.teacher_note && <div>Teacher note: {assignment.reopen_request.teacher_note}</div>}
                      </div>}
                        {assignment.submission?.status ===
                          "graded" && (
                          <div className="border rounded-3 p-3 mb-3">
                            <div className="fw-semibold mb-2">
                              Result
                            </div>

                            <div className="small mb-2">
                              <strong>Marks:</strong>{" "}
                              {assignment.submission
                                .marks_obtained ?? "-"}
                            </div>

                            {assignment.submission.feedback && (
                              <div className="small">
                                <strong>Feedback:</strong>{" "}
                                {
                                  assignment.submission
                                    .feedback
                                }
                              </div>
                            )}
                          </div>
                        )}

                        {!assignment.submitted && getAssignmentStatus(assignment) === "expired" && assignment.status !== "closed" && assignment.reopen_enabled === false && <div className="small text-muted mt-2">Assignment reopening is disabled for your class.</div>}
                        {!assignment.submitted && getAssignmentStatus(assignment) === "expired" && assignment.status !== "closed" && assignment.reopen_enabled === true && assignment.reopen_request?.status !== "pending" && (
                          <StudentReopenRequest assignmentId={assignment.id} onSent={() => {
                            setMessage("Reopen request sent. Your teacher must approve a new deadline before you can upload.");
                            const token = localStorage.getItem("student_access_token");
                            if (token) void loadAssignments(token, true);
                          }} />
                        )}
                    </div>
                    <div className="teacher-assignment-card-actions student-assignment-actions">
                        {!assignment.submitted ? (
                          <button
                            type="button"
                            className={`btn ${assignment.status === "closed" || getAssignmentStatus(assignment) === "expired" ? "assignment-expired-action" : "assignment-submit-action"}`}
                            disabled={assignment.can_submit === false || getAssignmentStatus(assignment) === "expired"}
                            onClick={() =>
                              openSubmitForm(assignment)
                            }
                          >
                            {assignment.status !== "closed" && getAssignmentStatus(assignment) !== "expired" && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/></svg>}{" "}
                            {assignment.status === "closed" ? "Session Closed" : getAssignmentStatus(assignment) === "expired" ? "Expired" : "Submit Assignment"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-success portal-submitted"
                            disabled
                          >
                            <span aria-hidden="true">✓</span> Submitted
                          </button>
                        )}

                    </div>
                  </article>
                ))}
              </div>
            )}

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
                  className="bg-white rounded-4 shadow-lg w-100"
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
                  <div className="p-4 p-md-5">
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
                          <label className="form-label">
                            Your Answer
                          </label>

                          <textarea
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
                          <label className="form-label">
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
