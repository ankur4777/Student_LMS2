"use client";
import { attendanceTone, collectedTone } from "@/utils/metricTone";
import { formatUiLabel } from "@/utils/uiLabel";

import { adminFeePercent, formatAdminPercent, formatAdminName, formatAdminDate as formatDate, formatAdminMoney as money } from "@/utils/adminFormat";
import { adminDonutBackground } from "@/utils/adminCharts";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon, { AdminIconName } from "@/components/college-admin/AdminIcon";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";
import { formatTime12Hour } from "@/utils/time";

import "../../teacher/dashboard/dashboard.css";
import "./college-admin-dashboard.css";

interface CollegeAdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface OrganizationInfo {
  name: string;
  code: string;
  is_active: boolean;
}

interface Summary {
  total_students: number;
  total_teachers: number;
  total_parents: number;
  total_classes: number;
  total_sections: number;
  total_subjects: number;
  active_enrollments: number;
  unique_enrolled_students?: number;
  total_teacher_assignments: number;
  total_live_classes: number;
  upcoming_live_classes: number;
  total_assignments: number;
  total_documents: number;
  total_exams: number;
  attendance_percentage: number | null;
}

interface RecentItemBase {
  teacher_name?: string;
  subject_name?: string;
  classroom_name?: string;
  section_name?: string;
  status?: string;
}

interface RecentLiveClass extends RecentItemBase {
  title: string;
  class_date: string;
  start_time: string;
  end_time: string;
}

interface RecentAssignment extends RecentItemBase {
  title: string;
  due_date: string;
  due_time: string | null;
  created_at: string;
}

interface RecentDocument extends RecentItemBase {
  title: string;
  document_type: string;
  created_at: string;
  published_at: string | null;
}

interface RecentExam extends RecentItemBase {
  name: string;
  exam_date: string;
  results_entered: number;
}

interface RecentPayment {
  id: number;
  student_name: string;
  amount: string;
  payment_date: string;
  payment_method: string;
}

interface DashboardData {
  organization: OrganizationInfo;
  recent_payments?: RecentPayment[];
  summary: Summary;
  recent_live_classes: RecentLiveClass[];
  recent_assignments: RecentAssignment[];
  recent_documents: RecentDocument[];
  recent_exams: RecentExam[];
}

interface ReportsOverview {
  attendance?: {
    overall_percentage?: number;
    present?: number;
    absent?: number;
    late?: number;
    excused?: number;
  };
  fees?: {
    total_expected_amount?: string | number;
    total_collected_amount?: string | number;
    total_pending_amount?: string | number;
  };
}

interface ClassPerformance {
  id: number;
  name: string;
  academic_session: string;
  students: number;
  active_enrollments?: number;
  sections: number;
  attendance_percentage: number | null;
  assignments: number;
  published_results: number;
}

interface ReportsDetails {
  classes?: ClassPerformance[];
}

interface Notice {
  id: number;
  title: string;
  message: string;
  audience: string;
  publish_at: string;
  expires_at?: string | null;
  is_active: boolean;
}

type IconName = AdminIconName;

const API_BASE = getApiBaseUrl();

function getSavedCollegeAdmin(): CollegeAdminUser {
  if (typeof window === "undefined") return {};
  try {
    const saved = JSON.parse(localStorage.getItem("college_admin_user") || "{}");
    return { name: typeof saved?.name === "string" ? saved.name : "", username: typeof saved?.username === "string" ? saved.username : "", organization: typeof saved?.organization === "string" ? saved.organization : "" };
  } catch {
    return {};
  }
}



function clampPercent(value: number) {
  return Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
}

function contextLine(item: RecentItemBase) {
  return [
    item.teacher_name,
    item.subject_name,
    item.classroom_name && item.section_name
      ? `${item.classroom_name} - ${item.section_name}`
      : item.classroom_name || item.section_name,
  ]
    .filter(Boolean)
    .join(" - ");
}

function noticeStatus(notice: Notice) {
  const now = new Date();
  const publish = new Date(notice.publish_at);
  const expiry = notice.expires_at ? new Date(notice.expires_at) : null;

  if (!notice.is_active) return { label: "Inactive", className: "neutral" };
  if (publish > now) return { label: "Scheduled", className: "info" };
  if (expiry && expiry <= now) return { label: "Expired", className: "dark" };
  return { label: "Active", className: "success" };
}

export default function CollegeAdminDashboardPage() {
  const router = useRouter();

  const [admin] = useState<CollegeAdminUser>(getSavedCollegeAdmin);
  const [data, setData] = useState<DashboardData | null>(null);
  const [reports, setReports] = useState<ReportsOverview | null>(null);
  const [details, setDetails] = useState<ReportsDetails | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [classSearch, setClassSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [classDescending, setClassDescending] = useState(false);
  const [classPage, setClassPage] = useState(1);

  useEffect(() => {
    const token = localStorage.getItem("college_admin_access_token");
    let mounted = true;

    if (!token) {
      router.replace("/college-admin/login");
      return;
    }

    const clearSession = () => {
      localStorage.removeItem("college_admin_access_token");
      localStorage.removeItem("college_admin_refresh_token");
      localStorage.removeItem("college_admin_user");
    };

    const authHeaders = {
      Authorization: `Bearer ${token}`,
    };

    const fetchOptional = async (path: string) => {
      try {
        const response = await fetch(`${API_BASE}${path}`, { headers: authHeaders, cache: "no-store" });
        if (response.status === 401) {
          clearSession();
          router.replace("/college-admin/login");
          throw new Error("Unauthorized");
        }
        if (!response.ok) return null;
        return await response.json();
      } catch (err) {
        if (err instanceof Error && err.message === "Unauthorized") throw err;
        return null;
      }
    };

    const loadDashboard = async () => {
      try {
        const dashboardResponse = await fetch(
          `${API_BASE}/api/accounts/college-admin/dashboard/`,
          { headers: authHeaders }
        );

        if (dashboardResponse.status === 401) {
          clearSession();
          router.replace("/college-admin/login");
          return;
        }

        const dashboardResult = await dashboardResponse.json().catch(() => null);
        if (!dashboardResponse.ok) {
          throw new Error(
            dashboardResult?.detail ||
              "Unable to load college admin dashboard."
          );
        }
        if (
          !dashboardResult ||
          typeof dashboardResult !== "object" ||
          !dashboardResult.organization ||
          !dashboardResult.summary ||
          !Array.isArray(dashboardResult.recent_live_classes) ||
          !Array.isArray(dashboardResult.recent_assignments) ||
          !Array.isArray(dashboardResult.recent_documents) ||
          !Array.isArray(dashboardResult.recent_exams)
        ) {
          throw new Error("The dashboard API returned incomplete data. Please check the backend service.");
        }

        const [reportsResult, detailsResult, noticesResult] =
          await Promise.all([
            fetchOptional("/api/reports/college-admin/overview/"),
            fetchOptional("/api/reports/college-admin/details/"),
            fetchOptional("/api/notices/college-admin/"),
          ]);

        if (!mounted) return;

        const rows = (value: unknown) => Array.isArray(value) ? value.filter(item => item && typeof item === "object" && !Array.isArray(item)) : [];
        setData({
          ...dashboardResult,
          recent_live_classes: rows(dashboardResult.recent_live_classes),
          recent_assignments: rows(dashboardResult.recent_assignments),
          recent_documents: rows(dashboardResult.recent_documents),
          recent_exams: rows(dashboardResult.recent_exams),
          recent_payments: rows(dashboardResult.recent_payments),
        });
        if (reportsResult && typeof reportsResult === "object") setReports(reportsResult);
        if (detailsResult && typeof detailsResult === "object") setDetails({ ...detailsResult, classes: rows(detailsResult.classes) });
        setNotices(rows(Array.isArray(noticesResult) ? noticesResult : noticesResult?.notices));
        if (!reportsResult || !detailsResult || !noticesResult) {
          setWarning("Some dashboard reports or notices are temporarily unavailable. Retry to load the missing information.");
        }
      } catch (err) {
        if (mounted && err instanceof Error && err.message !== "Unauthorized") {
          setError(err.message);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void loadDashboard();

    return () => {
      mounted = false;
    };
  }, [router]);

  const attendance = clampPercent(
    Number(
      reports?.attendance?.overall_percentage ??
        data?.summary.attendance_percentage ??
        0
    )
  );
  const present = Number(reports?.attendance?.present || 0);
  const absent = Number(reports?.attendance?.absent || 0);
  const late = Number(reports?.attendance?.late || 0);
  const excused = Number(reports?.attendance?.excused || 0);

  const expectedFees = Number(reports?.fees?.total_expected_amount || 0);
  const collectedFees = Number(reports?.fees?.total_collected_amount || 0);
  const pendingFees = Number(reports?.fees?.total_pending_amount || 0);
  const feeCollectionPercent = adminFeePercent(reports?.fees?.total_collected_amount, reports?.fees?.total_expected_amount);
  const pendingFeePercent = adminFeePercent(reports?.fees?.total_pending_amount, reports?.fees?.total_expected_amount);

  const classRows = Array.isArray(details?.classes) ? details.classes : [];
  const classPageSize = 5;
  const classQuery = classSearch.trim().toLowerCase();
  const filteredClassRows = classRows.filter(row =>
    (!classFilter || String(row.id) === classFilter) &&
    (!classQuery || `${row.name} ${row.academic_session}`.toLowerCase().includes(classQuery))
  ).sort((a,b) => {
    const order = a.name.localeCompare(b.name, undefined, {numeric:true,sensitivity:"base"}) || a.academic_session.localeCompare(b.academic_session, undefined, {numeric:true}) || a.id-b.id;
    return classDescending ? -order : order;
  });
  const classPageCount = Math.max(1, Math.ceil(filteredClassRows.length/classPageSize));
  const currentClassPage = Math.min(classPage,classPageCount);
  const visibleClassRows = filteredClassRows.slice((currentClassPage-1)*classPageSize,currentClassPage*classPageSize);
  const overallClassAttendance = reports?.attendance?.overall_percentage ?? data?.summary.attendance_percentage;
  const classStats: {label:string;value:string|number;icon:IconName;tone:string}[] = [
    {label:"Total classes",value:data?.summary.total_classes ?? "N/A",icon:"classes",tone:"red"},
    {label:"Registered students",value:data?.summary.total_students ?? "N/A",icon:"students",tone:"blue"},
    {label:"Active enrollments",value:data?.summary.active_enrollments ?? "N/A",icon:"enrollments",tone:"green"},
    {label:"Overall attendance",value:overallClassAttendance == null ? "N/A" : `${Math.round(overallClassAttendance)}%`,icon:"attendance",tone:attendanceTone(overallClassAttendance)},
    {label:"Assignments",value:details?.classes ? classRows.reduce((sum,row)=>sum+row.assignments,0) : "N/A",icon:"assignments",tone:"purple"},
    {label:"Published results",value:details?.classes ? classRows.reduce((sum,row)=>sum+row.published_results,0) : "N/A",icon:"results",tone:"blue"},
  ];
  const recentNotices = useMemo(
    () =>
      [...notices]
        .sort(
          (a, b) =>
            new Date(b.publish_at).getTime() -
            new Date(a.publish_at).getTime()
        )
        .slice(0, 4),
    [notices]
  );

  const attendanceColor = attendanceTone(reports?.attendance?.overall_percentage ?? data?.summary.attendance_percentage);

  const primaryCards = data
    ? [
        {
          label: "Registered Students",
          tone: "blue",
          value: data.summary.total_students,
          hint: "Registered students",
          href: "/college-admin/students",
          icon: "students" as IconName,
        },
        {
          label: "Total Teachers",
          tone: "purple",
          value: data.summary.total_teachers,
          hint: "Faculty members",
          href: "/college-admin/teachers",
          icon: "teachers" as IconName,
        },
        {
          label: "Total Classes",
          tone: "orange",
          value: data.summary.total_classes,
          hint: "Classes in the institution",
          href: "/college-admin/classes",
          icon: "classes" as IconName,
        },
        {
          label: "Overall Attendance",
          tone: attendanceColor,
          value: reports?.attendance?.overall_percentage == null && data.summary.attendance_percentage == null ? "N/A" : `${Math.round(attendance)}%`,
          hint: "Present and late students",
          href: "/college-admin/attendance",
          icon: "attendance" as IconName,
        },
        {
          label: "Fees Collected",
          tone: reports?.fees && collectedTone(collectedFees) === "success" ? "teal" : "neutral",
          value: reports?.fees ? money(reports.fees.total_collected_amount).replace(/\.00$/, "") : "Unavailable",
          hint: "Current academic year",
          href: "/college-admin/fees",
          icon: "fees" as IconName,
        },
        {
          label: "Pending Fees",
          tone: reports?.fees?.total_pending_amount == null || String(reports.fees.total_pending_amount).trim() === "" || !Number.isFinite(Number(reports.fees.total_pending_amount)) ? "neutral" : pendingFees > 0 ? "danger" : "success",
          value: reports?.fees ? money(reports.fees.total_pending_amount).replace(/\.00$/, "") : "Unavailable",
          hint: "Outstanding amount",
          href: "/college-admin/fees",
          icon: "pending" as IconName,
        },
      ]
    : [];

  const snapshotCards = data
    ? [
        ["Parents", data.summary.total_parents, "/college-admin/parents", "parents"],
        ["Sections", data.summary.total_sections, "/college-admin/sections", "sections"],
        ["Subjects", data.summary.total_subjects, "/college-admin/subjects", "subjects"],
        ["Active Enrollments", data.summary.active_enrollments, "/college-admin/enrollments", "enrollments"],
        ["Unique Enrolled Students", data.summary.unique_enrolled_students ?? "N/A", "/college-admin/enrollments", "students"],
        ["Teacher Assignments", data.summary.total_teacher_assignments, "/college-admin/teacher-assignments", "teachers"],
        ["Live Classes", data.summary.total_live_classes, "/college-admin/live-classes", "live"],
        ["Assignments", data.summary.total_assignments, "/college-admin/assignments", "assignments"],
        ["Documents", data.summary.total_documents, "/college-admin/documents", "documents"],
        ["Exams", data.summary.total_exams, "/college-admin/results", "results"],
      ] as [string, string | number, string, IconName][]
    : [];

  const quickActions = [
    ["Add Student", "/college-admin/students/create", "students"],
    ["Add Teacher", "/college-admin/teachers/create", "teachers"],
    ["Create Enrollment", "/college-admin/enrollments/create", "enrollments"],
    ["Assign Teacher", "/college-admin/teacher-assignments/create", "assignments"],
    ["Create Notice", "/college-admin/notices", "documents"],
    ["Generate Report", "/college-admin/reports", "results"],
  ] as [string, string, IconName][];

  const today = new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(new Date());

  if (loading) {
    return (
      <div className="teacher-dashboard college-admin-dashboard-redesign">
        <CollegeAdminSidebar />
        <main className="teacher-dashboard-main">
          <CollegeAdminTopbar
            name={admin.name || admin.username || "College Admin"}
            organization={admin.organization || ""}
          />
          <div className="teacher-dashboard-content">
            <div className="cad-loading-card">Loading dashboard...</div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="teacher-dashboard college-admin-dashboard-redesign">
      <CollegeAdminSidebar />

      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={typeof data?.organization?.name === "string" ? data.organization.name : admin.organization || ""}
        />

        <div className="teacher-dashboard-content cad-page">
          <div className="container-fluid">
            {error && <div className="alert alert-danger" role="alert">{error} <button type="button" className="btn btn-sm btn-outline-danger ms-2" onClick={() => window.location.reload()}>Retry</button></div>}
            {warning && <div className="alert alert-warning" role="status">{warning} <button type="button" className="btn btn-sm btn-outline-secondary ms-2" onClick={() => window.location.reload()}>Retry</button></div>}

            {data && (
              <>
                <section className="cad-welcome">
                  <div>
                    <p className="cad-eyebrow">COLLEGE ADMIN PORTAL</p>
                    <h1>
                      Welcome back, {formatAdminName(admin.name) || admin.username || "Admin"}!
                    </h1>
                    <p>
                      Here&apos;s an overview of your college&apos;s academic activity.
                    </p>
                  </div>
                  <div className="cad-welcome-side">
                    <div className="cad-campus-art" aria-hidden="true"><span><AdminIcon name="classes" size={34} /></span><span><AdminIcon name="classes" size={48} /></span><span><AdminIcon name="classes" size={34} /></span></div>
                    <div className="cad-date">{today}</div>
                  </div>
                </section>

                <section className="cad-kpi-grid">
                  {primaryCards.map((card) => (
                    <Link key={card.label} href={card.href} className={`cad-kpi-card cad-kpi-refined cad-kpi-tone-${card.tone || "neutral"}`}>
                      <div className="cad-icon-box">
                        <AdminIcon name={card.icon} size={20} />
                      </div>
                      <div className="cad-kpi-copy">
                        <span>{card.label}</span>
                        <strong title={String(card.value)} className={String(card.value).length > 10 ? "cad-kpi-long-value" : undefined}>{card.value}</strong>
                        <small>{card.hint}</small>
                      </div>
                    </Link>
                  ))}
                </section>

                <section className="cad-main-grid">
                  <article className="cad-panel cad-attendance-panel">
                    <div className="cad-panel-heading">
                      <div>
                        <span className="cad-panel-icon"><AdminIcon name="attendance" size={18} /></span>
                        <div>
                          <h2>Attendance Overview</h2>
                          <p>Overall attendance includes late records. Ring segments show on-time, late, absent and excused separately.</p>
                        </div>
                      </div>
                      <Link href="/college-admin/attendance">View Details</Link>
                    </div>

                    <div className="cad-attendance-body">
                      <div
                        className="cad-ring"
                        role="img"
                        aria-label={`Attendance records: ${present} on time, ${late} late, ${absent} absent, ${excused} excused`}
                        style={{ background: adminDonutBackground([
                          { value: present, color: "#18b66d" },
                          { value: late, color: "#f7b521" },
                          { value: absent, color: "#ff4f5e" },
                          { value: excused, color: "#98a3b5" },
                        ]) }}
                      >
                        <div className={`cad-ring-inner portal-metric portal-tone-${attendanceColor}`}>
                          <strong>{reports?.attendance?.overall_percentage == null && data.summary.attendance_percentage == null ? "N/A" : `${Math.round(attendance)}%`}</strong>
                          <span>Overall Attendance</span>
                        </div>
                      </div>

                      <div className="cad-attendance-stats">
                        {[
                          ["Present (incl. late)", present + late, "success"],
                          ["Absent", absent, "danger"],
                          ["Late (subset)", late, "warning"],
                          ["Excused", excused, "neutral"],
                        ].map(([label, value, tone]) => (
                          <div
                            className={`cad-stat-tile ${tone}`}
                            key={String(label)}
                          >
                            <span className="cad-stat-dot" />
                            <div>
                              <strong>{value}</strong>
                              <small>{label}</small>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </article>

                  <article className="cad-panel cad-fee-panel">
                    <div className="cad-panel-heading">
                      <div>
                        <span className="cad-panel-icon"><AdminIcon name="fees" size={18} /></span>
                        <div>
                          <h2>Fee Collection Summary</h2>
                          <p>Overview of collected and pending fees.</p>
                        </div>
                      </div>
                      <Link href="/college-admin/fees">View Fees</Link>
                    </div>

                    <div className="cad-fee-body">
                      <div
                        className="cad-fee-ring"
                        role="img"
                        aria-label={`Fee collection: ${money(collectedFees)} collected, ${money(pendingFees)} pending`}
                        style={{ background: adminDonutBackground([
                          { value: collectedFees, color: "#15803d" },
                          { value: pendingFees, color: "#f59e0b" },
                        ]) }}
                      >
                        <div>
                          <strong>{reports?.fees ? money(expectedFees) : "Unavailable"}</strong>
                          <span>Total Fees</span>
                        </div>
                      </div>

                      <div className="cad-fee-legend">
                        <div>
                          <span className="cad-legend-dot collected" />
                          <span>Collected Fees</span>
                          <strong>{reports?.fees ? money(collectedFees) : "Unavailable"}</strong>
                          <small>{formatAdminPercent(feeCollectionPercent)}</small>
                        </div>
                        <div>
                          <span className="cad-legend-dot pending" />
                          <span>Pending Fees</span>
                          <strong>{reports?.fees ? money(pendingFees) : "Unavailable"}</strong>
                          <small>{formatAdminPercent(pendingFeePercent)}</small>
                        </div>
                      </div>
                    </div>
                  </article>

                  <article className="cad-panel cad-actions-panel">
                    <div className="cad-panel-heading">
                      <div>
                        <span className="cad-panel-icon"><AdminIcon name="actions" size={18} /></span>
                        <div>
                          <h2>Quick Actions</h2>
                          <p>Perform common administrative tasks quickly.</p>
                        </div>
                      </div>
                    </div>

                    <div className="cad-actions-grid">
                      {quickActions.map(([label, href, icon]) => (
                        <Link href={href} key={href} className="cad-action-tile">
                          <span className="cad-action-icon"><AdminIcon name={icon} size={18} /></span>
                          <strong>{label}</strong>
                          <span className="cad-action-arrow">→</span>
                        </Link>
                      ))}
                    </div>
                  </article>
                </section>

                <section className="cad-secondary-grid">
                  <article className="cad-panel cad-table-panel cad-class-performance">
                    <div className="cad-panel-heading compact cad-class-heading">
                      <div>
                        <span className="cad-panel-icon"><AdminIcon name="classes" size={18} /></span>
                        <div><h2>Class-Wise Performance</h2><p>Track class enrollment, attendance and academic activity.</p></div>
                      </div>
                      <Link href="/college-admin/reports">View All →</Link>
                    </div>
                    <div className="cad-class-stats" aria-label="Institution and class summary">
                      {classStats.map(stat=><div className={`cad-class-stat tone-${stat.tone}`} key={stat.label}>
                        <span className="cad-class-stat-icon"><AdminIcon name={stat.icon} size={18}/></span>
                        <div><strong>{stat.value}</strong><small>{stat.label}</small></div>
                      </div>)}
                    </div>
                    <div className="cad-class-toolbar">
                      <span className="cad-class-count" role="status">{filteredClassRows.length} of {classRows.length} classes</span>
                      <div className="cad-class-filters">
                        <div className="cad-class-search"><AdminIcon name="search" size={16}/><input type="search" aria-label="Search classes or sessions" placeholder="Search class or session..." value={classSearch} onChange={e=>{setClassSearch(e.target.value);setClassPage(1);}}/></div>
                        <select aria-label="Filter by class" value={classFilter} onChange={e=>{setClassFilter(e.target.value);setClassPage(1);}}>
                          <option value="">All Classes</option>
                          {classRows.map(row=><option key={row.id} value={row.id}>{row.name} · {row.academic_session}</option>)}
                        </select>
                      </div>
                    </div>
                    <div className="table-responsive cad-class-table-wrap">
                      <table className="table cad-table cad-class-table align-middle mb-0">
                        <thead><tr>
                          <th scope="col" aria-sort={classDescending?"descending":"ascending"}><button type="button" className="cad-class-sort" onClick={()=>{setClassDescending(v=>!v);setClassPage(1);}}><AdminIcon name="subjects" size={15}/> Class <span aria-hidden="true">{classDescending?"↓":"↑"}</span></button></th>
                          {([{label:"Students",icon:"students"},{label:"Enrollments",icon:"enrollments"},{label:"Attendance",icon:"attendance"},{label:"Assignments",icon:"assignments"},{label:"Results",icon:"results"}] as {label:string;icon:IconName}[]).map(col=><th scope="col" key={col.label}><span className="cad-class-column"><AdminIcon name={col.icon} size={15}/>{col.label}</span></th>)}
                          <th scope="col">Actions</th>
                        </tr></thead>
                        <tbody>
                          {visibleClassRows.length?visibleClassRows.map(row=>{
                            const value=row.students===0?null:row.attendance_percentage;
                            const tone=attendanceTone(value);
                            return <tr key={row.id}>
                              <td><div className="cad-class-identity"><span className={`cad-class-row-icon tone-${["blue","purple","green","red"][Math.abs(row.id)%4]}`}><AdminIcon name="subjects" size={17}/></span><div><strong>{row.name}</strong><small>{row.academic_session}</small></div></div></td>
                              <td>{row.students}</td><td>{row.active_enrollments??"N/A"}</td>
                              <td><span className={`cad-class-attendance tone-${tone}`}>{tone==="neutral"?"N/A":`${Math.round(value!)}%`}</span></td>
                              <td>{row.assignments}</td><td>{row.published_results}</td>
                              <td><Link className="cad-class-view" href={`/college-admin/reports?classroom=${row.id}`} aria-label={`View report for ${row.name}, ${row.academic_session}`} title="View class report"><AdminIcon name="view" size={16}/></Link></td>
                            </tr>;
                          }):<tr><td colSpan={7} className="cad-empty-cell">{classRows.length?"No matching classes.":"No class analytics available yet."}</td></tr>}
                        </tbody>
                      </table>
                    </div>
                    <div className="cad-class-footer">
                      <small>Students are unique within each class; enrollment counts include all active registrations.</small>
                      <div className="cad-class-pagination">
                        <span>{filteredClassRows.length?(currentClassPage-1)*classPageSize+1:0}–{Math.min(currentClassPage*classPageSize,filteredClassRows.length)} of {filteredClassRows.length}</span>
                        <button type="button" disabled={currentClassPage<=1} onClick={()=>setClassPage(currentClassPage-1)} aria-label="Previous classes">‹</button>
                        <button type="button" disabled={currentClassPage>=classPageCount} onClick={()=>setClassPage(currentClassPage+1)} aria-label="Next classes">›</button>
                      </div>
                    </div>
                  </article>

                  <article className="cad-panel cad-recent-payments cad-recent-card">
                    <div className="cad-panel-heading compact">
                      <div>
                        <span className="cad-panel-icon"><AdminIcon name="fees" size={18}/></span>
                        <div><h2>Recent Payments</h2><p>Latest fee payment activity.</p></div>
                      </div>
                      <Link href="/college-admin/fees">View All →</Link>
                    </div>
                    {data.recent_payments?.length ? (
                      <div className="cad-payment-list" role="table" aria-label="Recent fee payments">
                        <div className="cad-payment-header" role="row">
                          <span role="columnheader">Student</span><span role="columnheader">Date</span><span role="columnheader">Method</span><span role="columnheader">Amount</span>
                        </div>
                        {data.recent_payments.slice(0,4).map(payment=>(
                          <div className="cad-payment-row" role="row" key={payment.id}>
                            <div role="cell" className="cad-payment-student"><span className="cad-payment-mobile-label" aria-hidden="true">Student</span><strong>{formatAdminName(payment.student_name)}</strong></div>
                            <div role="cell" className="cad-payment-date"><span className="cad-payment-mobile-label" aria-hidden="true">Date</span>{formatDate(payment.payment_date)}</div>
                            <div role="cell" className="cad-payment-method"><span className="cad-payment-mobile-label" aria-hidden="true">Method</span>{formatUiLabel(payment.payment_method)}</div>
                            <div role="cell" className="cad-payment-amount"><span className="cad-payment-mobile-label" aria-hidden="true">Amount</span><strong>{money(payment.amount)}</strong></div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="cad-empty-state compact cad-recent-empty">
                        <strong>No recorded payments yet</strong><Link href="/college-admin/fees">Open Fees</Link>
                      </div>
                    )}
                  </article>

                  <article className="cad-panel cad-notices cad-recent-card">
                    <div className="cad-panel-heading compact">
                      <div>
                        <span className="cad-panel-icon"><AdminIcon name="notices" size={18}/></span>
                        <div><h2>Recent Notices</h2><p>Latest announcements for students and staff.</p></div>
                      </div>
                      <Link href="/college-admin/notices">View All →</Link>
                    </div>
                    <div className="cad-notice-list cad-recent-notice-list">
                      {recentNotices.length ? recentNotices.map(notice=>{
                        const status=noticeStatus(notice);
                        const preview=notice.message?.replace(/\s+/g," ").trim() || "";
                        return <Link href="/college-admin/notices" className="cad-recent-notice" key={notice.id}>
                          <span className={`cad-recent-notice-dot ${status.className}`} title={status.label} aria-label={status.label} role="img"/>
                          <div className="cad-recent-notice-copy">
                            <strong>{notice.title}</strong>
                            <small>{[formatUiLabel(notice.audience),preview].filter(Boolean).join(" — ") || status.label}</small>
                          </div>
                          <span className="cad-recent-notice-date">{formatDate(notice.publish_at)}</span>
                          <span className="cad-recent-notice-arrow" aria-hidden="true">›</span>
                        </Link>;
                      }) : <div className="cad-empty-state compact cad-recent-empty"><strong>No notices available</strong><Link href="/college-admin/notices">Create Notice</Link></div>}
                    </div>
                  </article>
                </section>

                <section className="cad-panel cad-analytics-panel">
                  <div className="cad-panel-heading compact">
                    <div>
                      <span className="cad-panel-icon"><AdminIcon name="results" size={18} /></span>
                      <div>
                        <h2>Reports & Analytics</h2>
                        <p>Current visual snapshot of your institution&apos;s performance.</p>
                      </div>
                    </div>
                    <Link href="/college-admin/reports">Open Reports →</Link>
                  </div>

                  <div className="cad-analytics-grid">
                    <div className="cad-mini-chart portal-metric portal-tone-info">
                      <span>Students</span>
                      <strong>{data.summary.total_students}</strong>
                      <div className="cad-bar-track"><i style={{ width: "72%" }} /></div>
                      <small>Registered students</small>
                    </div>
                    <div className={`cad-mini-chart portal-metric portal-tone-${attendanceColor}`}>
                      <span>Attendance</span>
                      <strong>{reports?.attendance?.overall_percentage == null && data.summary.attendance_percentage == null ? "N/A" : `${Math.round(attendance)}%`}</strong>
                      <div className="cad-bar-track"><i style={{ width: `${attendance}%` }} /></div>
                      <small>Overall attendance</small>
                    </div>
                    <div className={`cad-mini-chart portal-metric portal-tone-${reports?.fees ? collectedTone(collectedFees) : "neutral"}`}>
                      <span>Fee Collection</span>
                      <strong>{formatAdminPercent(feeCollectionPercent)}</strong>
                      <div className="cad-bar-track"><i style={{ width: `${feeCollectionPercent ?? 0}%` }} /></div>
                      <small>{reports?.fees ? `${money(collectedFees)} collected` : "Fee report unavailable"}</small>
                    </div>
                    <div className="cad-mini-chart portal-metric portal-tone-info">
                      <span>Classes</span>
                      <strong>{data.summary.total_classes}</strong>
                      <div className="cad-bar-track"><i style={{ width: data.summary.total_classes ? "68%" : "0%" }} /></div>
                      <small>{data.summary.total_sections} sections</small>
                    </div>
                  </div>
                </section>

                <section className="cad-panel cad-snapshot-panel">
                  <div className="cad-panel-heading compact">
                    <div>
                      <span className="cad-panel-icon"><AdminIcon name="classes" size={18} /></span>
                      <div>
                        <h2>Institution Snapshot</h2>
                        <p>Quick access to the rest of your existing dashboard metrics.</p>
                      </div>
                    </div>
                  </div>
                  <div className="cad-snapshot-grid">
                    {snapshotCards.map(([label, value, href, icon]) => (
                      <Link href={href} key={href} className="cad-snapshot-card">
                        <span className="cad-snapshot-icon"><AdminIcon name={icon} size={18} /></span>
                        <div>
                          <small>{label}</small>
                          <strong>{value}</strong>
                        </div>
                      </Link>
                    ))}
                  </div>
                </section>

                <section className="cad-activity-grid">
                  <div className="cad-panel">
                    <div className="cad-panel-heading compact">
                      <div><h2>Recent Live Classes</h2></div>
                      <Link href="/college-admin/live-classes">View All</Link>
                    </div>
                    {data.recent_live_classes.length ? (
                      data.recent_live_classes.slice(0, 3).map((item) => (
                        <div className="cad-activity-row" key={`${item.title}-${item.class_date}-${item.start_time}`}>
                          <div><strong>{item.title}</strong><small>{contextLine(item)}</small></div>
                          <span>{formatDate(item.class_date)} {formatTime12Hour(typeof item.start_time === "string" ? item.start_time : null)}</span>
                        </div>
                      ))
                    ) : <div className="cad-empty-state compact">No recent live classes.</div>}
                  </div>

                  <div className="cad-panel">
                    <div className="cad-panel-heading compact">
                      <div><h2>Recent Assignments</h2></div>
                      <Link href="/college-admin/assignments">View All</Link>
                    </div>
                    {data.recent_assignments.length ? (
                      data.recent_assignments.slice(0, 3).map((item) => (
                        <div className="cad-activity-row" key={`${item.title}-${item.created_at}`}>
                          <div><strong>{item.title}</strong><small>{contextLine(item)}</small></div>
                          <span>Due {formatDate(item.due_date)}</span>
                        </div>
                      ))
                    ) : <div className="cad-empty-state compact">No recent assignments.</div>}
                  </div>

                  <div className="cad-panel">
                    <div className="cad-panel-heading compact">
                      <div><h2>Recent Documents</h2></div>
                      <Link href="/college-admin/documents">View All</Link>
                    </div>
                    {data.recent_documents.length ? (
                      data.recent_documents.slice(0, 3).map((item) => (
                        <div className="cad-activity-row" key={`${item.title}-${item.created_at}`}>
                          <div><strong>{item.title}</strong><small>{typeof item.document_type === "string" ? item.document_type.replace(/_/g, " ") : "Document"}</small></div>
                          <span>{formatDate(item.published_at || item.created_at)}</span>
                        </div>
                      ))
                    ) : <div className="cad-empty-state compact">No recent documents.</div>}
                  </div>

                  <div className="cad-panel">
                    <div className="cad-panel-heading compact">
                      <div><h2>Recent Exams / Results</h2></div>
                      <Link href="/college-admin/results">View All</Link>
                    </div>
                    {data.recent_exams.length ? (
                      data.recent_exams.slice(0, 3).map((item) => (
                        <div className="cad-activity-row" key={`${item.name}-${item.exam_date}`}>
                          <div><strong>{item.name}</strong><small>{item.classroom_name} - {item.section_name}</small></div>
                          <span>{item.results_entered} results</span>
                        </div>
                      ))
                    ) : <div className="cad-empty-state compact">No recent exams or results.</div>}
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
