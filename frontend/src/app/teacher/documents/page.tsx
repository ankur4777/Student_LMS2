"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";
import { PortalEmptyIcon } from "@/components/portal/PortalEmptyActions";
import Link from "next/link";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import TeacherSidebar from "@/components/teacher/TeacherSidebar";
import TeacherTopbar from "@/components/teacher/TeacherTopbar";

import "../dashboard/dashboard.css";
import AdminIcon from "@/components/college-admin/AdminIcon";
import "./documents-refresh.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

const ALLOWED_FILE_EXTENSIONS = [
  ".pdf",
  ".doc",
  ".docx",
  ".odt",
  ".rtf",
  ".txt",
  ".md",
  ".xls",
  ".xlsx",
  ".csv",
  ".ods",
  ".ppt",
  ".pptx",
  ".odp",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".bmp",
  ".mp3",
  ".wav",
  ".m4a",
  ".mp4",
  ".mov",
  ".webm",
  ".zip",
];

const ACCEPTED_FILE_TYPES = ALLOWED_FILE_EXTENSIONS.join(",");

const DOCUMENT_TYPES = [
  { value: "notes", label: "Notes" },
  { value: "syllabus", label: "Syllabus" },
  { value: "timetable", label: "Timetable" },
  { value: "study_material", label: "Study Material" },
  { value: "worksheet", label: "Worksheet" },
  { value: "notice", label: "Notice" },
  { value: "other", label: "Other" },
];

interface TeacherUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface TeacherAssignment {
  teacher_assignment_id: number;
  subject_name: string;
  classroom_name: string;
  section_name: string;
}

interface DocumentItem {
  id: number;
  title: string;
  description: string;
  document_type: string;
  is_published: boolean;
  created_at: string;
  updated_at: string;
  subject_name: string;
  classroom_name: string;
  section_name: string;
  filename: string;
}

function getSavedTeacher() {
  if (typeof window === "undefined") {
    return {};
  }

  const savedTeacher = localStorage.getItem("teacher_user");

  if (!savedTeacher) {
    return {};
  }

  try {
    return JSON.parse(savedTeacher);
  } catch {
    return {};
  }
}

function formatDate(value: string) {
  if (!value) {
    return "-";
  }

  return new Date(value).toLocaleString();
}

function formatType(type: string) {
  return (
    DOCUMENT_TYPES.find((item) => item.value === type)?.label ||
    type
  );
}

export default function TeacherDocumentsPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();

  const [teacher] = useState<TeacherUser>(getSavedTeacher);
  const [assignments, setAssignments] = useState<TeacherAssignment[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [fileKey, setFileKey] = useState(0);

  const [teacherAssignmentId, setTeacherAssignmentId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [documentType, setDocumentType] = useState("notes");
  const [isPublished, setIsPublished] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editType, setEditType] = useState("notes");

  const clearTeacherSession = useCallback(() => {
    localStorage.removeItem("teacher_access_token");
    localStorage.removeItem("teacher_refresh_token");
    localStorage.removeItem("teacher_user");
  }, []);

  const getToken = useCallback(() => {
    const token = localStorage.getItem("teacher_access_token");

    if (!token) {
      router.replace("/teacher/login");
      return "";
    }

    return token;
  }, [router]);

  const fetchJson = useCallback(async (
    url: string,
    options: RequestInit = {}
  ) => {
    const token = getToken();

    if (!token) {
      throw new Error("Unauthorized");
    }

    const response = await feedbackFetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
    }, feedbackFormRef.current);

    if (response.status === 401) {
      clearTeacherSession();
      router.replace("/teacher/login");
      throw new Error("Unauthorized");
    }

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result?.detail || "Unable to process document request."
      );
    }

    return result;
  }, [clearTeacherSession, getToken, router]);

  const loadDocuments = useCallback(async () => {
    const [setupResult, documentResult] = await Promise.all([
      fetchJson(`${API_BASE}/api/documents/teacher/setup/`),
      fetchJson(`${API_BASE}/api/documents/teacher/`),
    ]);

    setAssignments(setupResult.assignments || []);
    setDocuments(documentResult.documents || []);
  }, [fetchJson]);

  useEffect(() => {
    let isMounted = true;

    const load = async () => {
      try {
        await loadDocuments();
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
  }, [loadDocuments]);

  const resetUploadForm = () => {
    setTeacherAssignmentId("");
    setTitle("");
    setDescription("");
    setDocumentType("notes");
    setIsPublished(false);
    setFile(null);
    setFileKey(k => k + 1);
  };

  const handleUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!file) { setError("Please choose a file."); return; }
    if (!title.trim() || !teacherAssignmentId) { setError("Choose a class and enter a document title."); return; }
    if (file.size > 20 * 1024 * 1024 || file.size === 0) { setError("Choose a non-empty file of at most 20 MB."); return; }
    if (!ALLOWED_FILE_EXTENSIONS.some(ext => file.name.toLowerCase().endsWith(ext))) { setError("This file type is not supported."); return; }

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const formData = new FormData();
      formData.append("teacher_assignment_id", teacherAssignmentId);
      formData.append("title", title.trim());
      formData.append("description", description);
      formData.append("document_type", documentType);
      formData.append("is_published", String(isPublished));
      formData.append("file", file);

      await fetchJson(`${API_BASE}/api/documents/teacher/upload/`, {
        method: "POST",
        body: formData,
      });

      await loadDocuments();
      resetUploadForm();
      setSuccess("Document uploaded successfully.");
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (document: DocumentItem) => {
    setEditingId(document.id);
    setEditTitle(document.title);
    setEditDescription(document.description);
    setEditType(document.document_type);
    setError("");
    setSuccess("");
  };

  const saveEdit = async (documentId: number) => {
    if (!editTitle.trim()) { setError("Enter a document title."); return; }
    try {
      setSaving(true);
      setError("");
      setSuccess("");

      await fetchJson(`${API_BASE}/api/documents/teacher/${documentId}/`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDescription,
          document_type: editType,
        }),
      });

      await loadDocuments();
      setEditingId(null);
      setSuccess("Document updated successfully.");
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const togglePublished = async (document: DocumentItem) => {
    try {
      setSaving(true);
      setError("");
      setSuccess("");

      await fetchJson(`${API_BASE}/api/documents/teacher/${document.id}/`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          is_published: !document.is_published,
        }),
      });

      await loadDocuments();
      setSuccess("Document status updated.");
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const deleteDocument = async (documentId: number) => {
    const item = documents.find(d=>d.id===documentId);
    if (!item || !window.confirm(`Delete "${item.title}"? Students will no longer be able to access this document. This cannot be undone.`)) return;
    try {
      setSaving(true);
      setError("");
      setSuccess("");

      await fetchJson(`${API_BASE}/api/documents/teacher/${documentId}/`, {
        method: "DELETE",
      });

      await loadDocuments();
      setSuccess("Document deleted successfully.");
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const downloadDocument = async (document: DocumentItem) => {
    try {
      setSaving(true);
      setError("");

      const token = getToken();

      if (!token) {
        return;
      }

      const response = await feedbackFetch(
        `${API_BASE}/api/documents/teacher/${document.id}/download/`,
        {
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

      if (!response.ok) {
        setError("Unable to download document.");
        return;
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = window.document.createElement("a");
      anchor.href = url;
      anchor.download = document.filename || document.title;
      anchor.click();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to download document.");
    } finally {
      setSaving(false);
    }
  };

  const publishedCount = documents.filter(d=>d.is_published).length;
  const term = search.trim().toLowerCase();
  const visibleDocuments = documents.filter(d=>
    (editingId===d.id) ||
    ((statusFilter==="all" || (statusFilter==="published" ? d.is_published : !d.is_published)) &&
    (typeFilter==="all" || d.document_type===typeFilter) &&
    (!term || [d.title,d.filename,d.description,d.subject_name,d.classroom_name,d.section_name,formatType(d.document_type)].some(v=>(v||"").toLowerCase().includes(term))))
  );
  const clearFilters = () => { setSearch(""); setStatusFilter("all"); setTypeFilter("all"); };
  const selectFile = (next: File | null) => {
    setFile(next);
    setError("");
    if(next && (next.size===0 || next.size>20*1024*1024 || !ALLOWED_FILE_EXTENSIONS.some(ext=>next.name.toLowerCase().endsWith(ext)))){
      setFile(null); setFileKey(k=>k+1);
      setError("Choose a supported, non-empty file of at most 20 MB.");
    }
  };
  return (
    <div className="teacher-dashboard">
      <TeacherSidebar />
      <main className="teacher-dashboard-main">
        <TeacherTopbar name={teacher.name || teacher.username || "Teacher"} organization={teacher.organization || ""}/>
        <div className="teacher-dashboard-content">
          <div className="container-fluid td-documents">
            <div className="mb-4">
              <h2 className="fw-bold mb-1">Documents</h2>
              <p className="text-muted mb-0">Upload, organize and securely share class documents.</p>
            </div>
            {error && <div className="alert alert-danger" role="alert">{error} <button type="button" disabled={saving} className="btn btn-outline-danger btn-sm ms-2" onClick={async()=>{setLoading(true);setError("");try{await loadDocuments();}catch(err){setError(err instanceof Error?err.message:"Unable to load documents.");}finally{setLoading(false);}}}>Refresh documents</button></div>}
            {success && <div className="alert alert-success" role="status">{success}</div>}
            {loading ? <div className="td-panel td-empty" role="status"><span className="spinner-border spinner-border-sm"/> Loading documents...</div> : <>
              <div className="td-stats">
                {[{label:"Total Documents",value:documents.length,icon:"documents",tone:"blue"},{label:"Published",value:publishedCount,icon:"status",tone:"green"},{label:"Drafts",value:documents.length-publishedCount,icon:"pending",tone:"amber"}].map(item=>
                  <div className="td-stat" key={item.label}><span className={`td-icon td-tone-${item.tone}`}><AdminIcon name={item.icon as "documents"|"status"|"pending"} size={20}/></span><div><small>{item.label}</small><strong>{item.value}</strong></div></div>
                )}
              </div>
              <section className="td-panel" aria-labelledby="td-upload-title">
                <div className="td-panel-heading"><span className="td-icon td-tone-red"><AdminIcon name="add" size={20}/></span><div><h5 id="td-upload-title">Upload Document</h5><p>Choose the class, document details and file to share.</p></div></div>
                {!assignments.length ? <div className="td-empty">No active teaching assignments found. <Link href="/teacher/classes">My Classes</Link></div> :
                <form ref={feedbackFormRef} onSubmit={handleUpload}>
                  <fieldset disabled={saving}>
                    <div className="td-upload-grid">
                      <div className="td-fields">
                        <div className="row g-3">
                          <div className="col-12"><label className="form-label" htmlFor="td-assignment">Class / Subject / Section *</label><select id="td-assignment" name="teacher_assignment_id" className="form-select" value={teacherAssignmentId} onChange={e=>setTeacherAssignmentId(e.target.value)} required><option value="">Select Assignment</option>{assignments.map(a=><option key={a.teacher_assignment_id} value={a.teacher_assignment_id}>{a.classroom_name} / {a.section_name} — {a.subject_name}</option>)}</select></div>
                          <div className="col-md-7"><label className="form-label" htmlFor="td-title">Document Title *</label><input id="td-title" name="title" className="form-control" maxLength={150} placeholder="e.g. Science Chapter 1 Notes" value={title} onChange={e=>setTitle(e.target.value)} required/></div>
                          <div className="col-md-5"><label className="form-label" htmlFor="td-type">Document Type</label><select id="td-type" name="document_type" className="form-select" value={documentType} onChange={e=>setDocumentType(e.target.value)}>{DOCUMENT_TYPES.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}</select></div>
                          <div className="col-12"><label className="form-label" htmlFor="td-description">Description <span className="td-optional">(optional)</span></label><textarea id="td-description" name="description" className="form-control" rows={3} value={description} placeholder="Add helpful details for your students..." onChange={e=>setDescription(e.target.value)}/></div>
                        </div>
                      </div>
                      <div className="td-file-area">
                        <label className="form-label" htmlFor="td-file">Upload File *</label>
                        <div className="td-dropzone" onDragOver={e=>{e.preventDefault();}} onDrop={e=>{e.preventDefault();if(!saving)selectFile(e.dataTransfer.files[0]||null);}}>
                          <span className="td-icon td-tone-blue"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/></svg></span>
                          <strong>{file?"File selected":"Choose a file or drag it here"}</strong>
                          <small>Maximum file size: 20 MB</small>
                          <input key={fileKey} id="td-file" name="file" type="file" className="form-control" accept={ACCEPTED_FILE_TYPES} onChange={e=>selectFile(e.target.files?.[0]||null)}/>
                          {file&&<div className="td-file-selected"><AdminIcon name="documents" size={18}/><span><strong>{file.name}</strong><small>{(file.size/1024/1024).toFixed(2)} MB</small></span><button type="button" className="btn btn-outline-secondary btn-sm" onClick={()=>{setFile(null);setFileKey(k=>k+1);}}>Remove</button></div>}
                        </div>
                        <p className="td-file-help">PDF, Word, Excel, PowerPoint, images, audio/video, text, CSV, OpenDocument and ZIP.</p>
                      </div>
                    </div>
                    <div className="td-upload-footer">
                      <label className="td-publish-control" htmlFor="publish-document"><input className="form-check-input" type="checkbox" id="publish-document" checked={isPublished} onChange={e=>setIsPublished(e.target.checked)}/><span><strong>Publish Now</strong><small>{isPublished?"Available to eligible students immediately after upload.":"Save as a draft and publish when ready."}</small></span></label>
                      <div className="td-actions"><button type="button" className="btn btn-outline-secondary" onClick={resetUploadForm}>Reset</button><button type="submit" className="btn btn-primary" disabled={!file||!title.trim()||!teacherAssignmentId||saving}>{saving?"Processing...":isPublished?"Upload & Publish":"Upload as Draft"}</button></div>
                    </div>
                  </fieldset>
                </form>}
              </section>
              <section className="td-panel" aria-labelledby="td-list-title">
                <div className="td-list-heading"><div className="td-panel-heading"><span className="td-icon td-tone-red"><AdminIcon name="documents" size={21}/></span><div><div className="td-title-row"><h5 id="td-list-title">My Documents</h5><span className="td-count">{documents.length} total</span></div><p>Manage, download and publish your class materials.</p></div></div></div>
                <div className="td-filters">
                  <div className="td-search"><AdminIcon name="search" size={18}/><input className="form-control" type="search" aria-label="Search documents" placeholder="Search title, file, class or subject..." value={search} onChange={e=>setSearch(e.target.value)} disabled={saving}/></div>
                  <select className="form-select" aria-label="Filter by status" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} disabled={saving}><option value="all">All statuses</option><option value="published">Published</option><option value="draft">Draft</option></select>
                  <select className="form-select" aria-label="Filter by document type" value={typeFilter} onChange={e=>setTypeFilter(e.target.value)} disabled={saving}><option value="all">All types</option>{DOCUMENT_TYPES.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}</select>
                </div>
                {!visibleDocuments.length ? <div className="td-empty"><PortalEmptyIcon/><strong>{documents.length?"No matching documents":"No documents uploaded yet"}</strong><small>{documents.length?"Try a different search or filter.":"Upload your first class document above."}</small>{documents.length>0&&<button type="button" className="btn btn-outline-primary btn-sm" onClick={clearFilters}>Clear Filters</button>}</div> :
                <div className="td-list">
                  <div className="td-row-grid td-table-head" aria-hidden="true"><span>Document</span><span>Class / Subject</span><span>File</span><span>Uploaded</span><span>Status</span><span>Actions</span></div>
                  {visibleDocuments.map(d=><article key={d.id} className={`td-document-row ${editingId===d.id?"is-editing":""}`}>
                    <div className="td-row-grid td-row">
                      <div className="td-document-name"><span className="td-icon td-tone-blue"><AdminIcon name="documents" size={20}/></span><div><h6>{d.title}</h6><small>{formatType(d.document_type)}</small>{d.description&&<p className="td-description" title={d.description}>{d.description}</p>}</div></div>
                      <div><span className="td-mobile-label">Class / Subject</span><strong>{d.classroom_name} / {d.section_name}</strong><small>{d.subject_name}</small></div>
                      <div className="td-filename"><span className="td-mobile-label">File</span><span title={d.filename}>{d.filename||"—"}</span></div>
                      <div><span className="td-mobile-label">Uploaded</span><time dateTime={d.created_at}>{formatDate(d.created_at)}</time></div>
                      <div><span className="td-mobile-label">Status</span><span className={`td-status ${d.is_published?"is-published":"is-draft"}`}><i aria-hidden="true"/>{d.is_published?"Published":"Draft"}</span></div>
                      <div className="td-row-actions">
                        <button type="button" className="btn btn-outline-primary btn-sm" disabled={saving} onClick={()=>void downloadDocument(d)} aria-label={`Download ${d.title}`}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg> Download</button>
                        <button type="button" className="btn btn-outline-secondary btn-sm" disabled={saving||editingId!==null} onClick={()=>void togglePublished(d)}>{d.is_published?"Unpublish":"Publish"}</button>
                        <button type="button" className="btn btn-outline-primary btn-sm" disabled={saving} aria-expanded={editingId===d.id} onClick={()=>editingId===d.id?setEditingId(null):startEdit(d)}><AdminIcon name="edit" size={14}/>{editingId===d.id?"Close":"Edit"}</button>
                        <button type="button" className="btn btn-outline-danger btn-sm" disabled={saving||editingId!==null} onClick={()=>void deleteDocument(d.id)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg> Delete</button>
                      </div>
                    </div>
                    {editingId===d.id&&<form className="td-edit-panel" onSubmit={e=>{e.preventDefault();void saveEdit(d.id);}}>
                      <div className="td-panel-heading"><span className="td-icon td-tone-red"><AdminIcon name="edit" size={18}/></span><div><h6>Edit Document</h6><p>Update document details. The uploaded file remains unchanged.</p></div></div>
                      <fieldset disabled={saving}><div className="row g-3"><div className="col-md-7"><label className="form-label" htmlFor="td-edit-title">Title *</label><input id="td-edit-title" name="title" className="form-control" maxLength={150} required value={editTitle} onChange={e=>setEditTitle(e.target.value)}/></div><div className="col-md-5"><label className="form-label" htmlFor="td-edit-type">Type</label><select id="td-edit-type" name="document_type" className="form-select" value={editType} onChange={e=>setEditType(e.target.value)}>{DOCUMENT_TYPES.map(t=><option key={t.value} value={t.value}>{t.label}</option>)}</select></div><div className="col-12"><label className="form-label" htmlFor="td-edit-description">Description</label><textarea id="td-edit-description" name="description" className="form-control" rows={3} value={editDescription} onChange={e=>setEditDescription(e.target.value)}/></div></div><div className="td-edit-footer"><button type="button" className="btn btn-outline-secondary btn-sm" onClick={()=>setEditingId(null)}>Cancel</button><button type="submit" className="btn btn-primary btn-sm" disabled={saving||!editTitle.trim()}>Save Changes</button></div></fieldset>
                    </form>}
                  </article>)}
                </div>}
                <div className="td-list-footer">Showing {visibleDocuments.length} of {documents.length} documents</div>
              </section>
            </>}
          </div>
        </div>
      </main>
    </div>
  );
}
