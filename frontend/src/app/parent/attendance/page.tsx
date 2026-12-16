"use client";
import { attendanceTone } from "@/utils/metricTone";
import { formatUiLabel } from "@/utils/uiLabel";
import PortalEmptyActions, { PortalEmptyIcon } from "@/components/portal/PortalEmptyActions";
import { formatAdminName as formatPortalName } from "@/utils/adminFormat";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { parentChildRecordHref, resolveParentChildSelection } from "@/utils/parentChildSelection";

import ParentSidebar from "@/components/parent/ParentSidebar";
import ParentTopbar from "@/components/parent/ParentTopbar";
import ParentFeatureRestricted, { isParentClassFeatureRestricted } from "@/components/parent/ParentFeatureRestricted";

import "../../student/dashboard/dashboard.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface ParentUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface Child {
  student_profile_id: number;
  name: string;
  username: string;
  roll_number: string;
  classroom_name: string;
  section_name: string;
}

interface AttendanceSummary {
  total_classes: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  attended_classes: number;
  attendance_percentage: number | null;
}

interface AttendanceRecord {
  id: number;
  date: string;
  start_time: string;
  subject_name: string;
  teacher_name: string;
  status: string;
  remarks: string;
}

interface StudentInfo {
  id: number;
  name: string;
  username: string;
  roll_number: string;
  classroom_name: string;
  section_name: string;
}

export default function ParentAttendancePage() {
  return <Suspense fallback={<div className="p-4 text-muted" role="status">Loading attendance...</div>}><ParentAttendanceRoute/></Suspense>;
}

function ParentAttendanceRoute() {
  const requested = useSearchParams().get("child");
  // A different child gets a fresh data view, never the previous child's records.
  return <ParentAttendanceContent key={requested === null ? "default" : "child:"+requested} requestedChildId={requested}/>;
}

function ParentAttendanceContent({requestedChildId}:{requestedChildId:string|null}) {
  const router = useRouter();

  const [parent, setParent] = useState<ParentUser>({});
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedChildId, setSelectedChildId] = useState("");

  const [student, setStudent] = useState<StudentInfo | null>(null);
  const [summary, setSummary] = useState<AttendanceSummary | null>(null);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);

  const [loadingChildren, setLoadingChildren] = useState(true);
  const [loadingAttendance, setLoadingAttendance] = useState(false);

  const [error, setError] = useState("");

  useEffect(() => {
    const token = localStorage.getItem("parent_access_token");
    const savedParent = localStorage.getItem("parent_user");
    if (!token) {
      router.replace("/parent/login");
      return;
    }
    if (savedParent) {
      try { setParent(JSON.parse(savedParent)); } catch { /* Ignore invalid storage. */ }
    }

    const controller = new AbortController();
    const { signal } = controller;
    const fetchJson = async (url:string) => {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal,
      });
      if (signal.aborted) throw new Error("Request cancelled.");
      if (response.status === 401) {
        localStorage.removeItem("parent_access_token");
        localStorage.removeItem("parent_refresh_token");
        localStorage.removeItem("parent_user");
        router.replace("/parent/login");
        throw new Error("Please sign in again.");
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result?.detail || "Unable to load attendance.");
      return result;
    };

    async function load() {
      try {
        const linked = await fetchJson(`${API_BASE}/api/accounts/parent/children/`);
        if (signal.aborted) return;
        const childList:Child[] = Array.isArray(linked.children) ? linked.children : [];
        setChildren(childList);
        const childId = resolveParentChildSelection(childList, requestedChildId);
        setSelectedChildId(childId);
        if (!childId) return;
        setLoadingAttendance(true);
        setLoadingChildren(false);
        const result = await fetchJson(`${API_BASE}/api/attendance/parent/student/${encodeURIComponent(childId)}/`);
        if (signal.aborted) return;
        setStudent(result.student || null);
        setSummary(result.summary || null);
        setRecords(result.records || []);
      } catch (err) {
        if (!signal.aborted) setError(err instanceof Error ? err.message : "Unable to load attendance.");
      } finally {
        if (!signal.aborted) {
          setLoadingChildren(false);
          setLoadingAttendance(false);
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [router, requestedChildId]);

  const handleChildChange = (childId:string) => {
    if (childId && !children.some(child => String(child.student_profile_id) === childId)) return;
    router.replace(parentChildRecordHref("/parent/attendance", childId), {scroll:false});
  };

  const getStatusBadge = (statusValue: string) => {
    const status = statusValue.toLowerCase();

    if (status === "present") {
      return "bg-success";
    }

    if (status === "absent") {
      return "bg-danger";
    }

    if (status === "late") {
      return "bg-warning text-dark";
    }

    if (status === "excused") {
      return "bg-info text-dark";
    }

    return "bg-secondary";
  };

  const selectedChild = children.find(
    (child) => String(child.student_profile_id) === selectedChildId
  );
  const featureRestricted = isParentClassFeatureRestricted(error);

  return (
    <div className="student-dashboard">
      <ParentSidebar />

      <main className="student-dashboard-main">
        <ParentTopbar
          name={
            parent.name ||
            parent.username ||
            "Parent"
          }
          organization={parent.organization || ""}
        />

        <div className="student-dashboard-content">
          <div className="container-fluid">

            <div className="mb-4">
              <h2 className="fw-bold mb-1">
                Attendance
              </h2>

              <p className="text-muted mb-0">
                View your child's attendance summary and records.
              </p>
            </div>

            {error && !featureRestricted && (
              <div className="alert alert-danger">
                {error}
              </div>
            )}

            <div className="card border-0 shadow-sm mb-4">
              <div className="card-body p-4">

                <div className="row align-items-end">

                  <div className="col-md-6">
                    <label className="form-label">
                      Select Child
                    </label>

                    <select
                      className="form-select"
                      value={selectedChildId}
                      disabled={loadingChildren}
                      onChange={(e) =>
                        handleChildChange(e.target.value)
                      }
                    >
                      <option value="">
                        {loadingChildren
                          ? "Loading children..."
                          : "Select Child"}
                      </option>

                      {children.map((child) => (
                        <option
                          key={child.student_profile_id}
                          value={child.student_profile_id}
                        >
                          {formatPortalName(child.name)} -{" "}
                          {child.classroom_name}{" "}
                          {child.section_name}
                        </option>
                      ))}
                    </select>
                  </div>

                </div>
              </div>
            </div>

            {featureRestricted && (
              <ParentFeatureRestricted
                featureName="Attendance"
                childName={selectedChild?.name}
              />
            )}

            {featureRestricted ? null : (loadingChildren || loadingAttendance) ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading attendance...
                </div>
              </div>
            ) : selectedChildId && student && summary ? (
              <>
                <div className="card border-0 shadow-sm mb-4">
                  <div className="card-body p-4">

                    <div className="row g-3">

                      <div className="col-md-3">
                        <div className="text-muted small">
                          Student
                        </div>

                        <div className="fw-bold">
                          {formatPortalName(student.name)}
                        </div>
                      </div>

                      <div className="col-md-3">
                        <div className="text-muted small">
                          Roll Number
                        </div>

                        <div className="fw-bold">
                          {student.roll_number || "-"}
                        </div>
                      </div>

                      <div className="col-md-3">
                        <div className="text-muted small">
                          Class
                        </div>

                        <div className="fw-bold">
                          {student.classroom_name}
                        </div>
                      </div>

                      <div className="col-md-3">
                        <div className="text-muted small">
                          Section
                        </div>

                        <div className="fw-bold">
                          {student.section_name}
                        </div>
                      </div>

                    </div>

                  </div>


                  <div className="col-md-6 col-xl-3">
                    <div className="card border-0 shadow-sm h-100">
                      <div className="card-body p-4">
                        <div className="text-muted small mb-2">
                          Attendance
                        </div>

                        <h3 className={`fw-bold mb-0 portal-metric-value portal-tone-${attendanceTone(summary.attendance_percentage)}`}>
                          {summary.attendance_percentage == null ? "N/A" : `${summary.attendance_percentage}%`}
                        </h3>
                      </div>
                    </div>
                  </div>

                  <div className="col-md-6 col-xl-3">
                    <div className="card border-0 shadow-sm h-100">
                      <div className="card-body p-4">
                        <div className="text-muted small mb-2">
                          Present (incl. late)
                        </div>

                        <h3 className="fw-bold mb-0">
                          {summary.present + summary.late}
                        </h3>
                      </div>
                    </div>
                  </div>

                  <div className="col-md-6 col-xl-3">
                    <div className="card border-0 shadow-sm h-100">
                      <div className="card-body p-4">
                        <div className="text-muted small mb-2">
                          Absent
                        </div>

                        <h3 className="fw-bold mb-0">
                          {summary.absent}
                        </h3>
                      </div>
                    </div>
                  </div>

                  <div className="col-md-6 col-xl-3">
                    <div className="card border-0 shadow-sm h-100">
                      <div className="card-body p-4">
                        <div className="text-muted small mb-2">
                          Total Classes
                        </div>

                        <h3 className="fw-bold mb-0">
                          {summary.total_classes}
                        </h3>
                      </div>
                    </div>
                  </div>

                </div>

                <div className="row g-4 mb-4 portal-attendance-metrics">

                  <div className="col-md-6">
                    <div className="card border-0 shadow-sm h-100">
                      <div className="card-body p-4">

                        <div className="text-muted small mb-2">
                          Late
                        </div>

                        <h4 className="fw-bold mb-0">
                          {summary.late}
                        </h4>

                      </div>
                    </div>
                  </div>

                  <div className="col-md-6">
                    <div className="card border-0 shadow-sm h-100">
                      <div className="card-body p-4">

                        <div className="text-muted small mb-2">
                          Excused
                        </div>

                        <h4 className="fw-bold mb-0">
                          {summary.excused}
                        </h4>

                      </div>
                    </div>
                  </div>

                </div>

                <div className="card border-0 shadow-sm">
                  <div className="card-body p-4">

                    <h5 className="fw-bold mb-4">
                      Attendance History
                    </h5>

                    {records.length === 0 ? (
                      <div className="portal-empty-state text-center text-muted py-4"><PortalEmptyIcon />
                        No attendance records found.<PortalEmptyActions links={[["My Children","/parent/children"],["Leave Requests","/parent/leave-requests"]]} />
                      </div>
                    ) : (
                      <div className="table-responsive">

                        <table className="table align-middle">

                          <thead>
                            <tr>
                              <th>Date</th>
                              <th>Subject</th>
                              <th>Teacher</th>
                              <th>Status</th>
                              <th>Remarks</th>
                            </tr>
                          </thead>

                          <tbody>
                            {records.map((record) => (
                              <tr key={record.id}>

                                <td>
                                  {record.date}
                                </td>

                                <td className="fw-semibold">
                                  {record.subject_name || "-"}
                                </td>

                                <td>
                                  {record.teacher_name || "-"}
                                </td>

                                <td>
                                  <span
                                    className={`badge ${getStatusBadge(
                                      record.status
                                    )}`}
                                  >
                                    {formatUiLabel(record.status)}
                                  </span>
                                </td>

                                <td>
                                  {record.remarks || "-"}
                                </td>

                              </tr>
                            ))}
                          </tbody>

                        </table>

                      </div>
                    )}

                  </div>
                </div>
              </>
            ) : !loadingChildren &&
              children.length === 0 ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center">

                  <h5 className="fw-bold">
                    No Linked Students
                  </h5>

                  <p className="text-muted mb-0">
                    No student is currently linked to this parent account.
                  </p>

                </div>
              </div>
            ) : (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Select a child to view attendance.
                </div>
              </div>
            )}

          </div>
        </div>
      </main>
    </div>
  );
}