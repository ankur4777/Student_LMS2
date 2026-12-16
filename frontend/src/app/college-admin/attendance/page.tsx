"use client";
import AttendanceExport from "@/components/attendance/AttendanceExport";
import SearchableSelect from "@/components/common/SearchableSelect";

import { formatAdminDate, formatAdminTime as formatTime } from "@/utils/adminFormat";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";

import "../../teacher/dashboard/dashboard.css";
import "../detail-pages.css";
import "../manage-pages.css";
import ManagementSummary from "@/components/college-admin/ManagementSummary";
import AdminIcon from "@/components/college-admin/AdminIcon";

const API_BASE = getApiBaseUrl();

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface FilterOption {
  id: number;
  name: string;
  class_id?: number;
  academic_session_id?: number;
}

interface SetupData {
  academic_sessions: FilterOption[];
  classes: FilterOption[];
  sections: FilterOption[];
  subjects: FilterOption[];
  teachers: FilterOption[];
}

interface Summary {
  total_sessions: number;
  total_records: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  attendance_percentage: number | null;
}

interface AttendanceSession {
  id: number;
  date: string;
  start_time: string | null;
  teacher_id: number;
  teacher_name: string;
  subject_id: number;
  subject_name: string;
  class_id: number;
  class_name: string;
  section_id: number;
  section_name: string;
  academic_session_id: number;
  topic: string;
  present: number;
  absent: number;
  late: number;
  excused: number;
  attendance_percentage: number | null;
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


export default function CollegeAdminAttendancePage() {
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [setup, setSetup] = useState<SetupData>({
    academic_sessions: [],
    classes: [],
    sections: [],
    subjects: [],
    teachers: [],
  });
  const [summary, setSummary] = useState<Summary | null>(null);
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [academicSession, setAcademicSession] = useState("");
  const [classroom, setClassroom] = useState("");
  const [section, setSection] = useState("");
  const [subject, setSubject] = useState("");
  const [teacher, setTeacher] = useState("");
  const [date, setDate] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [applied, setApplied] = useState({academicSession:"",classroom:"",section:"",subject:"",teacher:"",date:"",dateFrom:"",dateTo:""});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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
      throw new Error(result.detail || "Unable to load attendance.");
    }

    return result;
  }, [clearSession, router]);

  const buildUrl = useCallback((path: string) => {
    const url = new URL(`${API_BASE}${path}`, window.location.origin);
    const {academicSession,classroom,section,subject,teacher,date,dateFrom,dateTo} = applied;

    if (academicSession) {
      url.searchParams.set("academic_session", academicSession);
    }
    if (classroom) {
      url.searchParams.set("class", classroom);
    }
    if (section) {
      url.searchParams.set("section", section);
    }
    if (subject) {
      url.searchParams.set("subject", subject);
    }
    if (teacher) {
      url.searchParams.set("teacher", teacher);
    }
    if (date) url.searchParams.set("date", date);
    if (dateFrom) url.searchParams.set("date_from", dateFrom);
    if (dateTo) url.searchParams.set("date_to", dateTo);

    return url.toString();
  }, [applied]);

  useEffect(() => {
    let current = true;
    fetchJson(`${API_BASE}/api/attendance/college-admin/setup/`)
      .then(result => { if (current) setSetup(result); })
      .catch(err => { if (current && err instanceof Error && err.message !== "Unauthorized") setError(err.message); });
    return () => { current = false; };
  }, [fetchJson]);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError("");
    Promise.all([
      fetchJson(buildUrl("/api/attendance/college-admin/summary/")),
      fetchJson(buildUrl("/api/attendance/college-admin/sessions/")),
    ]).then(([summaryResult, sessionsResult]) => {
      if (current) { setSummary(summaryResult); setSessions(sessionsResult.sessions || []); }
    }).catch(err => {
      if (current && err instanceof Error && err.message !== "Unauthorized") setError(err.message);
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [buildUrl, fetchJson]);

  const visibleClasses = setup.classes.filter(
    item => !academicSession || String(item.academic_session_id) === academicSession
  );
  const visibleSections = setup.sections.filter(
    item => (!academicSession || String(item.academic_session_id) === academicSession) &&
      (!classroom || String(item.class_id) === classroom)
  );
  const visibleSubjects = setup.subjects.filter(
    item => (!academicSession || String(item.academic_session_id) === academicSession) &&
      (!classroom || String(item.class_id) === classroom)
  );
  const academicSessionName = (id?: number) =>
    setup.academic_sessions.find(item => item.id === id)?.name || "Other session";
  const className = (id?: number) =>
    setup.classes.find(item => item.id === id)?.name || "Other class";

  const resetFilters = () => {
    setAcademicSession(""); setClassroom(""); setSection(""); setSubject(""); setTeacher("");
    setDate(""); setDateFrom(""); setDateTo("");
    setApplied({academicSession:"",classroom:"",section:"",subject:"",teacher:"",date:"",dateFrom:"",dateTo:""});
  };

  const applyFilters = () => {
    if (dateFrom && dateTo && dateFrom > dateTo) {
      setError("From date cannot be later than To date.");
      return;
    }
    setApplied({academicSession,classroom,section,subject,teacher,date,dateFrom,dateTo});
  };

  async function filteredAttendanceReport() {
    const [summaryResult,sessionsResult]=await Promise.all([
      fetchJson(buildUrl("/api/attendance/college-admin/summary/")),
      fetchJson(buildUrl("/api/attendance/college-admin/sessions/")),
    ]);
    const data=summaryResult as Summary;
    const rows=(sessionsResult.sessions||[]) as AttendanceSession[];
    if(!rows.length)throw new Error("No attendance sessions match the applied filters.");
    const optionName=(options:FilterOption[],id:string)=>id?(options.find(item=>String(item.id)===id)?.name||id):"All";
    return {
      title:"College Attendance Session Report",filename:"college-attendance-sessions",
      details:[["College",admin.organization||""],["Academic Session",optionName(setup.academic_sessions,applied.academicSession)],["Class",optionName(setup.classes,applied.classroom)],["Section",optionName(setup.sections,applied.section)],["Subject",optionName(setup.subjects,applied.subject)],["Teacher",optionName(setup.teachers,applied.teacher)],["Date",applied.date||"All"],["From",applied.dateFrom||"All"],["To",applied.dateTo||"All"],["Total Sessions",data.total_sessions],["Attendance Records",data.total_records],["Present (including late)",data.present+data.late],["Late (subset)",data.late],["Absent",data.absent],["Excused",data.excused],["Overall Attendance",data.attendance_percentage==null?"N/A":`${data.attendance_percentage}%`]],
      headers:["Date","Start Time","Teacher","Subject","Class","Section","Topic","Present (incl. late)","Absent","Late (subset)","Excused","Attendance %"],
      rows:rows.map(session=>[session.date,session.start_time,session.teacher_name,session.subject_name,session.class_name,session.section_name,session.topic,session.present+session.late,session.absent,session.late,session.excused,session.attendance_percentage==null?"N/A":`${session.attendance_percentage}%`]),
      landscape:true,
    };
  }

  return (
    <div className="teacher-dashboard college-admin-module-ui ca-attendance-page college-detail-redesign college-manage-redesign manage-attendance">
      <CollegeAdminSidebar />

      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={admin.organization || ""}
        />

        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-4">
              <div>
                <h2 className="fw-bold mb-1">Attendance</h2>
                <p className="text-muted mb-0">
                  Monitor attendance across your institution.
                </p>
              </div>
              <AttendanceExport disabled={loading} getReport={filteredAttendanceReport} hint="Exports the applied filters. Apply changes before downloading."/>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            <ManagementSummary items={[
 {label:"Total Sessions",value:summary?.total_sessions ?? 0,icon:"calendar",tone:"blue"},
 {label:"Attendance Records",value:summary?.total_records ?? 0,icon:"documents",tone:"purple"},
 {label:"Present (incl. late)",value:(summary?.present ?? 0)+(summary?.late ?? 0),icon:"status",tone:"green"},
 {label:"Absent",value:summary?.absent ?? 0,icon:"students",tone:"red"},
 {label:"Late (subset)",value:summary?.late ?? 0,icon:"pending",tone:"amber"},
 {label:"Overall Attendance",value:summary?.attendance_percentage == null ? "N/A" : `${summary.attendance_percentage}%`,icon:"attendance",tone:summary?.attendance_percentage == null ? "slate" : summary.attendance_percentage >= 80 ? "green" : summary.attendance_percentage >= 60 ? "amber" : "red"}
]}/>

            <div className="card border-0 shadow-sm mb-4 management-filter-card">
              <div className="card-body">
                <h5 className="management-filter-heading"><AdminIcon name="search" size={17}/> Filters</h5><div className="management-filter-grid">
                  <div className="management-filter-field">
                    <label className="form-label" htmlFor="attendance-filter-academic-sessions">Academic Session</label><SearchableSelect id="attendance-filter-academic-sessions" compactSearch searchLabel="Search academic sessions"
                      className="form-select"
                      value={academicSession}
                      onChange={(event) => {
                        setAcademicSession(event.target.value);
                        setClassroom("");
                        setSection("");
                        setSubject("");
                      }}
                    >
                      <option value="">Academic Session</option>
                      {setup.academic_sessions.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </SearchableSelect>
                  </div>

                  <div className="management-filter-field">
                    <label className="form-label" htmlFor="attendance-filter-classes">Class</label><SearchableSelect id="attendance-filter-classes" compactSearch searchLabel="Search classes"
                      className="form-select"
                      value={classroom}
                      onChange={(event) => {
                        setClassroom(event.target.value);
                        setSection("");
                        setSubject("");
                      }}
                    >
                      <option value="">Class</option>
                      {visibleClasses.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}{!academicSession ? ` — ${academicSessionName(item.academic_session_id)}` : ""}
                        </option>
                      ))}
                    </SearchableSelect>
                  </div>

                  <div className="management-filter-field">
                    <label className="form-label" htmlFor="attendance-filter-sections">Section</label><SearchableSelect id="attendance-filter-sections" compactSearch searchLabel="Search sections"
                      className="form-select"
                      value={section}
                      onChange={(event) => setSection(event.target.value)}
                    >
                      <option value="">Section</option>
                      {visibleSections.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}{!classroom ? ` — ${className(item.class_id)} (${academicSessionName(item.academic_session_id)})` : ""}
                        </option>
                      ))}
                    </SearchableSelect>
                  </div>

                  <div className="management-filter-field">
                    <label className="form-label" htmlFor="attendance-filter-subjects">Subject</label><SearchableSelect id="attendance-filter-subjects" compactSearch searchLabel="Search subjects"
                      className="form-select"
                      value={subject}
                      onChange={(event) => setSubject(event.target.value)}
                    >
                      <option value="">Subject</option>
                      {visibleSubjects.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}{!classroom ? ` — ${className(item.class_id)}` : ""}
                        </option>
                      ))}
                    </SearchableSelect>
                  </div>

                  <div className="management-filter-field">
                    <label className="form-label" htmlFor="attendance-filter-teachers">Teacher</label><SearchableSelect id="attendance-filter-teachers" compactSearch searchLabel="Search teachers"
                      className="form-select"
                      value={teacher}
                      onChange={(event) => setTeacher(event.target.value)}
                    >
                      <option value="">Teacher</option>
                      {setup.teachers.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </SearchableSelect>
                  </div>

                  <div className="management-filter-field">
                    <label className="form-label" htmlFor="attendance-single-date">Exact Date</label><input id="attendance-single-date"
                      className="form-control"
                      type="date"
                      value={date}
                      aria-label="Single attendance date" onChange={(event) => {setDate(event.target.value); setDateFrom(""); setDateTo("");}}
                    />
                  </div>

                  <div className="management-filter-field">
                    <label className="form-label" htmlFor="attendance-date-from">From</label>
                    <input id="attendance-date-from" className="form-control" type="date" value={dateFrom}
                      max={dateTo || undefined} onChange={event => {setDateFrom(event.target.value); setDate("");}} />
                  </div>
                  <div className="management-filter-field">
                    <label className="form-label" htmlFor="attendance-date-to">To</label>
                    <input id="attendance-date-to" className="form-control" type="date" value={dateTo}
                      min={dateFrom || undefined} onChange={event => {setDateTo(event.target.value); setDate("");}} />
                  </div>
                  <div className="management-filter-actions">
                    <button type="button" className="btn btn-primary" onClick={applyFilters}>
                      Apply Filters
                    </button>
                    <button type="button" className="btn btn-outline-secondary" onClick={resetFilters}>
                      Reset Filters
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="card border-0 shadow-sm management-list-card"><div className="manage-directory-heading"><h5 className="college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="attendance" size={17}/></span><span>Attendance Sessions</span></h5></div>
              <div className="card-body">
                {loading ? (
                  <div className="p-4">Loading attendance...</div>
                ) : sessions.length === 0 ? (
                  <div className="text-center text-muted py-5">
                    No attendance sessions found.
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table align-middle college-admin-attendance-table college-detail-table">
                      <thead>
                        <tr>
                          <th scope="col">Date</th>
                          <th scope="col">Teacher</th>
                          <th scope="col">Subject</th>
                          <th scope="col">Class / Section</th>
                          <th scope="col">Topic</th>
                          <th scope="col">Present (Including Late)</th>
                          <th scope="col">Absent</th>
                          <th scope="col">Late (Subset)</th>
                          <th scope="col">Attendance %</th>
                          <th scope="col">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sessions.map((session) => (
                          <tr key={session.id}>
                            <td>
                              <span className="text-nowrap">{formatAdminDate(session.date)}</span>
                              {session.start_time && <div className="small text-muted text-nowrap">{formatTime(session.start_time)}</div>}
                            </td>
                            <td>
                              <Link
                                className="lms-entity-link"
                                href={`/college-admin/teachers/${session.teacher_id}`}
                              >
                                {session.teacher_name}
                              </Link>
                            </td>
                            <td>
                              <Link
                                className="lms-entity-link"
                                href={`/college-admin/subjects/${session.subject_id}/edit`}
                              >
                                {session.subject_name}
                              </Link>
                            </td>
                            <td>
                              <Link
                                className="lms-entity-link"
                                href={`/college-admin/classes/${session.class_id}/edit`}
                              >
                                {session.class_name}
                              </Link>{" "}
                              /{" "}
                              <Link
                                className="lms-entity-link lms-entity-link-muted"
                                href={`/college-admin/classes/${session.class_id}/edit`}
                              >
                                {session.section_name}
                              </Link>
                            </td>
                            <td>{session.topic || "No topic entered"}</td>
                            <td>{session.present + session.late}</td>
                            <td>{session.absent}</td>
                            <td>{session.late}</td>
                            <td>{session.attendance_percentage == null ? "N/A" : `${session.attendance_percentage}%`}</td>
                            <td>
                              <Link
                                href={`/college-admin/attendance/sessions/${session.id}`}
                                className="btn btn-outline-primary btn-sm"
                              >
                                View
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
