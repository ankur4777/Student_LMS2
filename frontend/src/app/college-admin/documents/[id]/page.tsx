"use client";
import { formatUiLabel } from "@/utils/uiLabel";

import { formatAdminDateTime } from "@/utils/adminFormat";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";

import "../../../teacher/dashboard/dashboard.css";
import "../../detail-pages.css";
import "./document-detail.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface DocumentItem {
  id: number;
  title: string;
  description: string;
  document_type: string;
  filename: string;
  file_type?: string;
  file_size_bytes?: number | null;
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
  status: string;
  created_at: string;
  updated_at: string;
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
  return statusValue === "published"
    ? "badge bg-success"
    : "badge bg-secondary";
}

export default function CollegeAdminDocumentDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [document, setDocument] = useState<DocumentItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  const clearSession = useCallback(() => {
    localStorage.removeItem("college_admin_access_token");
    localStorage.removeItem("college_admin_refresh_token");
    localStorage.removeItem("college_admin_user");
  }, []);

  const getToken = useCallback(() => {
    const token = localStorage.getItem("college_admin_access_token");
    if (!token) {
      router.replace("/college-admin/login");
      return "";
    }
    return token;
  }, [router]);

  const fetchJson = useCallback(async (url: string) => {
    const token = getToken();
    if (!token) {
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
      throw new Error(result.detail || "Unable to load document.");
    }
    return result;
  }, [clearSession, getToken, router]);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        const result = await fetchJson(
          `${API_BASE}/api/documents/college-admin/${params.id}/`
        );
        if (isMounted) {
          setDocument(result.document);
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

  const downloadDocument = async () => {
    const token = getToken();
    if (!token || !document) {
      return;
    }

    setDownloading(true);
    setError("");

    try {
      const response = await fetch(
        `${API_BASE}/api/documents/college-admin/${document.id}/download/`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (response.status === 401) {
        clearSession();
        router.replace("/college-admin/login");
        return;
      }

      if (!response.ok) {
        const contentType = response.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
          const result = await response.json().catch(() => ({}));
          throw new Error(
            result?.detail || "Unable to download document."
          );
        }
        throw new Error("Unable to download document.");
      }

      const blob = await response.blob();
      const fileUrl = URL.createObjectURL(blob);
      const anchor = window.document.createElement("a");
      anchor.href = fileUrl;
      anchor.download = document.filename || document.title;
      anchor.click();
      URL.revokeObjectURL(fileUrl);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to download document."
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="teacher-dashboard college-detail-redesign detail-documents">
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
                <h2 className="fw-bold mb-1 college-detail-title">Document Detail</h2>
                <p className="text-muted mb-0">
                  Review document details, academic information and uploaded files.
                </p>
              </div>
              <Link
                className="btn btn-outline-secondary"
                href="/college-admin/documents"
              >
                <AdminIcon name="back" size={16}/> Back
              </Link>
            </div>

            {error && <div className="alert alert-danger" role="alert">{error}</div>}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading document...
                </div>
              </div>
            ) : document ? (
              <div className="document-detail-grid">
                <section className="document-detail-card document-overview">
                  <div className="document-detail-header">
                    <span className="college-detail-heading-icon"><AdminIcon name="documents" size={19}/></span>
                    <div><h5>Document Information</h5><p>Title, type and publication details</p></div>
                    <span className={statusClass(document.status)}>{formatUiLabel(document.status)}</span>
                  </div>
                  <dl className="document-detail-fields">
                    <div><dt>Document Title</dt><dd>{document.title}</dd></div>
                    <div><dt>Document Type</dt><dd>{formatUiLabel(document.document_type) || "—"}</dd></div>
                    <div><dt>Uploaded On</dt><dd>{document.created_at && !Number.isNaN(Date.parse(document.created_at)) ? formatAdminDateTime(document.created_at) : "—"}</dd></div>
                    <div className="document-description"><dt>Description</dt><dd>{document.description || "No description provided."}</dd></div>
                  </dl>
                </section>
                <section className="document-detail-card">
                  <div className="document-detail-header"><span className="college-detail-heading-icon"><AdminIcon name="classes" size={19}/></span><div><h5>Academic Information</h5><p>Associated class and subject</p></div></div>
                  <dl className="document-detail-fields">
                    <div><dt>Subject</dt><dd><Link className="lms-entity-link" href={`/college-admin/subjects/${document.subject_id}/edit`}>{document.subject_name || "—"}</Link></dd></div>
                    <div><dt>Class / Section</dt><dd><Link className="lms-entity-link" href={`/college-admin/classes/${document.class_id}/edit`}>{document.classroom_name || "—"}</Link>{" / "}<Link className="lms-entity-link lms-entity-link-muted" href={`/college-admin/classes/${document.class_id}/edit`}>{document.section_name || "—"}</Link></dd></div>
                    <div><dt>Academic Session</dt><dd><Link className="lms-entity-link" href={`/college-admin/academic-sessions/${document.academic_session_id}/edit`}>{document.academic_session_name || "—"}</Link></dd></div>
                  </dl>
                </section>
                <section className="document-detail-card">
                  <div className="document-detail-header"><span className="college-detail-heading-icon"><AdminIcon name="teachers" size={19}/></span><div><h5>Teacher Information</h5><p>Document owner</p></div></div>
                  <dl className="document-detail-fields"><div><dt>Responsible Teacher</dt><dd><Link className="lms-entity-link" href={`/college-admin/teachers/${document.teacher_id}`}>{document.teacher_name || "—"}</Link></dd></div></dl>
                </section>
                <section className="document-detail-card document-file-card">
                  <div className="document-detail-header"><span className="college-detail-heading-icon"><AdminIcon name="documents" size={19}/></span><div><h5>Attached File</h5><p>Secure document download</p></div></div>
                  <div className="document-file-row">
                    <span className="document-file-icon"><AdminIcon name="documents" size={24}/></span>
                    <div className="document-file-name"><strong>{document.filename || "Document file"}</strong><small>{document.file_type || "Unknown format"} · {typeof document.file_size_bytes === "number" ? `${(document.file_size_bytes / 1024).toFixed(1)} KB` : "Unknown size"}</small></div>
                    <button type="button" className="btn btn-primary" disabled={downloading} onClick={downloadDocument}><AdminIcon name="documents" size={16}/> {downloading ? "Downloading..." : "Download File"}</button>
                  </div>
                </section>
              </div>
            ) : (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Document not found.
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
