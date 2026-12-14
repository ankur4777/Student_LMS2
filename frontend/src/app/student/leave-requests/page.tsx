"use client";
import { useState } from "react";
import StudentSidebar from "@/components/student/studentsidebar";
import StudentTopbar from "@/components/student/studentTopbar";
import LeaveQueue from "@/components/leave-requests/LeaveQueue";
import "../dashboard/dashboard.css";
import "../../leave-requests.css";
import "./leave-status-refresh.css";

export default function StudentLeaveStatusPage() {
  const [student] = useState(() => {
    if (typeof window === "undefined") return {};
    try { return JSON.parse(localStorage.getItem("student_user") || "{}"); } catch { return {}; }
  });
  return <div className="student-dashboard"><StudentSidebar /><main className="student-dashboard-main">
    <StudentTopbar name={student.name || student.username || "Student"} />
    <div className="student-dashboard-content lms-leave-page"><LeaveQueue role="student" /></div>
  </main></div>;
}
