"use client";
import AdminIcon from "@/components/college-admin/AdminIcon";
import ManagementSummary from "@/components/college-admin/ManagementSummary";

import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";
import DeadlineCountdown from "@/components/common/DeadlineCountdown";
import useNow from "@/hooks/useNow";
import Link from "next/link";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import TeacherReopenRequests from "@/components/assignments/TeacherReopenRequests";
import TeacherSidebar from "@/components/teacher/TeacherSidebar";
import TeacherTopbar from "@/components/teacher/TeacherTopbar";
import {formatAdminTime} from "@/utils/adminFormat";
import TeacherIcon from "@/components/teacher/TeacherIcon";
import "../dashboard/dashboard.css";
import "./assignments.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface TeacherUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface TeachingAssignment {
  teacher_assignment_id: number;
  subject_id: number;
  subject_name: string;
  section_id: number;
  section_name: string;
  classroom_name: string;
}

interface Assignment {
  id: number;
  title: string;
  instructions: string;
  due_date: string;
  due_time: string | null;
  deadline_at?: string;
  is_published: boolean;
  status?: string;
  created_at: string;
  assignment_id: number;
  subject_name: string;
  section_name: string;
  classroom_name: string;
  has_attachment: boolean;
  submission_count: number;
}

function formatAssignmentDate(value: string) {
  if (!value) return "No due date";

  const date = new Date(`${value}T00:00:00`);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function TeacherAssignmentsPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const [serverOffset, setServerOffset] = useState(0);
  const now = useNow() + serverOffset;

  const [teacher, setTeacher] = useState<TeacherUser>({});
  const [teachingAssignments, setTeachingAssignments] = useState<
    TeachingAssignment[]
  >([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);

  const [selectedTeachingAssignment, setSelectedTeachingAssignment] =
    useState("");

  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [isPublished, setIsPublished] = useState(false);

  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
const [editTitle, setEditTitle] = useState("");
const [editInstructions, setEditInstructions] = useState("");
const [editDueDate, setEditDueDate] = useState("");
const [editDueTime, setEditDueTime] = useState("");
const [editPublished, setEditPublished] = useState(true);
const [editAttachment, setEditAttachment] = useState<File | null>(null);

const [savingId, setSavingId] = useState<number | null>(null);
const [deletingId, setDeletingId] = useState<number | null>(null);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const token = localStorage.getItem("teacher_access_token");
    const savedTeacher = localStorage.getItem("teacher_user");

    if (!token) {
      router.replace("/teacher/login");
      return;
    }

    if (savedTeacher) {
      try {
        setTeacher(JSON.parse(savedTeacher));
      } catch {
        // Ignore invalid localStorage data
      }
    }

    loadPageData(token);
  }, [router]);

  const clearTeacherSession = () => {
    localStorage.removeItem("teacher_access_token");
    localStorage.removeItem("teacher_refresh_token");
    localStorage.removeItem("teacher_user");
  };

  const loadPageData = async (token: string) => {
    try {
      setLoading(true);
      setError("");

      const [setupResponse, assignmentsResponse] = await Promise.all([
        feedbackFetch(`${API_BASE}/api/assignments/teacher/setup/`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }, feedbackFormRef.current),

        feedbackFetch(`${API_BASE}/api/assignments/teacher/`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }, feedbackFormRef.current),
      ]);

      if (
        setupResponse.status === 401 ||
        assignmentsResponse.status === 401
      ) {
        clearTeacherSession();
        router.replace("/teacher/login");
        return;
      }

      const setupResult = await setupResponse.json();
      const assignmentsResult = await assignmentsResponse.json();

      if (!setupResponse.ok) {
        throw new Error(
          setupResult.detail || "Unable to load teaching assignments."
        );
      }

      if (!assignmentsResponse.ok) {
        throw new Error(
          assignmentsResult.detail || "Unable to load assignments."
        );
      }

      setTeachingAssignments(setupResult.assignments || []);
      setAssignments(assignmentsResult.assignments || []);
      if (assignmentsResult.server_now) setServerOffset(Date.parse(assignmentsResult.server_now) - Date.now());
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

  const resetForm = () => {
    setSelectedTeachingAssignment("");
    setTitle("");
    setInstructions("");
    setDueDate("");
    setDueTime("");
    setAttachment(null);
    setIsPublished(false);

    const fileInput = document.getElementById(
      "assignment-attachment"
    ) as HTMLInputElement | null;

    if (fileInput) {
      fileInput.value = "";
    }
  };

  const handleCreateAssignment = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    const token = localStorage.getItem("teacher_access_token");

    if (!token) {
      router.replace("/teacher/login");
      return;
    }

    if (!selectedTeachingAssignment) {
      setError("Please select a class and subject.");
      return;
    }

    if (!title.trim()) {
      setError("Assignment title is required.");
      return;
    }

    if (!dueDate) {
      setError("Due date is required.");
      return;
    }

    if (attachment && attachment.size > 20 * 1024 * 1024) { setError("Assignment attachment must be 20 MB or smaller."); return; }
    try {
      setCreating(true);
      setMessage("");
      setError("");

      const formData = new FormData();

      formData.append(
        "teacher_assignment_id",
        selectedTeachingAssignment
      );

      formData.append("title", title.trim());
      formData.append("instructions", instructions.trim());
      formData.append("due_date", dueDate);

      if (dueTime) {
        formData.append("due_time", dueTime);
      }

      formData.append(
        "is_published",
        isPublished ? "true" : "false"
      );

      if (attachment) {
        formData.append("attachment", attachment);
      }

      const response = await feedbackFetch(
        `${API_BASE}/api/assignments/teacher/create/`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        }, feedbackFormRef.current
      );

      if (response.status === 401) {
        clearTeacherSession();
        router.replace("/teacher/login");
        return;
      }

      const contentType = response.headers.get("content-type");

      let result: any = null;

      if (contentType?.includes("application/json")) {
        result = await response.json();
      } else {
        const text = await response.text();

        console.error("Assignment API returned HTML:", text);

        throw new Error(
          `Server error (${response.status}). Check the Django terminal.`
        );
      }

      if (!response.ok) {
        throw new Error(
          result?.detail || "Unable to create assignment."
        );
      }

      setMessage("Assignment created successfully.");

      resetForm();

      await loadPageData(token);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create assignment."
      );
    } finally {
      setCreating(false);
    }
  };
  const startEditing = (assignment: Assignment) => {
  setEditingId(assignment.id);
  setEditTitle(assignment.title);
  setEditInstructions(assignment.instructions || "");
  setEditDueDate(assignment.due_date);
  setEditDueTime(
    assignment.due_time
      ? assignment.due_time.slice(0, 5)
      : ""
  );
  setEditPublished(assignment.is_published);
  setEditAttachment(null);

  setMessage("");
  setError("");
};

const cancelEditing = () => {
  setEditingId(null);
  setEditTitle("");
  setEditInstructions("");
  setEditDueDate("");
  setEditDueTime("");
  setEditPublished(true);
  setEditAttachment(null);
};

const handleUpdateAssignment = async (
  assignmentId: number
) => {
  const token = localStorage.getItem("teacher_access_token");

  if (!token) {
    router.replace("/teacher/login");
    return;
  }

  if (!editTitle.trim()) {
    setError("Assignment title is required.");
    return;
  }

  if (!editDueDate) {
    setError("Due date is required.");
    return;
  }

  try {
    setSavingId(assignmentId);
    setMessage("");
    setError("");

    const formData = new FormData();

    formData.append("title", editTitle.trim());
    formData.append(
      "instructions",
      editInstructions.trim()
    );
    formData.append("due_date", editDueDate);

    // Send even when blank so existing time can be removed.
    formData.append("due_time", editDueTime);

    formData.append(
      "is_published",
      editPublished ? "true" : "false"
    );

    if (editAttachment) {
      formData.append(
        "attachment",
        editAttachment
      );
    }

    const response = await feedbackFetch(
      `${API_BASE}/api/assignments/teacher/${assignmentId}/`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      }, feedbackFormRef.current
    );

    if (response.status === 401) {
      clearTeacherSession();
      router.replace("/teacher/login");
      return;
    }

    const contentType =
      response.headers.get("content-type");

    let result: any = null;

    if (contentType?.includes("application/json")) {
      result = await response.json();
    } else {
      const text = await response.text();

      console.error(
        "Assignment update API returned HTML:",
        text
      );

      throw new Error(
        `Server error (${response.status}). Check the Django terminal.`
      );
    }

    if (!response.ok) {
      throw new Error(
        result?.detail ||
          "Unable to update assignment."
      );
    }

    setMessage(
      "Assignment updated successfully."
    );

    cancelEditing();

    await loadPageData(token);
  } catch (err) {
    setError(
      err instanceof Error
        ? err.message
        : "Unable to update assignment."
    );
  } finally {
    setSavingId(null);
  }
};

const handleDeleteAssignment = async (
  assignment: Assignment
) => {
  const confirmed = window.confirm(
    `Delete "${assignment.title}"? This action cannot be undone.`
  );

  if (!confirmed) {
    return;
  }

  const token = localStorage.getItem(
    "teacher_access_token"
  );

  if (!token) {
    router.replace("/teacher/login");
    return;
  }

  try {
    setDeletingId(assignment.id);
    setMessage("");
    setError("");

    const response = await feedbackFetch(
      `${API_BASE}/api/assignments/teacher/${assignment.id}/`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }, feedbackFormRef.current
    );

    if (response.status === 401) {
      clearTeacherSession();
      router.replace("/teacher/login");
      return;
    }

    const contentType =
      response.headers.get("content-type");

    let result: any = null;

    if (contentType?.includes("application/json")) {
      result = await response.json();
    } else {
      const text = await response.text();

      console.error(
        "Assignment delete API returned HTML:",
        text
      );

      throw new Error(
        `Server error (${response.status}). Check the Django terminal.`
      );
    }

    if (!response.ok) {
      throw new Error(
        result?.detail ||
          "Unable to delete assignment."
      );
    }

    if (editingId === assignment.id) {
      cancelEditing();
    }

    setMessage(
      "Assignment deleted successfully."
    );

    await loadPageData(token);
  } catch (err) {
    setError(
      err instanceof Error
        ? err.message
        : "Unable to delete assignment."
    );
  } finally {
    setDeletingId(null);
  }
};

  return (
    <div className="teacher-dashboard teacher-management-refresh tm-assignments">
      <TeacherSidebar />

      <main className="teacher-dashboard-main">
        <TeacherTopbar
          name={teacher.name || teacher.username || "Teacher"}
          organization={teacher.organization || ""}
        />

        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <div className="mb-4">
              <h2 className="fw-bold mb-1">Assignments</h2>

              <p className="text-muted mb-0">
                Create and manage assignments for your students.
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

            <TeacherReopenRequests />

            {/* CREATE ASSIGNMENT */}
            <div className="card border-0 shadow-sm mb-4">
              <div className="card-body p-4">
                <h5 className="tm-heading"><span className="tm-heading-icon"><AdminIcon name="assignments" size={17}/></span>Create Assignment</h5><p className="tm-help">Select a class, set a deadline and choose whether to publish immediately.</p>

                {!loading && teachingAssignments.length === 0 && <div className="alert alert-info">No classes assigned yet. Contact your college administrator for a teaching assignment. <Link href="/teacher/classes">My Classes</Link></div>}
                <form className="tm-assignment-form" ref={feedbackFormRef} onSubmit={handleCreateAssignment}>
                  <fieldset disabled={loading || creating || teachingAssignments.length === 0}>
                  <div className="row g-3">
                    <div className="col-lg-6">
                      <label className="form-label">
                        Class / Subject
                      </label>

                      <select
                        className="form-select"
                        value={selectedTeachingAssignment}
                        onChange={(e) =>
                          setSelectedTeachingAssignment(
                            e.target.value
                          )
                        }
                        required
                      >
                        <option value="">
                          Select Class and Subject
                        </option>

                        {teachingAssignments.map((item) => (
                          <option
                            key={item.teacher_assignment_id}
                            value={item.teacher_assignment_id}
                          >
                            {item.classroom_name} -{" "}
                            {item.section_name} -{" "}
                            {item.subject_name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-lg-6">
                      <label className="form-label">
                        Assignment Title
                      </label>

                      <input
                        type="text"
                        className="form-control"
                        value={title}
                        onChange={(e) =>
                          setTitle(e.target.value)
                        }
                        placeholder="Enter assignment title"
                        required
                      />
                    </div>

                    <div className="col-12">
                      <label className="form-label">
                        Instructions
                      </label>

                      <textarea
                        className="form-control"
                        rows={4}
                        value={instructions}
                        onChange={(e) =>
                          setInstructions(e.target.value)
                        }
                        placeholder="Enter assignment instructions..."
                      />
                    </div>

                    <div className="col-md-6 col-lg-3">
                      <label className="form-label">
                        Due Date
                      </label>

                      <input
                        type="date"
                        className="form-control"
                        value={dueDate}
                        onChange={(e) =>
                          setDueDate(e.target.value)
                        }
                        required
                      />
                    </div>

                    <div className="col-md-6 col-lg-3">
                      <label className="form-label">
                        Due Time
                      </label>

                      <input
                        type="time"
                        className="form-control"
                        value={dueTime}
                        onChange={(e) =>
                          setDueTime(e.target.value)
                        }
                      />
                    </div>

                    <div className="col-lg-6">
                      <label className="form-label">
                        Attachment
                      </label>

                      <input
                        id="assignment-attachment"
                        type="file"
                        accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.jpg,.jpeg,.png,.webp,.zip"
                        className="form-control"
                        onChange={(e) =>
                          setAttachment(
                            e.target.files?.[0] || null
                          )
                        }
                      />

                      <small className="text-muted">
                        Optional: PDF, Office documents, TXT, CSV, JPG, PNG, WEBP or ZIP. Maximum 20 MB.
                      </small>
                    </div>

                    <div className="col-12">
                      <div className="form-check form-switch tm-publish-switch">
                        <input
                          id="publish-assignment"
                          type="checkbox"
                          className="form-check-input"
                          checked={isPublished}
                          onChange={(e) =>
                            setIsPublished(e.target.checked)
                          }
                        />

                        <label
                          htmlFor="publish-assignment"
                          className="form-check-label"
                        >
                          Publish Immediately
                        </label>
                      </div>
                    </div>

                    <div className="col-12 tm-action-footer">
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={creating || loading || teachingAssignments.length === 0}
                      >
                        {creating
                          ? "Creating..."
                          : "Create Assignment"}
                      </button>
                    </div>
                  </div>
                  </fieldset>
                </form>
              </div>
            </div>

            {/* MY ASSIGNMENTS */}
            <section className="teacher-assignments-panel">
              <div className="teacher-assignments-panel-header">
                <div>
                  <span className="teacher-assignments-kicker">
                    ASSIGNMENT LIBRARY
                  </span>
                  <h5 className="tm-heading"><span className="tm-heading-icon"><AdminIcon name="assignments" size={17}/></span>My Assignments</h5>
                  <p>
                    Review published work, submissions and drafts from one place.
                  </p>
                </div>

                
              </div>

              <div className="tm-assignment-metrics"><ManagementSummary items={[
                {label:"Total",value:loading?"—":assignments.length,icon:"assignments",tone:"blue"},
                {label:"Published",value:loading?"—":assignments.filter(item=>(item.status ?? (item.is_published?"published":"draft"))==="published").length,icon:"status",tone:"green"},
                {label:"Drafts",value:loading?"—":assignments.filter(item=>!item.is_published && item.status!=="closed" && item.status!=="overdue" && item.status!=="expired").length,icon:"documents",tone:"slate"},
                {label:"Expired",value:loading?"—":assignments.filter(item=>item.status==="overdue"||item.status==="expired").length,icon:"pending",tone:"red"},
                {label:"Closed",value:loading?"—":assignments.filter(item=>item.status==="closed").length,icon:"status",tone:"slate"},
              ]}/></div>
              {loading ? (
                <div className="teacher-assignment-empty">
                  Loading assignments...
                </div>
              ) : assignments.length === 0 ? (
                <div className="teacher-assignment-empty">
                  <span className="teacher-assignment-empty-icon">
                    <TeacherIcon name="assignments" size={24} />
                  </span>
                  <h6>No Assignments Yet</h6>
                  <p>{teachingAssignments.length ? "Create your first assignment using the form above." : "No classes assigned yet. Contact your college administrator."}</p>
                </div>
              ) : (
                <div className="teacher-assignment-list">
                  {assignments.map((assignment) => (
                    <article
                      className="teacher-assignment-card"
                      key={assignment.id}
                    >
                      <div className="teacher-assignment-card-main">
                        <div className="teacher-assignment-title-wrap">
                          <span className="teacher-assignment-icon">
                            <TeacherIcon name="assignments" size={20} />
                          </span>

                          <div className="teacher-assignment-title-content">
                            <div className="teacher-assignment-title-row">
                              <h6>{assignment.title}</h6>
                              <span
                                className={
                                  `teacher-assignment-status ${assignment.status==="closed"?"closed":assignment.status==="overdue"||assignment.status==="expired"?"expired":assignment.is_published?"published":"draft"}`
                                }
                              >
                                {assignment.status === "closed" ? "Closed" : (assignment.status === "overdue" || assignment.status === "expired") ? "Expired" : assignment.is_published ? "Published" : "Draft"}
                              </span>
                            </div>

                            <div className="teacher-assignment-context">
                              <span>{assignment.classroom_name}</span>
                              <span>{assignment.section_name}</span>
                              <span>{assignment.subject_name}</span>
                            </div>
                          </div>
                        </div>

                        {assignment.instructions && (
                          <p className="teacher-assignment-instructions">
                            {assignment.instructions}
                          </p>
                        )}

                        <div className="teacher-assignment-meta-grid">
                          <div className="teacher-assignment-meta">
                            <span className="teacher-assignment-meta-icon">
                              <TeacherIcon name="calendar" size={17} />
                            </span>
                            <div>
                              <small>Due date</small>
                              <strong>
                                {formatAssignmentDate(assignment.due_date)}
                              </strong>
                            </div>
                          </div>

                          <div className="teacher-assignment-meta">
                            <span className="teacher-assignment-meta-icon">
                              <TeacherIcon name="clock" size={17} />
                            </span>
                            <div>
                              <small>Due time</small>
                              <strong>
                                {assignment.due_time
                                  ? formatAdminTime(assignment.due_time)
                                  : "End of day"}
                              </strong>
                              {assignment.is_published && assignment.status !== "closed" && <DeadlineCountdown deadline={assignment.deadline_at} now={now} label="Original deadline in"/>}
                            </div>
                          </div>

                          <div className="teacher-assignment-meta">
                            <span className="teacher-assignment-meta-icon">
                              <TeacherIcon name="students" size={17} />
                            </span>
                            <div>
                              <small>Submissions</small>
                              <strong>
                                {assignment.submission_count} received
                              </strong>
                            </div>
                          </div>

                          <div className="teacher-assignment-meta">
                            <span className="teacher-assignment-meta-icon">
                              <TeacherIcon name="documents" size={17} />
                            </span>
                            <div>
                              <small>Attachment</small>
                              <strong>
                                {assignment.has_attachment
                                  ? "File attached"
                                  : "No attachment"}
                              </strong>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="teacher-assignment-card-actions">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() =>
                            router.push(
                              `/teacher/assignments/${assignment.id}/submissions`
                            )
                          }
                        >
                          View Submissions
                        </button>

                        <button
                          type="button"
                          className="btn btn-outline-secondary btn-sm"
                          onClick={() => startEditing(assignment)}
                          disabled={deletingId === assignment.id}
                        >
                          Edit
                        </button>

                        <button
                          type="button"
                          className="btn btn-outline-danger btn-sm"
                          onClick={() =>
                            handleDeleteAssignment(assignment)
                          }
                          disabled={
                            deletingId === assignment.id ||
                            savingId === assignment.id
                          }
                        >
                          {deletingId === assignment.id
                            ? "Deleting..."
                            : "Delete"}
                        </button>
                      </div>

                      {editingId === assignment.id && (
                        <div className="teacher-assignment-edit">
                          <div className="teacher-assignment-edit-heading">
                            <span>EDIT ASSIGNMENT</span>
                            <h6 className="tm-heading"><span className="tm-heading-icon"><AdminIcon name="edit" size={17}/></span>Update Assignment Details</h6>
                          </div>

                          <div className="row g-3">
                            <div className="col-12">
                              <label className="form-label">
                                Assignment Title
                              </label>
                              <input
                                type="text"
                                className="form-control"
                                value={editTitle}
                                onChange={(e) =>
                                  setEditTitle(e.target.value)
                                }
                              />
                            </div>

                            <div className="col-12">
                              <label className="form-label">
                                Instructions
                              </label>
                              <textarea
                                className="form-control"
                                rows={3}
                                value={editInstructions}
                                onChange={(e) =>
                                  setEditInstructions(e.target.value)
                                }
                              />
                            </div>

                            <div className="col-md-6">
                              <label className="form-label">
                                Due Date
                              </label>
                              <input
                                type="date"
                                className="form-control"
                                value={editDueDate}
                                onChange={(e) =>
                                  setEditDueDate(e.target.value)
                                }
                              />
                            </div>

                            <div className="col-md-6">
                              <label className="form-label">
                                Due Time
                              </label>
                              <input
                                type="time"
                                className="form-control"
                                value={editDueTime}
                                onChange={(e) =>
                                  setEditDueTime(e.target.value)
                                }
                              />
                            </div>

                            <div className="col-12">
                              <label className="form-label">
                                Replace Attachment
                              </label>
                              <input
                                type="file"
                                accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.jpg,.jpeg,.png,.webp,.zip"
                                className="form-control"
                                onChange={(e) =>
                                  setEditAttachment(
                                    e.target.files?.[0] || null
                                  )
                                }
                              />
                              <small className="text-muted">
                                Leave empty to keep the current attachment. Maximum 20 MB.
                              </small>
                            </div>

                            <div className="col-12">
                              <div className="form-check form-switch tm-publish-switch">
                                <input
                                  id={`edit-published-${assignment.id}`}
                                  type="checkbox"
                                  className="form-check-input"
                                  checked={editPublished}
                                  onChange={(e) =>
                                    setEditPublished(e.target.checked)
                                  }
                                />
                                <label
                                  htmlFor={`edit-published-${assignment.id}`}
                                  className="form-check-label"
                                >
                                  Published
                                </label>
                              </div>
                            </div>

                            <div className="col-12">
                              <div className="tm-action-footer d-flex gap-2 flex-wrap">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={
                                    savingId === assignment.id ||
                                    !editTitle.trim() ||
                                    !editDueDate
                                  }
                                  onClick={() =>
                                    handleUpdateAssignment(assignment.id)
                                  }
                                >
                                  {savingId === assignment.id
                                    ? "Saving..."
                                    : "Save Changes"}
                                </button>

                                <button
                                  type="button"
                                  className="btn btn-outline-secondary btn-sm"
                                  onClick={cancelEditing}
                                  disabled={savingId === assignment.id}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>

          </div>
        </div>
      </main>
    </div>
  );
}
