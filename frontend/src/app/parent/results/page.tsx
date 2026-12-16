"use client";
import PortalExamResults from "@/components/portal/PortalExamResults";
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

interface SubjectResult {
  subject_id: number;
  subject_name: string;
  marks_obtained: string;
  maximum_marks: string;
  percentage: number;
  remarks: string;
  teacher_name: string;
}

interface ExamResult {
  id: number;
  name: string;
  exam_date: string;
  classroom_name: string;
  section_name: string;
  subjects: SubjectResult[];
  total_obtained: number;
  total_maximum: number;
  percentage: number;
}

interface StudentInfo {
  id: number;
  name: string;
  username: string;
  roll_number: string;
  classroom_name: string;
  section_name: string;
}

export default function ParentResultsPage() {
  return <Suspense fallback={<div className="p-4 text-muted" role="status">Loading results...</div>}><ParentResultsRoute/></Suspense>;
}

function ParentResultsRoute() {
  const requested = useSearchParams().get("child");
  // A different child gets a fresh data view, never the previous child's records.
  return <ParentResultsContent key={requested === null ? "default" : "child:"+requested} requestedChildId={requested}/>;
}

function ParentResultsContent({requestedChildId}:{requestedChildId:string|null}) {
  const router = useRouter();

  const [parent, setParent] = useState<ParentUser>({});

  const [children, setChildren] = useState<Child[]>([]);
  const [selectedChildId, setSelectedChildId] = useState("");

  const [student, setStudent] = useState<StudentInfo | null>(null);
  const [exams, setExams] = useState<ExamResult[]>([]);

  const [loadingChildren, setLoadingChildren] = useState(true);
  const [loadingResults, setLoadingResults] = useState(false);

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
      if (!response.ok) throw new Error(result?.detail || "Unable to load results.");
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
        setLoadingResults(true);
        setLoadingChildren(false);
        const result = await fetchJson(`${API_BASE}/api/results/parent/student/${encodeURIComponent(childId)}/`);
        if (signal.aborted) return;
        setStudent(result.student || null);
        setExams(result.exams || []);
      } catch (err) {
        if (!signal.aborted) setError(err instanceof Error ? err.message : "Unable to load results.");
      } finally {
        if (!signal.aborted) {
          setLoadingChildren(false);
          setLoadingResults(false);
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [router, requestedChildId]);

  const handleChildChange = (childId:string) => {
    if (childId && !children.some(child => String(child.student_profile_id) === childId)) return;
    router.replace(parentChildRecordHref("/parent/results", childId), {scroll:false});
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
                Examination Results
              </h2>

              <p className="text-muted mb-0">
                View your child's published examination results.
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
                      disabled={loadingChildren || loadingResults}
                      onChange={(e) =>
                        handleChildChange(
                          e.target.value
                        )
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
                featureName="Results"
                childName={selectedChild?.name}
              />
            )}

            {featureRestricted ? null : (loadingChildren || loadingResults) ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading results...
                </div>
              </div>
            ) : selectedChildId && student ? (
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
                </div>

                {exams.length === 0 ? (
                  <div className="card border-0 shadow-sm">
                    <div className="portal-empty-state card-body py-5 text-center"><PortalEmptyIcon />

                      <h5 className="fw-bold">
                        No Published Results
                      </h5>

                      <p className="text-muted mb-0">
                        Published examination results will appear here.
                      </p><PortalEmptyActions links={[["My Children","/parent/children"],["Attendance",parentChildRecordHref("/parent/attendance",selectedChildId)],["Assignments",parentChildRecordHref("/parent/assignments",selectedChildId)]]} />

                    </div>
                  </div>
                ) : (
                  <PortalExamResults key={selectedChildId} exams={exams} studentName={student?.name || student?.username || ""} rollNumber={student?.roll_number || ""} tokenKey="parent_access_token" />
                )}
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
                  Select a child to view results.
                </div>
              </div>
            )}

          </div>
        </div>

      </main>
    </div>
  );
}