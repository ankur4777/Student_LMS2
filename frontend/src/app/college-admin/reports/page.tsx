"use client";
import { attendanceTone, collectedTone } from "@/utils/metricTone";
import SearchableSelect from "@/components/common/SearchableSelect";

import { adminFeePercent, formatAdminPercent, formatAdminMoney as money } from "@/utils/adminFormat";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon, {type AdminIconName} from "@/components/college-admin/AdminIcon";
import ManagementSummary, {type ManagementMetric} from "@/components/college-admin/ManagementSummary";

import "../../teacher/dashboard/dashboard.css";
import "../detail-pages.css";
import "../manage-pages.css";

import { getApiBaseUrl } from "@/lib/apiBaseUrl";
const API_BASE = getApiBaseUrl();

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface OverviewData {
  academic: {
    total_students?: number | null;
    registered_students?: number | null;
    unique_enrolled_students?: number | null;
    active_enrollments?: number | null;
    total_teachers?: number | null;
    total_classes?: number | null;
    total_sections?: number | null;
    total_subjects?: number | null;
  };
  attendance: {
    overall_percentage?: number | null;
    present?: number | null;
    absent?: number | null;
    late?: number | null;
    excused?: number | null;
  };
  assignments: {
    total_assignments?: number | null;
    total_submissions?: number | null;
    expected_submissions?: number | null;
    pending_submissions?: number | null;
  };
  live_classes: {
    total_live_classes?: number | null;
    scheduled?: number | null;
    live?: number | null;
    completed?: number | null;
    cancelled?: number | null;
    expired?: number | null;
  };
  fees: {
    total_expected_amount?: string | number | null;
    total_collected_amount?: string | number | null;
    total_pending_amount?: string | number | null;
    paid_count?: number | null;
    pending_count?: number | null;
  };
  results: Record<string, number | string | null | undefined>;
}

function getSavedAdmin(): AdminUser {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    return JSON.parse(localStorage.getItem("college_admin_user") || "{}");
  } catch {
    return {};
  }
}

function numberValue(value: number | null | undefined) {
  return Number(value ?? 0);
}

function percentValue(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "N/A";
  return `${Number(value).toFixed(2).replace(/\.00$/, "")}%`;
}


function labelize(value: string) {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function progressWidth(value: number | null | undefined) {
  return `${Math.min(Math.max(numberValue(value), 0), 100)}%`;
}

export default function CollegeAdminReportsPage() {
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [options, setOptions] = useState<any>({ academic_sessions: [], classes: [], sections: [], subjects: [] });
  const [filters, setFilters] = useState({ academic_session: "", classroom: "", section: "", subject: "", date_from: "", date_to: "" });
  const [appliedFilters, setAppliedFilters] = useState(filters);
  const [initialFiltersReady, setInitialFiltersReady] = useState(false);
  const [details, setDetails] = useState<any>(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  useEffect(() => {
    const classroom = new URLSearchParams(window.location.search).get("classroom");
    if (classroom && /^\\d+$/.test(classroom)) {
      const selected = {academic_session:"", classroom, section:"", subject:"", date_from:"", date_to:""};
      setFilters(selected);
      setAppliedFilters(selected);
    }
    setInitialFiltersReady(true);
  }, []);

  const clearSession = useCallback(() => {
    localStorage.removeItem("college_admin_access_token");
    localStorage.removeItem("college_admin_refresh_token");
    localStorage.removeItem("college_admin_user");
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("college_admin_access_token");
    if (!token) return;
    fetch(`${API_BASE}/api/reports/college-admin/filters/`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j?.detail || "Unable to load report filters."); return j; })
      .then(setOptions).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!initialFiltersReady) return;
    let isMounted = true;
    const token = localStorage.getItem("college_admin_access_token");

    if (!token) {
      router.replace("/college-admin/login");
      return;
    }

    const loadReports = async () => {
      try {
        const response = await fetch(
          `${API_BASE}/api/reports/college-admin/overview/?${new URLSearchParams(Object.entries(appliedFilters).filter(([,v]) => v))}`,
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

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result?.detail || "Unable to load reports overview."
          );
        }

        if (isMounted) {
          setData(result);
          const detailResponse = await fetch(`${API_BASE}/api/reports/college-admin/details/?${new URLSearchParams(Object.entries(appliedFilters).filter(([,v]) => v))}`, { headers: { Authorization: `Bearer ${token}` } });
          const detailResult = await detailResponse.json();
          if (!detailResponse.ok) throw new Error(detailResult?.detail || "Unable to load detailed analytics.");
          if (isMounted) setDetails(detailResult);
        }
      } catch (err) {
        if (isMounted && err instanceof Error) {
          setError(err.message);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void loadReports();

    return () => {
      isMounted = false;
    };
  }, [clearSession, router, appliedFilters, initialFiltersReady]);

  const feePercent = adminFeePercent(data?.fees.total_collected_amount, data?.fees.total_expected_amount);
  const attendance = attendanceTone(data?.attendance.overall_percentage);
  const cards: ManagementMetric[] = [
    {label:"Registered Students (Institution)",value:data?.academic.registered_students ?? "N/A",icon:"students",tone:"blue"},
    {label:"Unique Enrolled Students",value:data?.academic.unique_enrolled_students ?? "N/A",icon:"students",tone:"blue"},
    {label:"Active Enrollments",value:data?.academic.active_enrollments ?? "N/A",icon:"enrollments",tone:"green"},
    {label:"Total Teachers",value:numberValue(data?.academic.total_teachers),icon:"teachers",tone:"purple"},
    {label:"Classes",value:numberValue(data?.academic.total_classes),icon:"classes",tone:"blue"},
    {label:"Sections",value:numberValue(data?.academic.total_sections),icon:"sections",tone:"purple"},
    {label:"Subjects",value:numberValue(data?.academic.total_subjects),icon:"subjects",tone:"blue"},
    {label:"Overall Attendance",value:percentValue(data?.attendance.overall_percentage),icon:"attendance",tone:attendance==="success"?"green":attendance==="warning"?"amber":attendance==="danger"?"red":"slate"},
    {label:"Expected Fees",value:money(data?.fees.total_expected_amount),icon:"fees",tone:"blue"},
    {label:"Fees Collected",value:money(data?.fees.total_collected_amount),icon:"status",tone:collectedTone(data?.fees.total_collected_amount)==="success"?"green":"slate"},
    {label:"Fees Pending",value:money(data?.fees.total_pending_amount),icon:"pending",tone:Number(data?.fees.total_pending_amount)>0?"amber":"slate"},
    {label:"Fee Collection",value:formatAdminPercent(feePercent),icon:"results",tone:feePercent===null?"slate":feePercent>=100?"green":"amber"},
  ];

  const resultEntries = Object.entries(data?.results || {});
  const filteredClasses = useMemo(() => options.classes.filter((x:any) => !filters.academic_session || String(x.academic_session_id) === filters.academic_session), [options, filters.academic_session]);
  const filteredSections = useMemo(() => options.sections.filter((x:any) =>
    (!filters.classroom || String(x.classroom_id) === filters.classroom) &&
    (!filters.academic_session || String(x.classroom__academic_session_id) === filters.academic_session)
  ), [options, filters.academic_session, filters.classroom]);
  const filteredSubjects = useMemo(() => options.subjects.filter((x:any) =>
    (!filters.classroom || String(x.classroom_id) === filters.classroom) &&
    (!filters.academic_session || String(x.classroom__academic_session_id) === filters.academic_session)
  ), [options, filters.academic_session, filters.classroom]);
  const classContext = (classId: number) => {
    const item = options.classes.find((entry: any) => entry.id === classId);
    const session = options.academic_sessions.find((entry: any) => entry.id === item?.academic_session_id);
    return [item?.name, session?.name].filter(Boolean).join(" · ");
  };
  const setFilter = (key:string, value:string) => setFilters((prev:any) => {
    const next = {...prev, [key]: value};
    if (key === "academic_session") { next.classroom=""; next.section=""; next.subject=""; }
    if (key === "classroom") { next.section=""; next.subject=""; }
    return next;
  });
  const reportTable = (headers:string[], rows:any[][]) => (
    <div className="table-responsive"><table className="table table-hover align-middle mb-0 college-detail-table">
      <thead className="table-light"><tr>{headers.map(h => <th key={h} className="text-nowrap">{h}</th>)}</tr></thead>
      <tbody>{rows.length ? rows.map((row,i) => <tr key={i}>{row.map((cell,j) => <td key={j} className="text-nowrap">{cell}</td>)}</tr>) :
        <tr><td colSpan={headers.length} className="text-center text-muted py-4">No data available for selected filters.</td></tr>}</tbody>
    </table></div>
  );

  const exportCsv = async () => {
    const token = localStorage.getItem("college_admin_access_token");
    if (!token) {
      router.replace("/college-admin/login");
      return;
    }

    try {
      setExportingCsv(true);
      setError("");
      const query = new URLSearchParams(
        Object.entries(appliedFilters).filter(([, value]) => value)
      ).toString();
      const response = await fetch(
        `${API_BASE}/api/reports/college-admin/export/csv/${query ? `?${query}` : ""}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.status === 401) {
        clearSession();
        router.replace("/college-admin/login");
        return;
      }

      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result?.detail || "Unable to export CSV report.");
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "college-admin-report.csv";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      if (err instanceof Error) setError(err.message);
    } finally {
      setExportingCsv(false);
    }
  };

  const exportExcel = async () => {
    const token = localStorage.getItem("college_admin_access_token");
    if (!token) {
      router.replace("/college-admin/login");
      return;
    }

    try {
      setExportingExcel(true);
      setError("");
      const query = new URLSearchParams(
        Object.entries(appliedFilters).filter(([, value]) => value)
      ).toString();
      const response = await fetch(
        `${API_BASE}/api/reports/college-admin/export/excel/${query ? `?${query}` : ""}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.status === 401) {
        clearSession();
        router.replace("/college-admin/login");
        return;
      }

      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result?.detail || "Unable to export Excel report.");
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "college-admin-report.xlsx";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      if (err instanceof Error) setError(err.message);
    } finally {
      setExportingExcel(false);
    }
  };

  const exportPdf = async () => {
    const token = localStorage.getItem("college_admin_access_token");
    if (!token) {
      router.replace("/college-admin/login");
      return;
    }

    try {
      setExportingPdf(true);
      setError("");
      const query = new URLSearchParams(
        Object.entries(appliedFilters).filter(([, value]) => value)
      ).toString();
      const response = await fetch(
        `${API_BASE}/api/reports/college-admin/export/pdf/${query ? `?${query}` : ""}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (response.status === 401) {
        clearSession();
        router.replace("/college-admin/login");
        return;
      }

      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result?.detail || "Unable to export PDF report.");
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "college-admin-report.pdf";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      if (err instanceof Error) setError(err.message);
    } finally {
      setExportingPdf(false);
    }
  };

  const metricSection = (
    title: string,
    subtitle: string,
    items: [string, string | number][],
    icon: AdminIconName,
  ) => (
    <div className="card border-0 shadow-sm h-100">
      <div className="card-body p-4">
        <div className="d-flex justify-content-between align-items-start gap-3 mb-3">
          <div>
            <h5 className="fw-bold mb-1 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name={icon} size={17}/></span><span>{title}</span></h5>
            <p className="text-muted small mb-0">{subtitle}</p>
          </div>
        </div>

        <div className="report-metric-grid">
          {items.map(([label, value]) => {
            const tone = ["Collected","Paid Count","Completed","Total Submissions"].includes(label) ? "green" : ["Pending","Pending Submissions","Pending / Partial / Overdue","Scheduled"].includes(label) ? "amber" : ["Cancelled","Expired"].includes(label) ? "red" : "blue";
            return <div key={label} className={`report-metric-tile tone-${tone}`}>
              <div className="text-muted small mb-1">{label}</div>
              <div className="report-metric-number">{value}</div>
            </div>;
          })}
        </div>
      </div>
    </div>
  );

  return (
    <div className="teacher-dashboard college-detail-redesign college-manage-redesign manage-reports">
      <CollegeAdminSidebar />

      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={admin.organization || ""}
        />

        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap mb-4">
              <div>
                <h2 className="fw-bold mb-1">Reports & Analytics</h2>
                <p className="text-muted mb-0">
                  Monitor academic, attendance, financial, and institutional performance.
                </p>
              </div>
            </div>

            <div className="card border-0 shadow-sm mb-4 management-filter-card">
              <div className="card-body">
                <h5 className="fw-bold mb-3 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="search" size={17}/></span><span>Report Filters</span></h5>
                <div className="management-filter-grid">
                  <div><label className="form-label" htmlFor="report-session">Academic Session</label><SearchableSelect compactSearch id="report-session" searchLabel="Search academic sessions" className="form-select" value={filters.academic_session} onChange={e=>setFilter("academic_session",e.target.value)}><option value="">All Sessions</option>{options.academic_sessions.map((x:any)=><option key={x.id} value={x.id}>{x.name}</option>)}</SearchableSelect></div>
                  <div><label className="form-label" htmlFor="report-class">Class</label><SearchableSelect compactSearch id="report-class" searchLabel="Search classes" className="form-select" value={filters.classroom} onChange={e=>setFilter("classroom",e.target.value)}><option value="">All Classes</option>{filteredClasses.map((x:any)=><option key={x.id} value={x.id}>{x.name} · {options.academic_sessions.find((y:any) => y.id === x.academic_session_id)?.name || "Session"}</option>)}</SearchableSelect></div>
                  <div><label className="form-label" htmlFor="report-section">Section</label><SearchableSelect compactSearch id="report-section" searchLabel="Search sections" className="form-select" value={filters.section} onChange={e=>setFilter("section",e.target.value)}><option value="">All Sections</option>{filteredSections.map((x:any)=><option key={x.id} value={x.id}>{x.name} · {classContext(x.classroom_id)}</option>)}</SearchableSelect></div>
                  <div><label className="form-label" htmlFor="report-subject">Subject</label><SearchableSelect compactSearch id="report-subject" searchLabel="Search subjects" className="form-select" value={filters.subject} onChange={e=>setFilter("subject",e.target.value)}><option value="">All Subjects</option>{filteredSubjects.map((x:any)=><option key={x.id} value={x.id}>{x.name} · {classContext(x.classroom_id)}</option>)}</SearchableSelect></div>
                  <div><label className="form-label" htmlFor="report-from">From</label><input id="report-from" type="date" className="form-control" value={filters.date_from} max={filters.date_to || undefined} onChange={e=>setFilter("date_from",e.target.value)}/></div>
                  <div><label className="form-label" htmlFor="report-to">To</label><input id="report-to" type="date" className="form-control" value={filters.date_to} min={filters.date_from || undefined} onChange={e=>setFilter("date_to",e.target.value)}/></div>
                </div>
                <div className="report-filter-actions d-flex gap-2 mt-3 flex-wrap">
                  <button className="btn btn-primary" onClick={()=>setAppliedFilters({...filters})}>Apply Filters</button>
                  <button className="btn btn-outline-secondary" onClick={()=>{const empty={academic_session:"",classroom:"",section:"",subject:"",date_from:"",date_to:""};setFilters(empty);setAppliedFilters(empty)}}>Reset Filters</button>
                  <button className="btn btn-outline-primary" onClick={exportCsv} disabled={exportingCsv || loading}>
                    {exportingCsv ? "Exporting CSV..." : "Download CSV"}
                  </button>
                  <button className="btn btn-outline-primary" onClick={exportExcel} disabled={exportingExcel || loading}>
                    {exportingExcel ? "Exporting Excel..." : "Download Excel"}
                  </button>
                  <button className="btn btn-outline-primary" onClick={exportPdf} disabled={exportingPdf || loading}>
                    {exportingPdf ? "Exporting PDF..." : "Download PDF"}
                  </button>
                </div>
              </div>
            </div>

            {error && (
              <div className="alert alert-danger">
                {error}
              </div>
            )}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading reports...
                </div>
              </div>
            ) : data ? (
              <>
                <ManagementSummary items={cards}/>

                {details && (
                  <>
                    <div className="card border-0 shadow-sm mb-4"><div className="card-body p-4"><h5 className="fw-bold mb-1 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="classes" size={17}/></span><span>Class-Wise Performance</span></h5><p className="text-muted small">Students are unique within each class. Enrollment counts are additive across classes; a student enrolled in multiple classes may appear in more than one row. Registered accounts are institution-wide.</p>{reportTable(["Class","Session","Students","Enrollments","Sections","Attendance","Assignments","Results","Expected Fees","Collected","Pending"], details.classes.map((x:any)=>[x.name,x.academic_session,x.students,x.active_enrollments??"N/A",x.sections,percentValue(x.attendance_percentage),x.assignments,x.published_results,money(x.expected_fees),money(x.collected_fees),money(x.pending_fees)]))}</div></div>
                    <div className="card border-0 shadow-sm mb-4"><div className="card-body p-4"><h5 className="fw-bold mb-3 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="attendance" size={17}/></span><span>Section-Wise Attendance</span></h5>{reportTable(["Class","Section","Students","Attendance"],details.sections.map((x:any)=>[x.class,x.section,x.students,percentValue(x.attendance_percentage)]))}</div></div>
                    <div className="card border-0 shadow-sm mb-4"><div className="card-body p-4"><h5 className="fw-bold mb-3 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="subjects" size={17}/></span><span>Subject-Wise Academic Analytics</span></h5>{reportTable(["Subject","Attendance","Assignments","Published Results","Average Marks"],details.subjects.map((x:any)=>[x.subject,percentValue(x.attendance_percentage),x.assignments,x.published_results,percentValue(x.average_percentage)]))}</div></div>
                    <div className="card border-0 shadow-sm mb-4"><div className="card-body p-4"><h5 className="fw-bold mb-3">Low Attendance Students <span className="badge bg-warning text-dark">&lt; 75%</span></h5>{reportTable(["Student","Roll No.","Class","Section","Present (incl. late)","Absent","Late (subset)","Attendance"],details.low_attendance_students.map((x:any)=>[x.student,x.roll_number||"-",x.class,x.section,numberValue(x.present)+numberValue(x.late),x.absent,x.late,percentValue(x.attendance_percentage)]))}</div></div>
                    <div className="card border-0 shadow-sm mb-4"><div className="card-body p-4"><h5 className="fw-bold mb-3 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="live" size={17}/></span><span>Teacher / Live Class Activity</span></h5>{reportTable(["Teacher","Scheduled","Live","Completed","Cancelled","Expired"],details.teacher_activity.map((x:any)=>[x.teacher,x.scheduled,x.live??"N/A",x.completed,x.cancelled,x.expired??"N/A"]))}</div></div>
                    <div className="card border-0 shadow-sm mb-4"><div className="card-body p-4"><h5 className="fw-bold mb-1 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="fees" size={17}/></span><span>Outstanding Fees</span></h5><p className="text-muted small">Student-level pending fee position.</p>{reportTable(["Student","Roll No.","Class","Section","Expected","Paid","Pending","Status"],details.outstanding_fees.map((x:any)=>[x.student,x.roll_number||"-",x.class||"-",x.section||"-",money(x.expected),money(x.paid),money(x.pending),String(x.status).replaceAll("_"," ")]))}</div></div>
                  </>
                )}

                <div className="row g-4 mb-4">
                  <div className="col-xl-6">
                    <div className="card border-0 shadow-sm h-100">
                      <div className="card-body p-4">
                        <div className="d-flex justify-content-between align-items-start gap-3 mb-3">
                          <div>
                            <h5 className="fw-bold mb-1 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="attendance" size={17}/></span><span>Attendance Overview</span></h5>
                            <p className="text-muted small mb-0">
                              Overall attendance includes Present and Late; Late is a subset of Present. No counted records displays N/A.
                            </p>
                          </div>
                          <span className={`badge report-attendance-percent portal-metric-badge portal-tone-${attendanceTone(data.attendance.overall_percentage)}`}>
                            {percentValue(data.attendance.overall_percentage)}
                          </span>
                        </div>

                        <div
                          className="progress mb-4"
                          role="progressbar"
                          aria-label="Overall attendance"
                          aria-valuenow={numberValue(data.attendance.overall_percentage)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div
                            className={`progress-bar portal-metric-bar portal-tone-${attendanceTone(data.attendance.overall_percentage)}`}
                            style={{
                              width: progressWidth(data.attendance.overall_percentage),
                            }}
                          />
                        </div>

                        <div className="report-metric-grid">
                          {[
                            ["Present (incl. late)", numberValue(data.attendance.present) + numberValue(data.attendance.late), "bg-success"],
                            ["Absent", numberValue(data.attendance.absent), "bg-danger"],
                            ["Late (subset)", numberValue(data.attendance.late), "bg-warning text-dark"],
                            ["Excused", numberValue(data.attendance.excused), "bg-secondary"],
                          ].map(([label, value, className]) => (
                            <div key={label} className="report-metric-tile report-attendance-tile">
                                <span className="text-muted small">{label}</span>
                                <span className={`badge ${className}`}>{value}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="col-xl-6">
                    {metricSection(
                      "Assignments",
                      "Submission progress across published assignments.",
                      [
                        ["Total Assignments", numberValue(data.assignments.total_assignments)],
                        ["Total Submissions", numberValue(data.assignments.total_submissions)],
                        ["Expected Submissions", numberValue(data.assignments.expected_submissions)],
                        ["Pending Submissions", numberValue(data.assignments.pending_submissions)],
                      ], "assignments",
                    )}
                  </div>
                </div>

                <div className="row g-4">
                  <div className="col-xl-6">
                    {metricSection(
                      "Live Classes",
                      "Scheduled, live, completed, cancelled and expired class activity.",
                      [
                        ["Total", numberValue(data.live_classes.total_live_classes)],
                        ["Scheduled", numberValue(data.live_classes.scheduled)],
                        ["Live", numberValue(data.live_classes.live)],
                        ["Completed", numberValue(data.live_classes.completed)],
                        ["Cancelled", numberValue(data.live_classes.cancelled)],
                        ["Expired", numberValue(data.live_classes.expired)],
                      ], "live",
                    )}
                  </div>

                  <div className="col-xl-6">
                    {metricSection(
                      "Fees",
                      "Collection and pending fee position.",
                      [
                        ["Expected", money(data.fees.total_expected_amount)],
                        ["Collected", money(data.fees.total_collected_amount)],
                        ["Pending", money(data.fees.total_pending_amount)],
                        ["Paid Count", numberValue(data.fees.paid_count)],
                        [
                          "Pending / Partial / Overdue",
                          numberValue(data.fees.pending_count),
                        ],
                      ], "fees",
                    )}
                  </div>

                  <div className="col-12">
                    <div className="card border-0 shadow-sm">
                      <div className="card-body p-4">
                        <h5 className="fw-bold mb-1 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="results" size={17}/></span><span>Results</span></h5>
                        <p className="text-muted small mb-3">
                          Published results for the selected reporting filters.
                        </p>

                        {resultEntries.length === 0 ? (
                          <div className="text-center text-muted py-4">
                            No result metrics available.
                          </div>
                        ) : (
                          <div className="report-results-grid">
                            {resultEntries.map(([label, value]) => (
                              <div key={label} className="report-metric-tile tone-green">
                                <div className="text-muted small mb-1">{labelize(label)}</div>
                                <div className="report-metric-number">{value ?? 0}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  No report data available.
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
