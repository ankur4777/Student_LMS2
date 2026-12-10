"use client";
import { formatUiLabel } from "@/utils/uiLabel";

import { formatAdminDate, formatAdminTime as formatTime } from "@/utils/adminFormat";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";

import "../../../teacher/dashboard/dashboard.css";
import "../../detail-pages.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface Assignment {
  id: number;
  title: string;
  instructions: string;
  has_attachment: boolean;
  attachment_filename: string;
  teacher_id: number;
  teacher_name: string;
  subject_id: number;
  subject_name: string;
  class_id: number;
  classroom_name: string;
  section_id: number;
  section_name: string;
  academic_session_id: number;
  academic_session_name: string;
  due_date: string;
  due_time: string | null;
  status: string;
  total_eligible_students: number;
  submission_count: number;
  graded_count: number;
}

interface Summary {
  total_students: number;
  submitted: number;
  not_submitted: number;
  graded: number;
}

interface StudentSubmission {
  student_profile_id: number;
  student_user_id: number;
  enrollment_id: number;
  student_name: string;
  username: string;
  roll_number: string;
  status: string;
  submitted_at: string | null;
  marks_obtained: string | null;
  feedback: string;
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
  if (statusValue === "graded") {
    return "badge bg-success";
  }
  if (statusValue === "submitted") {
    return "badge bg-success";
  }
  if (statusValue === "late") {
    return "badge bg-warning text-dark";
  }
  return "badge bg-secondary";
}

export default function CollegeAdminAssignmentDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [students, setStudents] = useState<StudentSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState<"pdf" | "attachment" | null>(null);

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

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (response.status === 401) {
      clearSession();
      router.replace("/college-admin/login");
      throw new Error("Unauthorized");
    }

    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.detail || "Unable to load assignment.");
    }
    return result;
  }, [clearSession, router]);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        const result = await fetchJson(
          `${API_BASE}/api/assignments/college-admin/${params.id}/`
        );
        if (isMounted) {
          setAssignment(result.assignment);
          setSummary(result.summary);
          setStudents(result.students || []);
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

  const downloadAssignment = async (kind: "pdf" | "attachment") => {
    if (!assignment || downloading) return;
    const token = localStorage.getItem("college_admin_access_token");
    if (!token) { router.replace("/college-admin/login"); return; }
    setDownloading(kind);
    setError("");
    try {
      const endpoint = kind === "pdf" ? "download" : "attachment";
      const response = await fetch(`${API_BASE}/api/assignments/college-admin/${assignment.id}/${endpoint}/`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        clearSession();
        router.replace("/college-admin/login");
        return;
      }
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.detail || "Unable to download assignment.");
      }
      const fileUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = fileUrl;
      link.download = kind === "pdf" ? `assignment-${assignment.id}.pdf` : assignment.attachment_filename || `assignment-${assignment.id}-attachment`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(fileUrl), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to download assignment.");
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="teacher-dashboard college-detail-redesign detail-assignments">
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
                <h2 className="fw-bold mb-1 college-detail-title">Assignment Details</h2>
                <p className="text-muted mb-0">
                  View assignment instructions, download files and monitor submissions.
                </p>
              </div>
              <Link
                className="btn btn-outline-secondary"
                href="/college-admin/assignments"
              >
                Back
              </Link>
            </div>

            {error && <div className="alert alert-danger" role="alert">{error}</div>}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading assignment...
                </div>
              </div>
            ) : assignment ? (
              <>
                <div className="row g-3 mb-4">
                  <div className="col-12">
                    <div className="card border-0 shadow-sm h-100">
                      <div className="card-body">
                        <h5 className="fw-bold college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="assignments" size={17}/></span><span>Assignment Information</span></h5>
                        <div className="fw-semibold">{assignment.title}</div>
                        <div className="mt-2" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                          {assignment.instructions || "No additional instructions provided."}
                        </div>
                        <div className="mt-3">
                          Due: {formatAdminDate(assignment.due_date)}{" "}
                          {formatTime(assignment.due_time)}
                        </div>
                        <span className="badge bg-info text-dark mt-2">
                          {formatUiLabel(assignment.status)}
                        </span>
                        <div className="mt-3 pt-3 border-top">
                          {assignment.has_attachment ? (
                            <div className="mb-2" style={{ overflowWrap: "anywhere" }}>
                              <strong>Attached assignment:</strong> {assignment.attachment_filename || "Attached file"}
                            </div>
                          ) : <p className="text-muted mb-2">No file attached. You can download the assignment instructions as a PDF.</p>}
                          <div className="d-flex gap-2 flex-wrap">
                            <button type="button" className="btn btn-primary btn-sm" disabled={downloading !== null} onClick={() => downloadAssignment("pdf")}>
                              {downloading === "pdf" ? "Downloading..." : "Download Assignment PDF"}
                            </button>
                            {assignment.has_attachment && (
                              <button type="button" className="btn btn-outline-primary btn-sm" disabled={downloading !== null} onClick={() => downloadAssignment("attachment")}>
                                {downloading === "attachment" ? "Downloading..." : "Download Attached File"}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="col-lg-6">
                    <div className="card border-0 shadow-sm h-100">
                      <div className="card-body">
                        <h5 className="fw-bold college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="classes" size={17}/></span><span>Academic Information</span></h5>
                        <div>
                          Subject:{" "}
                          <Link
                            className="lms-entity-link"
                            href={`/college-admin/subjects/${assignment.subject_id}/edit`}
                          >
                            {assignment.subject_name}
                          </Link>
                        </div>
                        <div>
                          Class / Section:{" "}
                          <Link
                            className="lms-entity-link"
                            href={`/college-admin/classes/${assignment.class_id}/edit`}
                          >
                            {assignment.classroom_name}
                          </Link>{" "}
                          /{" "}
                          <Link
                            className="lms-entity-link lms-entity-link-muted"
                            href={`/college-admin/classes/${assignment.class_id}/edit`}
                          >
                            {assignment.section_name}
                          </Link>
                        </div>
                        <div>
                          Session:{" "}
                          <Link
                            className="lms-entity-link"
                            href={`/college-admin/academic-sessions/${assignment.academic_session_id}/edit`}
                          >
                            {assignment.academic_session_name || "-"}
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="col-lg-6">
                    <div className="card border-0 shadow-sm h-100">
                      <div className="card-body">
                        <h5 className="fw-bold college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="teachers" size={17}/></span><span>Teacher Information</span></h5>
                        <div>
                          <Link
                            className="lms-entity-link"
                            href={`/college-admin/teachers/${assignment.teacher_id}`}
                          >
                            {assignment.teacher_name}
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="row g-3 mb-4">
                  {[
                    ["Eligible Students", summary?.total_students ?? 0],
                    ["Submitted", summary?.submitted ?? 0],
                    ["Pending", summary?.not_submitted ?? 0],
                    ["Graded", summary?.graded ?? 0],
                  ].map(([label, value]) => (
                    <div key={label} className="col-xl-3 col-md-6">
                      <div className="card border-0 shadow-sm h-100">
                        <div className="card-body">
                          <div className="text-muted small">{label}</div>
                          <div className="fs-4 fw-bold">{value}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="card border-0 shadow-sm">
                  <div className="card-body">
                    <h5 className="fw-bold mb-3 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="documents" size={17}/></span><span>Student Submissions</span></h5>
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
                              <th scope="col">Status</th>
                              <th scope="col">Submitted At</th>
                              <th scope="col">Marks</th>
                              <th scope="col">Feedback</th>
                            </tr>
                          </thead>
                          <tbody>
                            {students.map((student) => (
                              <tr key={student.student_profile_id}>
                                <td>
                                  <Link
                                    className="lms-entity-link"
                                    href={`/college-admin/students/${student.student_user_id}`}
                                  >
                                    {student.student_name}
                                  </Link>
                                </td>
                                <td>
                                  <Link
                                    className="lms-entity-link lms-entity-link-muted"
                                    href={`/college-admin/students/${student.student_user_id}`}
                                  >
                                    {student.username}
                                  </Link>
                                </td>
                                <td>
                                  {student.roll_number ? (
                                    <Link
                                      className="lms-entity-link"
                                      href={`/college-admin/enrollments/${student.enrollment_id}/edit`}
                                    >
                                      {student.roll_number}
                                    </Link>
                                  ) : "-"}
                                </td>
                                <td>
                                  <span className={statusClass(student.status)}>
                                    {formatUiLabel(student.status)}
                                  </span>
                                </td>
                                <td>{student.submitted_at || "-"}</td>
                                <td>{student.marks_obtained ?? "-"}</td>
                                <td>{student.feedback || "-"}</td>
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
                  Assignment not found.
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
