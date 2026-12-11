"use client";
import AdminIcon from "@/components/college-admin/AdminIcon";
import ManagementSummary from "@/components/college-admin/ManagementSummary";

import { formatAdminName as formatPortalName } from "@/utils/adminFormat";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import TeacherSidebar from "@/components/teacher/TeacherSidebar";
import TeacherTopbar from "@/components/teacher/TeacherTopbar";

import "../dashboard/dashboard.css";

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/$/, "");

interface TeacherUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface TeacherStudent {
  student_profile_id: number;
  student_user_id: number;
  name: string;
  username: string;
  email: string;
  phone: string;
  address: string;
  admission_number: string;
  roll_number: string;
  classroom_name: string;
  section_name: string;
  academic_session: string;
  subjects: string[];
}

function getSavedTeacher() {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    return JSON.parse(localStorage.getItem("teacher_user") || "{}");
  } catch {
    return {};
  }
}

export default function TeacherStudentsPage() {
  const router = useRouter();
  const [teacher] = useState<TeacherUser>(getSavedTeacher);
  const [students, setStudents] = useState<TeacherStudent[]>([]);
  const [allStudents, setAllStudents] = useState<TeacherStudent[]>([]);
  const [classFilter, setClassFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [search, setSearch] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const clearSession = useCallback(() => {
    localStorage.removeItem("teacher_access_token");
    localStorage.removeItem("teacher_refresh_token");
    localStorage.removeItem("teacher_user");
  }, []);

  const loadStudents = useCallback(
    async (query = "") => {
      const token = localStorage.getItem("teacher_access_token");

      if (!token) {
        router.replace("/teacher/login");
        return;
      }

      try {
        setLoading(true);
        setError("");

        const params = new URLSearchParams();
        if (query.trim()) {
          params.set("search", query.trim());
        }

        const url = `${API_BASE}/api/accounts/teacher/students/${
          params.toString() ? `?${params.toString()}` : ""
        }`;

        const response = await fetch(url, {
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
        });

        if (response.status === 401) {
          clearSession();
          router.replace("/teacher/login");
          return;
        }

        const contentType = response.headers.get("content-type") || "";

        if (!contentType.includes("application/json")) {
          throw new Error(
            "Student data is temporarily unavailable. Please refresh the page."
          );
        }

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result?.detail || "Unable to load students.");
        }

        const rows: TeacherStudent[] = Array.isArray(result.students) ? result.students : [];
        setStudents(rows);
        if (!query.trim()) setAllStudents(rows);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to load students."
        );
      } finally {
        setLoading(false);
      }
    },
    [clearSession, router]
  );

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmittedSearch(search.trim());
    void loadStudents(search);
  };

  const clearSearch = () => {
    setSearch("");
    setSubmittedSearch("");
    setClassFilter("");
    setSubjectFilter("");
    void loadStudents("");
  };

  const classKey = (student: TeacherStudent) => JSON.stringify([student.academic_session, student.classroom_name, student.section_name]);
  const classOptions = Array.from(new Map(allStudents.map(student => [classKey(student), [student.classroom_name, student.section_name, student.academic_session].filter(Boolean).join(" / ")])).entries());
  const subjectOptions = Array.from(new Set(allStudents.flatMap(student => student.subjects || []))).sort();
  const visibleStudents = students.filter(student => (!classFilter || classKey(student) === classFilter) && (!subjectFilter || (student.subjects || []).includes(subjectFilter)));
  const hasFilters = !!(search || submittedSearch || classFilter || subjectFilter);
  const searchDisabled = loading || (!allStudents.length && !submittedSearch);

  return (
    <div className="teacher-dashboard teacher-management-refresh tm-students">
      <TeacherSidebar />

      <main className="teacher-dashboard-main">
        <TeacherTopbar
          name={teacher.name || teacher.username || "Teacher"}
          organization={teacher.organization || ""}
        />

        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap mb-4">
              <div>
                <h2 className="fw-bold mb-1">My Students</h2>
                <p className="text-muted mb-0">
                  Students you currently teach, based on your subject and section assignments.
                </p>
              </div>

              <span className="badge bg-primary fs-6">
                {visibleStudents.length} {visibleStudents.length === 1 ? "Student" : "Students"}
              </span>
            </div>

            <ManagementSummary items={[{label:"Total Students",value:loading?"—":new Set(allStudents.map(item=>item.student_profile_id)).size,icon:"students",tone:"blue"},{label:"Assigned Class / Sections",value:loading?"—":classOptions.length,icon:"classes",tone:"purple"},{label:"Subjects I Teach (with students)",value:loading?"—":subjectOptions.length,icon:"subjects",tone:"blue"}]}/>
            <div className="card border-0 shadow-sm mb-4">
              <div className="card-body">
                <h5 className="tm-heading"><span className="tm-heading-icon"><AdminIcon name="search" size={17}/></span>Student Filters</h5><form
                  className="tm-student-search"
                  onSubmit={handleSearch}
                >
                  <div className="tm-search-input"><AdminIcon name="search" size={17}/><input id="tm-student-search" type="search"
                    className="form-control flex-grow-1"
                    
                    disabled={searchDisabled}
                    aria-label="Search students"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search name, admission or roll no."
                  /></div>
                  <button className="btn btn-primary" type="submit" disabled={searchDisabled}>
                    <AdminIcon name="search" size={15}/> Search
                  </button>
                  {hasFilters && (
                    <button
                      className="btn btn-outline-secondary"
                      type="button"
                      onClick={clearSearch}
                    >
                      Reset Filters
                    </button>
                  )}
                </form>
                <div className="row g-2 mt-2"><div className="col-md-6"><label className="form-label" htmlFor="tm-student-class">Class / Section</label><select id="tm-student-class" aria-label="Filter by class" className="form-select" value={classFilter} disabled={searchDisabled} onChange={event => setClassFilter(event.target.value)}><option value="">All Classes</option>{classOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></div><div className="col-md-6"><label className="form-label" htmlFor="tm-student-subject">Subject</label><select id="tm-student-subject" aria-label="Filter by subject" className="form-select" value={subjectFilter} disabled={searchDisabled} onChange={event => setSubjectFilter(event.target.value)}><option value="">All Subjects</option>{subjectOptions.map(subject => <option key={subject} value={subject}>{subject}</option>)}</select></div></div>
              </div>
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading students...
                </div>
              </div>
            ) : visibleStudents.length === 0 ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center">
                  <h5 className="fw-bold mb-2">{hasFilters ? "No Matching Students" : "No Students Found"}</h5>
                  <p className="text-muted mb-0">
                    {hasFilters ? "Try another search or clear the filters." : "Students will appear when you have an active teaching assignment and eligible students are enrolled."} <Link href="/teacher/classes">My Classes</Link>
                  </p>
                </div>
              </div>
            ) : (
              <div className="card border-0 shadow-sm"><div className="tm-table-head"><h5 className="tm-heading mb-0"><span className="tm-heading-icon"><AdminIcon name="students" size={17}/></span>Student Directory</h5><span className="tm-count">{visibleStudents.length} students</span></div>
                <div className="table-responsive">
                  <table className="table align-middle mb-0">
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>Admission / Roll</th>
                        <th>Class & Section</th>
                        <th>Subjects I Teach</th>
                        <th>Contact</th>
                        <th>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleStudents.map((student) => (
                        <tr key={student.student_profile_id}>
                          <td>
                            <Link
                              className="lms-entity-link fw-semibold"
                              href={`/teacher/students/${student.student_profile_id}`}
                              title="Open student details"
                            >
                              {formatPortalName(student.name)}
                            </Link>
                            <small className="text-muted d-block">
                              <Link
                                className="lms-entity-link lms-entity-link-muted"
                                href={`/teacher/students/${student.student_profile_id}`}
                              >
                                @{student.username}
                              </Link>
                            </small>
                          </td>
                          <td>
                            <div>
                              <Link
                                className="lms-entity-link lms-entity-link-muted"
                                href={`/teacher/students/${student.student_profile_id}`}
                              >
                                {student.admission_number || "-"}
                              </Link>
                            </div>
                            <small className="text-muted">
                              Roll:{" "}
                              <Link
                                className="lms-entity-link"
                                href={`/teacher/students/${student.student_profile_id}`}
                              >
                                {student.roll_number || "-"}
                              </Link>
                            </small>
                          </td>
                          <td>
                            <div className="fw-semibold">
                              {student.classroom_name || "-"}
                            </div>
                            <small className="text-muted">
                              Section {student.section_name || "-"}
                              {student.academic_session
                                ? ` · ${student.academic_session}`
                                : ""}
                            </small>
                          </td>
                          <td>
                            <div className="d-flex flex-wrap gap-1">
                              {student.subjects.length > 0
                                ? student.subjects.map((subject) => (
                                    <span
                                      className="badge bg-light text-dark border"
                                      key={subject}
                                    >
                                      {subject}
                                    </span>
                                  ))
                                : "-"}
                            </div>
                          </td>
                          <td>
                            <div>{student.email || "-"}</div>
                            <small className="text-muted d-block">
                              {student.phone || ""}
                            </small>
                            <small className="text-muted d-block">
                              {student.address || "-"}
                            </small>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-primary"
                              onClick={() =>
                                router.push(
                                  `/teacher/students/${student.student_profile_id}`
                                )
                              }
                            >
                              <AdminIcon name="view" size={15}/> View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
