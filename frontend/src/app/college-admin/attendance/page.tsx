"use client";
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
            <div className="d-flex justify-content-between align-items-center mb-4">
              <div>
                <h2 className="fw-bold mb-1">Attendance</h2>
                <p className="text-muted mb-0">
                  Monitor attendance across your institution.
                </p>
              </div>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            <div className="row g-3 mb-4">
              {[
                ["Total Sessions", summary?.total_sessions ?? 0],
                ["Attendance Records", summary?.total_records ?? 0],
                ["Present (incl. late)", (summary?.present ?? 0) + (summary?.late ?? 0)],
                ["Absent", summary?.absent ?? 0],
                ["Late (subset)", summary?.late ?? 0],
                ["Overall Attendance", summary?.attendance_percentage == null ? "N/A" : `${summary.attendance_percentage}%`],
              ].map(([label, value]) => (
                <div key={label} className="col-xl-2 col-md-4 col-6">
                  <div className="card border-0 shadow-sm h-100">
                    <div className="card-body">
                      <div className="text-muted small">{label}</div>
                      <div className="fs-4 fw-bold">{value}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="card border-0 shadow-sm mb-4">
              <div className="card-body">
                <div className="row g-3">
                  <div className="col-lg-2 col-md-4">
                    <SearchableSelect searchLabel="Search academic sessions"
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

                  <div className="col-lg-2 col-md-4">
                    <SearchableSelect searchLabel="Search classes"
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

                  <div className="col-lg-2 col-md-4">
                    <SearchableSelect searchLabel="Search sections"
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

                  <div className="col-lg-2 col-md-4">
                    <SearchableSelect searchLabel="Search subjects"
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

                  <div className="col-lg-2 col-md-4">
                    <SearchableSelect searchLabel="Search teachers"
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

                  <div className="col-lg-2 col-md-4">
                    <input
                      className="form-control"
                      type="date"
                      value={date}
                      aria-label="Single attendance date" onChange={(event) => {setDate(event.target.value); setDateFrom(""); setDateTo("");}}
                    />
                  </div>

                  <div className="col-lg-2 col-md-4">
                    <label className="form-label" htmlFor="attendance-date-from">From</label>
                    <input id="attendance-date-from" className="form-control" type="date" value={dateFrom}
                      max={dateTo || undefined} onChange={event => {setDateFrom(event.target.value); setDate("");}} />
                  </div>
                  <div className="col-lg-2 col-md-4">
                    <label className="form-label" htmlFor="attendance-date-to">To</label>
                    <input id="attendance-date-to" className="form-control" type="date" value={dateTo}
                      min={dateFrom || undefined} onChange={event => {setDateTo(event.target.value); setDate("");}} />
                  </div>
                  <div className="col-12 d-flex gap-2">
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

            <div className="card border-0 shadow-sm">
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
