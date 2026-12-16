"use client";
import PortalEmptyActions, { PortalEmptyIcon } from "@/components/portal/PortalEmptyActions";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import StudentSidebar from "@/components/student/studentsidebar";
import StudentTopbar from "@/components/student/studentTopbar";
import StudentFeatureRestricted, { isClassFeatureRestricted } from "@/components/student/StudentFeatureRestricted";

import "../dashboard/dashboard.css";
import StudentIcon from "@/components/student/StudentIcon";
import { formatAdminDateTime } from "@/utils/adminFormat";
import "./documents-refresh.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

const DOCUMENT_TYPES = [
  { value: "all", label: "All" },
  { value: "notes", label: "Notes" },
  { value: "syllabus", label: "Syllabus" },
  { value: "timetable", label: "Timetable" },
  { value: "study_material", label: "Study Material" },
  { value: "worksheet", label: "Worksheet" },
  { value: "notice", label: "Notice" },
  { value: "other", label: "Other" },
];

interface StudentUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface DocumentItem {
  id: number;
  title: string;
  description: string;
  document_type: string;
  subject_name: string;
  teacher_name: string;
  classroom_name: string;
  section_name: string;
  filename: string;
  created_at: string;
}

function getSavedStudent() {
  if (typeof window === "undefined") {
    return {};
  }

  const savedStudent = localStorage.getItem("student_user");

  if (!savedStudent) {
    return {};
  }

  try {
    return JSON.parse(savedStudent);
  } catch {
    return {};
  }
}

function fileInfo(filename: string) {
  const extension = filename?.split(".").pop()?.toLowerCase() || "";
  if (!filename?.includes(".")) return { label: "File", tone: "slate" };
  if (extension === "pdf") return { label: "PDF", tone: "red" };
  if (["doc", "docx", "odt", "rtf"].includes(extension)) return { label: extension.toUpperCase(), tone: "blue" };
  if (["xls", "xlsx", "csv", "ods"].includes(extension)) return { label: extension.toUpperCase(), tone: "green" };
  if (["ppt", "pptx", "odp"].includes(extension)) return { label: extension.toUpperCase(), tone: "amber" };
  if (["jpg", "jpeg", "png", "webp", "gif", "bmp"].includes(extension)) return { label: extension.toUpperCase(), tone: "purple" };
  return { label: extension.slice(0, 10).toUpperCase() || "File", tone: "slate" };
}

function formatType(type: string) {
  return (
    DOCUMENT_TYPES.find((item) => item.value === type)?.label ||
    type
  );
}

export default function StudentDocumentsPage() {
  const router = useRouter();

  const [student] = useState<StudentUser>(getSavedStudent);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [subject, setSubject] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [downloadError, setDownloadError] = useState("");
  const [error, setError] = useState("");

  const counts = useMemo(() => Object.fromEntries(DOCUMENT_TYPES.map(item => [
    item.value, item.value === "all" ? documents.length : documents.filter(doc => doc.document_type === item.value).length,
  ])), [documents]);
  const subjects = useMemo(() => [...new Set(documents.map(doc => doc.subject_name).filter(Boolean))].sort((a,b)=>a.localeCompare(b)), [documents]);
  const filteredDocuments = useMemo(() => {
    const term = search.trim().toLowerCase();
    return documents.filter(doc =>
      (filter === "all" || doc.document_type === filter) &&
      (!subject || doc.subject_name === subject) &&
      (!term || [doc.title,doc.description,doc.filename,doc.subject_name,doc.teacher_name,doc.classroom_name,doc.section_name,formatType(doc.document_type)].some(value => String(value ?? "").toLowerCase().includes(term)))
    );
  }, [documents, filter, search, subject]);
  const clearFilters = () => { setFilter("all"); setSearch(""); setSubject(""); };

  const clearStudentSession = useCallback(() => {
    localStorage.removeItem("student_access_token");
    localStorage.removeItem("student_refresh_token");
    localStorage.removeItem("student_user");
  }, []);

  const getToken = useCallback(() => {
    const token = localStorage.getItem("student_access_token");

    if (!token) {
      router.replace("/student/login");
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
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (response.status === 401) {
      clearStudentSession();
      router.replace("/student/login");
      throw new Error("Unauthorized");
    }

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result?.detail || "Unable to load documents."
      );
    }

    return result;
  }, [clearStudentSession, getToken, router]);

  useEffect(() => {
    let isMounted = true;

    const loadDocuments = async () => {
      try {
        const result = await fetchJson(
          `${API_BASE}/api/documents/student/`
        );

        if (isMounted) {
          setDocuments(Array.isArray(result.documents) ? result.documents : []);
          setError("");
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

    void loadDocuments();

    return () => {
      isMounted = false;
    };
  }, [fetchJson, refreshKey]);

  const downloadDocument = async (document: DocumentItem) => {
    try {
      setDownloadingId(document.id);
      setDownloadError("");

      const token = getToken();

      if (!token) {
        return;
      }

      const response = await fetch(
        `${API_BASE}/api/documents/student/${document.id}/download/`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      if (response.status === 401) {
        clearStudentSession();
        router.replace("/student/login");
        return;
      }

      if (!response.ok) {
        setDownloadError("Unable to download document. It may no longer be available.");
        return;
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = window.document.createElement("a");
      anchor.href = url;
      anchor.download = document.filename || document.title;
      window.document.body.appendChild(anchor);
      try { anchor.click(); }
      finally {
        anchor.remove();
        window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      }
    } catch {
      setDownloadError("Unable to download the document. Please check your connection and try again.");
    } finally {
      setDownloadingId(null);
    }
  };

  const featureRestricted = isClassFeatureRestricted(error);

  return (
    <div className="student-dashboard">
      <StudentSidebar />

      <main className="student-dashboard-main">
        <StudentTopbar
          name={student.name || student.username || "Student"}
          organization={student.organization || ""}
        />

        <div className="student-dashboard-content">
          <div className="container-fluid">
            {featureRestricted ? (
              <StudentFeatureRestricted featureName="Documents" />
            ) : (
              <div className="sd-docs">
                <header className="sd-docs-intro"><h2>Documents</h2><p>Find your published class notes, worksheets and learning resources.</p></header>
                <div className="sd-docs-stats" aria-label="Document summary">
                  {([{key:"all",label:"Total Documents",tone:"blue",icon:"documents"},{key:"notes",label:"Notes",tone:"green",icon:"assignments"},{key:"study_material",label:"Study Materials",tone:"purple",icon:"courses"},{key:"worksheet",label:"Worksheets",tone:"amber",icon:"exams"}] as const).map(item=>
                    <button type="button" key={item.key} className={`sd-docs-stat ${filter===item.key?"is-selected":""}`} aria-pressed={filter===item.key} disabled={loading||!!error} onClick={()=>setFilter(item.key)}><span className={`sd-docs-icon sd-docs-${item.tone}`}><StudentIcon name={item.icon} size={21}/></span><span><small>{item.label}</small><strong>{loading||error?"—":counts[item.key]||0}</strong></span></button>
                  )}
                </div>
                {error&&<div className="alert alert-danger sd-docs-error" role="alert"><span>{error}</span><button type="button" className="btn btn-outline-danger btn-sm" disabled={loading} onClick={()=>{setLoading(true);setError("");setRefreshKey(key=>key+1);}}>Try Again</button></div>}
                {downloadError&&<div className="alert alert-danger sd-docs-error" role="alert"><span>{downloadError}</span><button type="button" className="btn btn-outline-secondary btn-sm" onClick={()=>setDownloadError("")}>Dismiss</button></div>}
                <section className="sd-docs-panel" aria-labelledby="student-documents-heading">
                  <div className="sd-docs-heading"><span className="sd-docs-icon sd-docs-red"><StudentIcon name="documents" size={22}/></span><div className="sd-docs-heading-copy"><div className="sd-docs-title"><h5 id="student-documents-heading">My Documents</h5>{!loading&&!error&&<span className="sd-docs-count">{documents.length} total</span>}</div><p>Browse and download materials shared by your teachers.</p></div></div>
                  <div className="sd-docs-controls">
                    <div className="sd-docs-search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" className="form-control" aria-label="Search documents" placeholder="Search title, file or teacher..." value={search} onChange={event=>setSearch(event.target.value)}/></div>
                    <select className="form-select" aria-label="Filter by subject" value={subject} onChange={event=>setSubject(event.target.value)}><option value="">All Subjects</option>{subjects.map(value=><option key={value} value={value}>{value}</option>)}</select>
                  </div>
                  <div className="sd-docs-filters" aria-label="Filter document type">{DOCUMENT_TYPES.map(item=><button type="button" key={item.value} className={`sd-docs-filter ${filter===item.value?"is-active":""}`} aria-pressed={filter===item.value} onClick={()=>setFilter(item.value)}>{item.label}<span>{loading||error?"—":counts[item.value]||0}</span></button>)}</div>
                  {loading?<div className="sd-docs-empty" role="status">Loading documents...</div>:error?<div className="sd-docs-empty">Unable to load documents. Please try again.</div>:!filteredDocuments.length?<div className="sd-docs-empty"><PortalEmptyIcon/><strong>{documents.length?"No matching documents":"No documents yet"}</strong><p>{documents.length?"Try another search or filter.":"Published class documents will appear here."}</p>{search||subject||filter!=="all"?<button type="button" className="btn btn-outline-primary btn-sm" onClick={clearFilters}>Clear Filters</button>:<PortalEmptyActions links={[["My Classes","/student/classes"],["Assignments","/student/assignments"]]}/>}</div>:<div className="sd-docs-list">
                    <div className="sd-docs-grid sd-docs-table-head" aria-hidden="true"><span>Document / File</span><span>Subject / Class</span><span>Teacher</span><span>Uploaded</span><span>Action</span></div>
                    {filteredDocuments.map(doc=>{
                      const file=fileInfo(doc.filename);
                      return <article className="sd-docs-grid sd-docs-row" key={doc.id}>
                        <div className="sd-docs-name"><span className={`sd-docs-icon sd-docs-file-icon sd-docs-${file.tone}`}><StudentIcon name="documents" size={19}/><span>{file.label}</span></span><div><h6>{doc.title}</h6><span className="sd-docs-type">{formatType(doc.document_type)}</span><small className="sd-docs-filename">{doc.filename||"—"}</small>{doc.description&&<p className="sd-docs-description">{doc.description}</p>}</div></div>
                        <div><span className="sd-docs-mobile-label">Subject / Class</span><strong>{doc.subject_name||"—"}</strong><small>{[doc.classroom_name,doc.section_name?"Section "+doc.section_name:""].filter(Boolean).join(" · ")||"—"}</small></div>
                        <div><span className="sd-docs-mobile-label">Teacher</span><strong>{doc.teacher_name||"—"}</strong></div>
                        <div><span className="sd-docs-mobile-label">Uploaded</span><strong>{formatAdminDateTime(doc.created_at)}</strong></div>
                        <div className="sd-docs-action"><button type="button" className="btn btn-outline-primary btn-sm" disabled={downloadingId!==null} onClick={()=>void downloadDocument(doc)} aria-label={downloadingId===doc.id?"Downloading "+doc.title:"Download "+doc.title}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3"/></svg>{downloadingId===doc.id?"Downloading...":"Download"}</button></div>
                      </article>;
                    })}
                  </div>}
                  {!loading&&!error&&<div className="sd-docs-footer" aria-live="polite">Showing {filteredDocuments.length} of {documents.length} documents</div>}
                </section>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
