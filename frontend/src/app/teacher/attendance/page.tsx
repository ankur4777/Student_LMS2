"use client";
import AttendanceExport from "@/components/attendance/AttendanceExport";
import AdminIcon from "@/components/college-admin/AdminIcon";
import ManagementSummary from "@/components/college-admin/ManagementSummary";

import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";
import Link from "next/link";
import { formatAdminName as formatPortalName } from "@/utils/adminFormat";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import TeacherSidebar from "@/components/teacher/TeacherSidebar";
import TeacherTopbar from "@/components/teacher/TeacherTopbar";
import "../dashboard/dashboard.css";

type AttendanceStatus =
  | "present"
  | "absent"
  | "late"
  | "excused";

interface Student {
  student_profile_id: number;
  username: string;
  name: string;
  roll_number: string;
}

interface Assignment {
  assignment_id: number;
  subject_id: number;
  subject_name: string;
  section_id: number;
  section_name: string;
  classroom_name: string;
  students: Student[];
}

interface AttendanceValue {
  status: AttendanceStatus;
  remarks: string;
}

interface TeacherUser {
  username?: string;
  name?: string;
  organization?: string;
}

export default function TeacherAttendancePage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();

  const [teacher, setTeacher] = useState<TeacherUser>({});
  const [assignments, setAssignments] = useState<Assignment[]>([]);

  const [selectedAssignment, setSelectedAssignment] =
    useState<number | null>(null);

  const [attendanceDate, setAttendanceDate] = useState(
    new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  );

  const [attendance, setAttendance] = useState<
    Record<number, AttendanceValue>
  >({});

  const [loading, setLoading] = useState(true);
  const [loadingSession, setLoadingSession] = useState(false);
  const [saving, setSaving] = useState(false);

  const [existingSession, setExistingSession] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

  const activeAssignment = assignments.find(
    (item) => item.assignment_id === selectedAssignment
  );

  useEffect(() => {
    const token = localStorage.getItem("teacher_access_token");
    const savedTeacher = localStorage.getItem("teacher_user");

    if (!token) {
      router.replace("/teacher/login");
      return;
    }

    if (savedTeacher) {
      try {
        setTeacher(JSON.parse(savedTeacher));
      } catch {
        // Ignore invalid local storage data
      }
    }

    loadSetup(token);
  }, [router]);

  const clearTeacherSession = () => {
    localStorage.removeItem("teacher_access_token");
    localStorage.removeItem("teacher_refresh_token");
    localStorage.removeItem("teacher_user");
  };

  const loadSetup = async (token: string) => {
    try {
      setLoading(true);
      setError("");

      const response = await feedbackFetch(
        `${API_BASE}/api/attendance/teacher/setup/`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }, feedbackScopeRef.current
      );

      if (response.status === 401) {
        clearTeacherSession();
        router.replace("/teacher/login");
        return;
      }

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.detail || "Unable to load attendance setup."
        );
      }

      setAssignments(result.assignments || []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load attendance setup."
      );
    } finally {
      setLoading(false);
    }
  };

  const loadExistingAttendance = async (
    assignmentId: number,
    date: string
  ) => {
    const token = localStorage.getItem("teacher_access_token");

    if (!token) {
      router.replace("/teacher/login");
      return;
    }

    if (!assignmentId || !date) {
      return;
    }

    try {
      setLoadingSession(true);
      setMessage("");
      setError("");

      const response = await feedbackFetch(
        `${API_BASE}/api/attendance/teacher/session/?assignment_id=${assignmentId}&date=${date}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }, feedbackScopeRef.current
      );

      if (response.status === 401) {
        clearTeacherSession();
        router.replace("/teacher/login");
        return;
      }

      const contentType = response.headers.get("content-type");

      let result: any = null;

      if (contentType?.includes("application/json")) {
        result = await response.json();
      } else {
        const text = await response.text();

        console.error(
          "Attendance session API returned HTML:",
          text
        );

        throw new Error(
          `Server error (${response.status}). Check the Django terminal for details.`
        );
      }

      if (!response.ok) {
        throw new Error(
          result?.detail ||
            "Unable to load existing attendance."
        );
      }

      const assignment = assignments.find(
        (item) => item.assignment_id === assignmentId
      );

      if (!assignment) {
        setAttendance({});
        setExistingSession(false);
        return;
      }

      const values: Record<number, AttendanceValue> = {};

      assignment.students.forEach((student) => {
        values[student.student_profile_id] = {
          status: "present",
          remarks: "",
        };
      });

      if (result.exists) {
        result.attendance.forEach(
          (record: {
            student_profile_id: number;
            status: AttendanceStatus;
            remarks: string;
          }) => {
            values[record.student_profile_id] = {
              status: record.status,
              remarks: record.remarks || "",
            };
          }
        );

        setExistingSession(true);
      } else {
        setExistingSession(false);
      }

      setAttendance(values);
    } catch (err) {
      setExistingSession(false);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load existing attendance."
      );
    } finally {
      setLoadingSession(false);
    }
  };

  const handleAssignmentChange = (value: string) => {
    if (!value) {
      setSelectedAssignment(null);
      setAttendance({});
      setExistingSession(false);
      setMessage("");
      setError("");
      return;
    }

    const assignmentId = Number(value);

    setSelectedAssignment(assignmentId);
    setExistingSession(false);
    setMessage("");
    setError("");

    loadExistingAttendance(
      assignmentId,
      attendanceDate
    );
  };

  const handleDateChange = (date: string) => {
    setAttendanceDate(date);
    setMessage("");
    setError("");
    setExistingSession(false);

    if (selectedAssignment && date) {
      loadExistingAttendance(
        selectedAssignment,
        date
      );
    }
  };

  const updateStudentStatus = (
    studentId: number,
    status: AttendanceStatus
  ) => {
    setAttendance((current) => ({
      ...current,
      [studentId]: {
        ...(current[studentId] || {
          remarks: "",
        }),
        status,
      },
    }));
  };

  const updateRemarks = (
    studentId: number,
    remarks: string
  ) => {
    setAttendance((current) => ({
      ...current,
      [studentId]: {
        ...(current[studentId] || {
          status: "present",
        }),
        remarks,
      },
    }));
  };

  const markAllPresent = () => {
    if (!activeAssignment) {
      return;
    }

    const updated: Record<number, AttendanceValue> = {};

    activeAssignment.students.forEach((student) => {
      updated[student.student_profile_id] = {
        status: "present",
        remarks:
          attendance[student.student_profile_id]?.remarks || "",
      };
    });

    setAttendance(updated);
  };

  const handleSave = async () => {
    const token = localStorage.getItem("teacher_access_token");

    if (!token) {
      router.replace("/teacher/login");
      return;
    }

    if (!selectedAssignment) {
      setError("Please select a class.");
      return;
    }

    if (!attendanceDate) {
      setError("Please select an attendance date.");
      return;
    }

    if (!activeAssignment) {
      setError(
        "Selected teaching assignment was not found."
      );
      return;
    }

    try {
      setSaving(true);
      setMessage("");
      setError("");

      const attendanceRecords =
        activeAssignment.students.map((student) => {
          const value =
            attendance[student.student_profile_id];

          return {
            student_profile_id:
              student.student_profile_id,
            status: value?.status || "present",
            remarks: value?.remarks || "",
          };
        });

      const response = await feedbackFetch(
        `${API_BASE}/api/attendance/teacher/save/`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            assignment_id: selectedAssignment,
            date: attendanceDate,
            attendance: attendanceRecords,
          }),
        }, feedbackScopeRef.current
      );

      if (response.status === 401) {
        clearTeacherSession();
        router.replace("/teacher/login");
        return;
      }

      const contentType = response.headers.get("content-type");

      let result: any = null;

      if (contentType?.includes("application/json")) {
        result = await response.json();
      } else {
        const text = await response.text();

        console.error(
          "Attendance API returned HTML:",
          text
        );

        throw new Error(
          `Server error (${response.status}). Check the Django terminal for details.`
        );
      }

      if (!response.ok) {
        throw new Error(
          result?.detail ||
            "Unable to save attendance."
        );
      }

      setMessage(
        existingSession
          ? `Attendance updated successfully for ${result.records_saved} students.`
          : `Attendance saved successfully for ${result.records_saved} students.`
      );

      setExistingSession(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save attendance."
      );
    } finally {
      setSaving(false);
    }
  };

  async function savedAttendanceReport() {
    if (!activeAssignment || !attendanceDate) throw new Error("Select a class and date first.");
    const token=localStorage.getItem("teacher_access_token");
    if (!token) throw new Error("Please sign in again.");
    const query=new URLSearchParams({assignment_id:String(activeAssignment.assignment_id),date:attendanceDate});
    const response=await fetch(`${API_BASE}/api/attendance/teacher/session/?${query}`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store"});
    const result=await response.json();
    if(!response.ok)throw new Error(result.detail||"Unable to load saved attendance.");
    if(!result.exists||!Array.isArray(result.attendance)||!result.attendance.length)throw new Error("No saved attendance records for this class and date.");
    const records=result.attendance as {student_profile_id:number;name:string;status:AttendanceStatus;remarks:string}[];
    const count=(status:AttendanceStatus)=>records.filter(record=>record.status===status).length;
    const present=count("present")+count("late"), counted=present+count("absent");
    const roster=new Map(activeAssignment.students.map(student=>[student.student_profile_id,student]));
    return {
      title:"Class Attendance Register",filename:`teacher-attendance-${activeAssignment.assignment_id}-${attendanceDate}`,
      details:[["College",teacher.organization||""],["Teacher",teacher.name||teacher.username||"Teacher"],["Class",activeAssignment.classroom_name],["Section",activeAssignment.section_name],["Subject",activeAssignment.subject_name],["Date",attendanceDate],["Saved Records",records.length],["Present (including late)",present],["Late (subset)",count("late")],["Absent",count("absent")],["Excused",count("excused")],["Attendance",counted?`${(present/counted*100).toFixed(2)}%`:"N/A"]],
      headers:["Roll Number","Student","Status","Remarks"],
      rows:records.map(record=>[roster.get(record.student_profile_id)?.roll_number||"",record.name,record.status,record.remarks]),
    };
  }

  return (
    <div ref={feedbackScopeRef} className="teacher-dashboard teacher-management-refresh tm-attendance">
      <TeacherSidebar />

      <main className="teacher-dashboard-main">
        <TeacherTopbar
          name={
            teacher.name ||
            teacher.username ||
            "Teacher"
          }
          organization={
            teacher.organization || ""
          }
        />

        <div className="teacher-dashboard-content">
          <div className="container-fluid">

            <div className="mb-4">
              <h2 className="fw-bold mb-1">
                Attendance
              </h2>

              <p className="text-muted mb-0">
                Mark attendance for your assigned classes.
              </p>
            </div>

            {message && (
              <div className="alert alert-success">
                {message}
              </div>
            )}

            {error && (
              <div className="alert alert-danger">
                {error}
              </div>
            )}

            <div className="card border-0 shadow-sm mb-4">
              <div className="card-body p-4">

                <h5 className="tm-heading"><span className="tm-heading-icon"><AdminIcon name="search" size={17}/></span>Attendance Filters</h5><p className="form-text mt-0">Students load automatically when you select a class and date.</p>
                <div className="row g-3">

                  <div className="col-lg-8">
                    <label className="form-label" htmlFor="teacher-attendance-class">
                      Class / Subject
                    </label>

                    <select id="teacher-attendance-class" name="assignment_id"
                      className="form-select"
                      style={{ appearance: "auto" }}
                      aria-label="Class or subject"
                      disabled={loading || assignments.length === 0}
                      value={
                        selectedAssignment ?? ""
                      }
                      onChange={(e) =>
                        handleAssignmentChange(
                          e.target.value
                        )
                      }
                    >
                      <option value="">
                        Select Class
                      </option>

                      {assignments.map(
                        (assignment) => (
                          <option
                            key={
                              assignment.assignment_id
                            }
                            value={
                              assignment.assignment_id
                            }
                          >
                            {
                              assignment.classroom_name
                            }
                            {" - "}
                            {
                              assignment.section_name
                            }
                            {" - "}
                            {
                              assignment.subject_name
                            }
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div className="col-lg-4">
                    <label className="form-label" htmlFor="teacher-attendance-date">
                      Date
                    </label>

                    <input id="teacher-attendance-date" name="date"
                      type="date"
                      max={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)}
                      className="form-control"
                      value={attendanceDate}
                      disabled={loading || assignments.length === 0}
                      onChange={(e) =>
                        handleDateChange(
                          e.target.value
                        )
                      }
                    />
                  </div>

                </div>
              </div>
            </div>

            {!loading && !error && !activeAssignment && <div className="alert alert-info">{assignments.length === 0 ? <span>No classes assigned yet. Contact your college administrator. <Link href="/teacher/classes">My Classes</Link></span> : "Select a class and date. Students load automatically."}</div>}
            {loading && (
              <div className="card border-0 shadow-sm">
                <div className="card-body">
                  Loading students...
                </div>
              </div>
            )}

            {!loading && activeAssignment && (
              <div className="card border-0 shadow-sm">
                <div className="card-body p-4">

                  <div className="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-4">

                    <div>
                      <h5 className="tm-heading fw-bold mb-1"><span className="tm-heading-icon"><AdminIcon name="attendance" size={17}/></span><span>{
                          activeAssignment.subject_name
                        }</span></h5>

                      <div className="text-muted">
                        {
                          activeAssignment.classroom_name
                        }
                        {" - "}
                        {
                          activeAssignment.section_name
                        }
                      </div>
                    </div>

                    <div className="d-flex flex-wrap align-items-center gap-2">
                      <AttendanceExport disabled={loadingSession||saving||!attendanceDate} getReport={savedAttendanceReport} hint="Exports saved records only. Save changes before downloading."/>
                      <button type="button" className="btn btn-outline-success btn-sm" onClick={markAllPresent} disabled={loadingSession}>
                        <AdminIcon name="status" size={16}/> Mark All Present
                      </button>
                    </div>

                  </div>

                  {!loadingSession && <ManagementSummary items={[
                    {label:"Total Students",value:activeAssignment.students.length,icon:"students",tone:"blue"},
                    ...([{status:"present",label:"Present (on time)",icon:"status",tone:"green"},{status:"late",label:"Late",icon:"pending",tone:"amber"},{status:"absent",label:"Absent",icon:"attendance",tone:"red"},{status:"excused",label:"Excused",icon:"documents",tone:"slate"}] as const).map(item=>({label:item.label,value:activeAssignment.students.filter(student=>(attendance[student.student_profile_id]?.status || "present")===item.status).length,icon:item.icon,tone:item.tone}))
                  ]}/>}
                  {loadingSession && (
                    <div className="alert alert-info py-2">
                      Loading attendance...
                    </div>
                  )}

                  {!loadingSession &&
                    existingSession && (
                      <div className="alert alert-warning py-2">
                        Attendance already exists for
                        this date. You can update it
                        and save again.
                      </div>
                    )}

                  {activeAssignment.students.length ===
                  0 ? (
                    <div className="text-center py-4">
                      <h6>No Students Found</h6>

                      <p className="text-muted mb-0">
                        No active students are enrolled
                        in this section.
                      </p>
                    </div>
                  ) : (
                    <div className="table-responsive">

                      <table className="table align-middle">
                        <thead>
                          <tr>
                            <th>Roll No.</th>
                            <th>Student</th>
                            <th>Status</th>
                            <th>Remarks</th>
                          </tr>
                        </thead>

                        <tbody>
                          {activeAssignment.students.map(
                            (student) => {
                              const value =
                                attendance[
                                  student
                                    .student_profile_id
                                ];

                              return (
                                <tr
                                  key={
                                    student.student_profile_id
                                  }
                                >
                                  <td>
                                    {student.roll_number ||
                                      "-"}
                                  </td>

                                  <td>
                                    <strong>
                                      {formatPortalName(student.name)}
                                    </strong>

                                    <div className="small text-muted">
                                      {student.username}
                                    </div>
                                  </td>

                                  <td>
                                    <select
                                      className={`form-select tm-attendance-status status-${value?.status || "present"} ${(value?.status || "present") === "present" ? "attendance-present-select" : ""}`} aria-label={`Attendance status for ${student.name}`}
                                      value={
                                        value?.status ||
                                        "present"
                                      }
                                      disabled={
                                        loadingSession
                                      }
                                      onChange={(e) =>
                                        updateStudentStatus(
                                          student.student_profile_id,
                                          e.target
                                            .value as AttendanceStatus
                                        )
                                      }
                                    >
                                      <option value="present">
                                        Present
                                      </option>

                                      <option value="absent">
                                        Absent
                                      </option>

                                      <option value="late">
                                        Late
                                      </option>

                                      <option value="excused">
                                        Excused
                                      </option>
                                    </select>
                                  </td>

                                  <td>
                                    <input
                                      type="text"
                                      className="form-control"
                                      placeholder="Optional remarks" aria-label={`Remarks for ${student.name}`}
                                      disabled={
                                        loadingSession
                                      }
                                      value={
                                        value?.remarks ||
                                        ""
                                      }
                                      onChange={(e) =>
                                        updateRemarks(
                                          student.student_profile_id,
                                          e.target.value
                                        )
                                      }
                                    />
                                  </td>
                                </tr>
                              );
                            }
                          )}
                        </tbody>
                      </table>

                    </div>
                  )}

                  {activeAssignment.students.length >
                    0 && (
                    <div className="tm-action-footer"><small className="text-muted">Review the selected statuses before saving. Late counts toward overall attendance.</small>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={handleSave}
                        disabled={
                          saving ||
                          loadingSession
                        }
                      >
                        <AdminIcon name="status" size={16}/> {saving
                          ? "Saving..."
                          : existingSession
                          ? "Update Attendance"
                          : "Save Attendance"}
                      </button>
                    </div>
                  )}

                </div>
              </div>
            )}

          </div>
        </div>
      </main>
    </div>
  );
}