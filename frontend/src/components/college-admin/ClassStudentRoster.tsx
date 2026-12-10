"use client";

import Link from "next/link";
import {useCallback, useEffect, useMemo, useState} from "react";
import {useRouter} from "next/navigation";
import AdminIcon from "./AdminIcon";
import {getApiBaseUrl} from "@/lib/apiBaseUrl";
import "./class-student-roster.css";

type Enrollment = {
  enrollment_id: number;
  student_user_id: number;
  class_id: number;
  section_id: number;
  student_name: string;
  username: string;
  admission_number?: string;
  roll_number: string;
  section_name: string;
  is_active: boolean;
};

export default function ClassStudentRoster({classId, className, academicSession}: {
  classId: number; className: string; academicSession: string;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Enrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState("");
  const [section, setSection] = useState("");
  const [status, setStatus] = useState("active");

  const load = useCallback(async (signal: AbortSignal) => {
    const token = localStorage.getItem("college_admin_access_token");
    if (!token) { router.replace("/college-admin/login"); return; }
    setLoading(true);
    setError("");
    try {
      const url = new URL(`${getApiBaseUrl()}/api/accounts/college-admin/enrollments/`, window.location.origin);
      url.searchParams.set("class_id", String(classId));
      const response = await fetch(url.toString(), {headers: {Authorization: `Bearer ${token}`}, cache: "no-store", signal});
      if (response.status === 401) {
        ["college_admin_access_token","college_admin_refresh_token","college_admin_user"].forEach(key => localStorage.removeItem(key));
        router.replace("/college-admin/login");
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || "Unable to load assigned students.");
      if (!signal.aborted) {
        const list: Enrollment[] = Array.isArray(result.enrollments) ? result.enrollments : [];
        setRows(list.filter(item => Number(item.class_id) === classId));
      }
    } catch (err) {
      if (!signal.aborted) { setRows([]); setError(err instanceof Error ? err.message : "Unable to load assigned students."); }
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [classId, router]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, reload]);

  const sections = useMemo(() => Array.from(new Map(rows.map(row => [row.section_id, row.section_name])).entries()).sort((a,b)=>a[1].localeCompare(b[1])), [rows]);
  const activeCount = new Set(rows.filter(row => row.is_active).map(row => row.student_user_id)).size;
  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return rows.filter(row => (!section || String(row.section_id) === section) &&
      (status === "all" || row.is_active === (status === "active")) &&
      (!term || [row.student_name,row.username,row.roll_number,row.admission_number].some(value => String(value || "").toLowerCase().includes(term))))
      .sort((a,b) => a.section_name.localeCompare(b.section_name) || a.student_name.localeCompare(b.student_name) || a.enrollment_id-b.enrollment_id);
  }, [rows, query, section, status]);

  return <section className="class-roster" id="class-students" aria-labelledby="class-roster-heading">
    <header className="class-roster-header">
      <div className="class-roster-title"><span className="class-roster-icon"><AdminIcon name="students" size={21}/></span><div><h2 id="class-roster-heading">Assigned Students</h2><p>{className} · {academicSession}</p></div></div>
      <span className="class-roster-count" role="status">{loading || error ? "—" : activeCount} active students</span>
    </header>
    <div className="class-roster-filters">
      <div><label htmlFor="roster-search">Search Student</label><div className="class-roster-search"><AdminIcon name="search" size={16}/><input id="roster-search" type="search" className="form-control" placeholder="Name, admission or roll number" value={query} onChange={e=>setQuery(e.target.value)}/></div></div>
      <div><label htmlFor="roster-section">Section</label><select id="roster-section" className="form-select" value={section} onChange={e=>setSection(e.target.value)}><option value="">All Sections</option>{sections.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></div>
      <div><label htmlFor="roster-status">Status</label><select id="roster-status" className="form-select" value={status} onChange={e=>setStatus(e.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option><option value="all">All Status</option></select></div>
      <button type="button" className="btn btn-outline-secondary" onClick={()=>{setQuery("");setSection("");setStatus("active");}}>Reset Filters</button>
    </div>
    {loading ? <div className="class-roster-state" role="status">Loading assigned students...</div> : error ? <div className="class-roster-state" role="alert"><p className="text-danger">{error}</p><button type="button" className="btn btn-outline-primary" onClick={()=>setReload(n=>n+1)}>Retry</button></div> : !visible.length ? <div className="class-roster-state"><h3>{rows.length ? "No matching students" : "No students assigned"}</h3><p>{rows.length ? "Change the filters to see other enrollments in this class." : "Students will appear here after they are enrolled in a section of this class."}</p><Link href="/college-admin/enrollments/create" className="btn btn-outline-primary">Enroll Student</Link></div> :
      <div className="class-roster-table-wrap"><table className="class-roster-table" aria-label={`Assigned students in ${className}`}>
        <thead><tr>{["S.No.","Student Name","Admission No.","Roll Number","Section","Status","Actions"].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody>{visible.map((row,i)=><tr key={row.enrollment_id}><td data-label="S.No.">{i+1}</td><td data-label="Student Name"><Link className="class-roster-name lms-entity-link" href={`/college-admin/students/${row.student_user_id}`}>{row.student_name}</Link><small className="class-roster-username">@{row.username}</small></td><td data-label="Admission No.">{row.admission_number || "—"}</td><td data-label="Roll Number">{row.roll_number || "—"}</td><td data-label="Section">{row.section_name}</td><td data-label="Status"><span className={`class-roster-status ${row.is_active?"active":"inactive"}`}>{row.is_active?"Active":"Inactive"}</span></td><td data-label="Actions"><Link className="class-roster-view" href={`/college-admin/students/${row.student_user_id}`}><AdminIcon name="view" size={15}/> View</Link></td></tr>)}</tbody>
      </table></div>}
    {!loading && !error && <footer className="class-roster-footer">Showing {visible.length} enrollment{visible.length===1?"":"s"} · Active students are counted once per class.</footer>}
  </section>;
}
