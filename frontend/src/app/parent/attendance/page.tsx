"use client";
import { attendanceTone } from "@/utils/metricTone";
import PortalEmptyActions, { PortalEmptyIcon } from "@/components/portal/PortalEmptyActions";
import { formatAdminName as formatPortalName } from "@/utils/adminFormat";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { parentChildRecordHref, resolveParentChildSelection } from "@/utils/parentChildSelection";

import ParentSidebar from "@/components/parent/ParentSidebar";
import ParentTopbar from "@/components/parent/ParentTopbar";
import ParentFeatureRestricted, { isParentClassFeatureRestricted } from "@/components/parent/ParentFeatureRestricted";

import "../../student/dashboard/dashboard.css";
import "../parent-records-refresh.css";
import {RecordHeading,RecordPicker,RecordStudent,RecordMetrics,RecordStatus} from "@/components/parent/ParentRecordUI";
import {formatAdminDate} from "@/utils/adminFormat";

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

  const [search,setSearch]=useState("");
  const [status,setStatus]=useState("all");
  const visibleRecords=records.filter(r=>(status==="all"||r.status.toLowerCase()===status)&&[r.date,formatAdminDate(r.date),r.subject_name,r.teacher_name,r.remarks].some(v=>String(v||"").toLowerCase().includes(search.trim().toLowerCase())));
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
          <div className="container-fluid pr-refresh pr-attendance">

            <RecordHeading title="Attendance" description="View your child's attendance summary and records."/>
            {error && !featureRestricted && (
              <div className="alert alert-danger">
                {error}
              </div>
            )}

            <RecordPicker list={children} value={selectedChildId} onChange={handleChildChange} disabled={loadingChildren}/>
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
                <RecordStudent student={student}/>
                <RecordMetrics items={[
{label:"Attendance",value:summary.attendance_percentage==null?"N/A":summary.attendance_percentage+"%",icon:"dashboard",tone:attendanceTone(summary.attendance_percentage)==="success"?"green":attendanceTone(summary.attendance_percentage)==="warning"?"amber":attendanceTone(summary.attendance_percentage)==="danger"?"red":"slate"},
{label:"Present (incl. late)",value:summary.present+summary.late,icon:"attendance",tone:"green"},
{label:"Absent",value:summary.absent,icon:"calendar",tone:"red"},
{label:"Total Classes",value:summary.total_classes,icon:"school",tone:"blue"},
{label:"Late",value:summary.late,icon:"calendar",tone:"amber",note:"Included in present"},
{label:"Excused",value:summary.excused,icon:"documents",tone:"purple"}]}/>
                <div className="card border-0 shadow-sm">
                  <div className="card-body p-4">

                    <div className="pr-toolbar"><div><h5>Attendance History <span className="pr-count">{records.length}</span></h5><p>Review recorded attendance.</p></div><div className="pr-controls"><label>Search<input type="search" className="form-control" placeholder="Subject, teacher or date..." value={search} onChange={e=>setSearch(e.target.value)}/></label><label>Status<select className="form-select" value={status} onChange={e=>setStatus(e.target.value)}><option value="all">All Status</option>{["present","absent","late","excused"].map(v=><option key={v} value={v}>{v[0].toUpperCase()+v.slice(1)}</option>)}</select></label></div></div>

                    {records.length === 0 ? (
                      <div className="portal-empty-state text-center text-muted py-4"><PortalEmptyIcon />
                        No attendance records found.<PortalEmptyActions links={[["My Children","/parent/children"],["Leave Requests","/parent/leave-requests"]]} />
                      </div>
                    ) : visibleRecords.length===0?<div className="pr-empty">No matching records. <button type="button" className="btn btn-outline-primary btn-sm" onClick={()=>{setSearch("");setStatus("all");}}>Clear Filters</button></div>:(
                      <div className="table-responsive pr-table">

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
                            {visibleRecords.map((record) => (
                              <tr key={record.id}>

                                <td>
                                  {formatAdminDate(record.date)}
                                </td>

                                <td className="fw-semibold">
                                  {record.subject_name || "-"}
                                </td>

                                <td>
                                  {record.teacher_name || "-"}
                                </td>

                                <td>
<RecordStatus status={record.status}/>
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