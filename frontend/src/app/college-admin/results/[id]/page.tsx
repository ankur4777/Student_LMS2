"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";
import { formatUiLabel } from "@/utils/uiLabel";

import { formatAdminDate } from "@/utils/adminFormat";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import ManagementSummary from "@/components/college-admin/ManagementSummary";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";

import "../../../teacher/dashboard/dashboard.css";
import "../../detail-pages.css";
import "../../manage-pages.css";
import "./result-detail.css";

const API_BASE = getApiBaseUrl();

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface Exam {
  id: number;
  name: string;
  exam_date: string;
  status: string;
  metadata_state?: string;
  subject_names: string;
  teacher_names: string;
  classroom_name: string;
  section_name: string;
  academic_session_name: string;
}

interface Summary {
  eligible_students: number;
  results_entered: number;
  pending_students: number;
  status: string;
}

interface StudentResult {
  student_profile_id: number;
  student_name: string;
  username: string;
  roll_number: string;
  marks_obtained: number | null;
  maximum_marks: number | null;
  percentage: number | null;
  status: string;
  remarks: string;
}

function getSavedAdmin() {
  if (typeof window === "undefined") {
    return {};
  }
  const saved = localStorage.getItem("college_admin_user");
  if (!saved) {
    return {};
  }
  try {
    return JSON.parse(saved);
  } catch {
    return {};
  }
}

function statusClass(statusValue: string) {
  if (statusValue === "published" || statusValue === "entered") {
    return "badge bg-success";
  }
  if (statusValue === "pending" || statusValue === "unpublished") return "badge bg-warning text-dark";
  return "badge bg-secondary";
}

function displayValue(value: number | string | null) {
  return value === null || value === "" ? "-" : value;
}

export default function CollegeAdminResultDetailPage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [exam, setExam] = useState<Exam | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [students, setStudents] = useState<StudentResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [metadataAssignments, setMetadataAssignments] = useState<{ id: number; subject: string; teacher: string }[]>([]);
  const [metadataAssignmentId, setMetadataAssignmentId] = useState("");

  const clearSession = useCallback(() => {
    localStorage.removeItem("college_admin_access_token");
    localStorage.removeItem("college_admin_refresh_token");
    localStorage.removeItem("college_admin_user");
  }, []);

  const fetchJson = useCallback(async (url: string) => {
    const token = localStorage.getItem("college_admin_access_token");
    if (!token) {
      router.replace("/college-admin/login");
      throw new Error("Unauthorized");
    }

    const response = await feedbackFetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }, feedbackScopeRef.current);

    if (response.status === 401) {
      clearSession();
      router.replace("/college-admin/login");
      throw new Error("Unauthorized");
    }

    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.detail || "Unable to load result.");
    }
    return result;
  }, [clearSession, router]);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        const result = await fetchJson(
          `${API_BASE}/api/results/college-admin/${params.id}/`
        );
        if (isMounted) {
          setExam(result.exam);
          setSummary(result.summary);
          setStudents(result.students || []);
          setMetadataAssignments(result.metadata_assignments || []);
        }
      } catch (err) {
        if (
          isMounted &&
          err instanceof Error &&
          err.message !== "Unauthorized"
        ) {
          setError(err.message);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      isMounted = false;
    };
  }, [fetchJson, params.id]);

  const updateExam = async (action: "publish" | "unpublish" | "delete") => {
    if (!exam || saving) return;
    const isDelete = action === "delete";
    if (!window.confirm(isDelete
      ? "Delete this unused draft exam? Exams with historical results or questions cannot be deleted."
      : `${action === "publish" ? "Publish" : "Unpublish"} results for ${exam.name}?`)) return;
    const token = localStorage.getItem("college_admin_access_token");
    if (!token) { router.replace("/college-admin/login"); return; }
    setSaving(true);
    setError("");
    try {
      const response = await feedbackFetch(`${API_BASE}/api/results/college-admin/${exam.id}/`, {
        method: isDelete ? "DELETE" : "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        ...(!isDelete ? { body: JSON.stringify({ is_published: action === "publish" }) } : {}),
      }, feedbackScopeRef.current);
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || "Unable to update the exam.");
      if (isDelete) { router.push("/college-admin/results"); return; }
      const fresh = await fetchJson(`${API_BASE}/api/results/college-admin/${exam.id}/`);
      setExam(fresh.exam);
      setSummary(fresh.summary);
      setStudents(fresh.students || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update exam.");
    } finally { setSaving(false); }
  };

  const repairMetadata = async () => {
    if (!exam || !metadataAssignmentId || saving) return;
    const token = localStorage.getItem("college_admin_access_token");
    if (!token) { router.replace("/college-admin/login"); return; }
    setSaving(true);
    setError("");
    try {
      const response = await feedbackFetch(`${API_BASE}/api/results/college-admin/${exam.id}/`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ teacher_assignment_id: Number(metadataAssignmentId) }),
      }, feedbackScopeRef.current);
      if (response.status === 401) { clearSession(); router.replace("/college-admin/login"); return; }
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || "Unable to repair metadata.");
      const fresh = await fetchJson(`${API_BASE}/api/results/college-admin/${exam.id}/`);
      setExam(fresh.exam);
      setSummary(fresh.summary);
      setStudents(fresh.students || []);
      setMetadataAssignments(fresh.metadata_assignments || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to repair metadata.");
    } finally { setSaving(false); }
  };

  const publishBlockReason = exam && exam.status !== "published"
    ? exam.metadata_state === "review_required" ? "Review the exam subject and teacher before publishing."
      : !summary ? "Wait for the result summary to load."
      : summary.eligible_students === 0 ? "No eligible students are available for this exam."
      : summary.pending_students !== 0 ? "All eligible students must have marks entered before publishing."
      : ""
    : "";
  const enteredPercent = summary && summary.eligible_students > 0
    ? Math.max(0, Math.min(100, summary.results_entered / summary.eligible_students * 100))
    : 0;

  return (
    <div ref={feedbackScopeRef} className="teacher-dashboard college-detail-redesign college-manage-redesign detail-results">
      <CollegeAdminSidebar />
      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={admin.organization || ""}
        />
        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap mb-4 college-detail-page-heading">
              <div>
                <h2 className="fw-bold mb-1 college-detail-title">Result Detail</h2>
                <p className="text-muted mb-0">
                  Review results, publish completed marks, or remove unused drafts.
                </p>
              </div>
              <div className="d-flex gap-2 flex-wrap result-detail-actions">
                <Link className="btn btn-outline-secondary" href="/college-admin/results"><AdminIcon name="back" size={16}/> Back</Link>
                {exam && (
                  <>
                    <button type="button" className={exam.status === "published" ? "btn btn-outline-primary" : "btn btn-primary"} disabled={saving || (exam.status !== "published" && (exam.metadata_state === "review_required" || summary?.pending_students !== 0 || summary?.eligible_students === 0))} onClick={() => void updateExam(exam.status === "published" ? "unpublish" : "publish")}>
                      <AdminIcon name="status" size={16}/> {exam.status === "published" ? "Unpublish" : "Publish Results"}
                    </button>
                    {exam.status !== "published" && (
                      <button type="button" className="btn btn-outline-danger" disabled={saving} onClick={() => void updateExam("delete")}>Delete Unused Draft</button>
                    )}
                  </>
                )}
              </div>
            </div>

            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            {!loading && publishBlockReason && <div className="result-publish-note" role="status"><AdminIcon name="pending" size={17}/><span>{publishBlockReason}</span></div>}
            {exam?.metadata_state === "review_required" && exam.status !== "published" && <section className="card border-0 shadow-sm mb-4"><div className="card-body">
              <h5 className="college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="edit" size={17}/></span><span>Repair Exam Subject and Teacher</span></h5>
              <p className="text-muted">Choose the responsible teacher assignment for this section. Existing marks and online exam attempts cannot be reassigned here.</p>
              <label htmlFor="exam-metadata-assignment" className="form-label">Subject and Teacher</label>
              <select name="teacher_assignment_id" id="exam-metadata-assignment" className="form-select mb-3" value={metadataAssignmentId} onChange={e => setMetadataAssignmentId(e.target.value)} disabled={saving}>
                <option value="">Select Assignment</option>
                {metadataAssignments.map(item => <option key={item.id} value={item.id}>{item.subject} — {item.teacher}</option>)}
              </select>
              {!metadataAssignments.length && <p className="text-warning">Assign a teacher to this section before repairing the exam.</p>}
              <button type="button" className="btn btn-primary" disabled={saving || !metadataAssignmentId} onClick={() => void repairMetadata()}>Save Exam Metadata</button>
            </div></section>}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading result...
                </div>
              </div>
            ) : exam ? (
              <>
                {exam.metadata_state === "review_required" && <div className="alert alert-warning">The subject or responsible teacher is missing or inconsistent. Review the original records before publishing. Use the repair controls for unused drafts; exams with historical marks require a separate review.</div>}
                <div className="result-information-grid">
                  <section className="card border-0 shadow-sm h-100">
                    <div className="card-body">
                      <h5 className="fw-bold college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="results" size={17}/></span><span>Exam Information</span></h5>
                      <dl className="result-information-list">
                        <div><dt>Exam Title</dt><dd>{exam.name}</dd></div>
                        <div><dt>Exam Date</dt><dd>{formatAdminDate(exam.exam_date)}</dd></div>
                        <div><dt>Status</dt><dd><span className={statusClass(exam.status)}>{formatUiLabel(exam.status)}</span></dd></div>
                      </dl>
                    </div>
                  </section>
                  <section className="card border-0 shadow-sm h-100">
                    <div className="card-body">
                      <h5 className="fw-bold college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="classes" size={17}/></span><span>Academic Information</span></h5>
                      <dl className="result-information-list">
                        <div><dt>Subject</dt><dd>{exam.subject_names || "Needs review"}</dd></div>
                        <div><dt>Class / Section</dt><dd>{exam.classroom_name || "—"} / {exam.section_name || "—"}</dd></div>
                        <div><dt>Academic Session</dt><dd>{exam.academic_session_name || "—"}</dd></div>
                      </dl>
                    </div>
                  </section>
                  <section className="card border-0 shadow-sm h-100">
                    <div className="card-body">
                      <h5 className="fw-bold college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="teachers" size={17}/></span><span>Teacher Information</span></h5>
                      <dl className="result-information-list">
                        <div><dt>Responsible Teacher</dt><dd>{exam.teacher_names || "Needs review"}</dd></div>
                      </dl>
                    </div>
                  </section>
                </div>

                <ManagementSummary items={[
                  {label:"Eligible Students",value:summary?.eligible_students ?? "—",icon:"students",tone:"blue"},
                  {label:"Results Entered",value:summary?.results_entered ?? "—",icon:"status",tone:summary && summary.results_entered>0?"green":"slate"},
                  {label:"Pending",value:summary?.pending_students ?? "—",icon:"pending",tone:summary && summary.pending_students>0?"amber":"slate"},
                  {label:"Status",value:formatUiLabel(summary?.status || exam.status) || "—",icon:"results",tone:exam.status==="published"?"green":"amber"},
                ]}/>
                {summary && summary.eligible_students > 0 && <section className="result-entry-progress" aria-label="Result entry progress">
                  <div className="result-entry-progress-label"><strong>Marks Entry Progress</strong><span>{summary.results_entered} of {summary.eligible_students} students · {Math.round(enteredPercent)}%</span></div>
                  <div className="result-entry-track" role="progressbar" aria-label="Marks entry completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(enteredPercent)}><div className={enteredPercent===100?"complete":""} style={{width:`${enteredPercent}%`}}/></div>
                </section>}

                <div className="card border-0 shadow-sm">
                  <div className="card-body">
                    <div className="result-table-heading"><h5 className="fw-bold mb-0 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="results" size={17}/></span><span>Student Results</span></h5><span className="result-table-count">{students.length} student{students.length===1?"":"s"}</span></div>
                    {students.length === 0 ? (
                      <div className="text-muted py-4 text-center">
                        No eligible students found.
                      </div>
                    ) : (
                      <div className="table-responsive">
                        <table className="table align-middle mb-0 college-detail-table">
                          <thead>
                            <tr>
                              <th scope="col">Student</th>
                              <th scope="col">Username</th>
                              <th scope="col">Roll No.</th>
                              <th scope="col">Marks</th>
                              <th scope="col">Total Marks</th>
                              <th scope="col">Percentage</th>
                              <th scope="col">Status</th>
                              <th scope="col">Remarks</th>
                            </tr>
                          </thead>
                          <tbody>
                            {students.map((student) => (
                              <tr key={student.student_profile_id}>
                                <td className="fw-semibold">{student.student_name}</td>
                                <td>{student.username}</td>
                                <td>{student.roll_number || "-"}</td>
                                <td>{displayValue(student.marks_obtained)}</td>
                                <td>{displayValue(student.maximum_marks)}</td>
                                <td>
                                  {student.percentage === null
                                    ? "-"
                                    : `${student.percentage}%`}
                                </td>
                                <td>
                                  <span className={statusClass(student.status)}>
                                    {formatUiLabel(student.status)}
                                  </span>
                                </td>
                                <td>{student.remarks || "-"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Result not found.
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
