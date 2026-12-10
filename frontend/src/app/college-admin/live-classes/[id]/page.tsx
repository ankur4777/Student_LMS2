"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";

import { formatAdminDate } from "@/utils/adminFormat";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";
import { formatTime12Hour } from "@/utils/time";

import "../../../teacher/dashboard/dashboard.css";
import "../../detail-pages.css";

import { getApiBaseUrl } from "@/lib/apiBaseUrl";
const API_BASE = getApiBaseUrl();

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface LiveClass {
  id: number;
  title: string;
  description: string;
  teacher_id: number;
  teacher_name: string;
  subject_id: number;
  subject_name: string;
  subject_code: string;
  class_id: number;
  class_name: string;
  section_id: number;
  section_name: string;
  academic_session_id: number;
  academic_session: string;
  class_date: string;
  start_time: string;
  end_time: string;
  meeting_link: string;
  status: string;
  can_edit: boolean;
  can_cancel: boolean;
  recording: {
    exists: boolean;
    public_id: string | null;
    title: string;
    is_available: boolean;
    price: string | null;
    access_duration_days: number | null;
    uploaded_at: string | null;
  };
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

function formatValue(value?: string | null) {
  return value || "-";
}

function statusClass(status: string) {
  if (status === "scheduled") {
    return "badge bg-primary";
  }
  if (status === "live") {
    return "badge bg-success college-detail-status-live";
  }
  if (status === "completed") {
    return "badge bg-success";
  }
  return "badge bg-danger";
}

function formatStatus(status: string) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export default function CollegeAdminLiveClassDetailPage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [liveClass, setLiveClass] = useState<LiveClass | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingRecordingSettings, setSavingRecordingSettings] = useState(false);
  const [recordingPrice, setRecordingPrice] = useState("");
  const [recordingAccessDays, setRecordingAccessDays] = useState("180");
  const [recordingMessage, setRecordingMessage] = useState("");
  const [error, setError] = useState("");

  const clearSession = useCallback(() => {
    localStorage.removeItem("college_admin_access_token");
    localStorage.removeItem("college_admin_refresh_token");
    localStorage.removeItem("college_admin_user");
  }, []);

  const getToken = useCallback(() => {
    const token = localStorage.getItem("college_admin_access_token");
    if (!token) {
      router.replace("/college-admin/login");
      return "";
    }
    return token;
  }, [router]);

  const fetchJson = useCallback(async (
    url: string,
    options: RequestInit = {}
  ) => {
    const token = getToken();
    if (!token) {
      throw new Error("Unauthorized");
    }
    const response = await feedbackFetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
    }, feedbackScopeRef.current);
    if (response.status === 401) {
      clearSession();
      router.replace("/college-admin/login");
      throw new Error("Unauthorized");
    }
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result?.detail || "Unable to load live class.");
    }
    return result;
  }, [clearSession, getToken, router]);

  const loadClass = useCallback(async () => {
    const result = await fetchJson(
      `${API_BASE}/api/live-classes/college-admin/classes/${params.id}/`
    );
    const nextClass = result.class || null;
    setLiveClass(nextClass);

    if (nextClass?.recording?.exists) {
      setRecordingPrice(
        nextClass.recording.price === null
          ? ""
          : String(nextClass.recording.price)
      );
      setRecordingAccessDays(
        String(nextClass.recording.access_duration_days || 180)
      );
    }
  }, [fetchJson, params.id]);

  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        await loadClass();
      } catch (err) {
        if (
          isMounted &&
          err instanceof Error &&
          err.message !== "Unauthorized"
        ) {
          setError(err.message);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      isMounted = false;
    };
  }, [loadClass]);

  const saveRecordingSettings = async () => {
    if (!liveClass?.recording?.public_id) {
      return;
    }

    setSavingRecordingSettings(true);
    setError("");
    setRecordingMessage("");

    try {
      const result = await fetchJson(
        `${API_BASE}/api/recorded-courses/college-admin/recorded-classes/${liveClass.recording.public_id}/purchase-settings/`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            price: recordingPrice.trim() || null,
            access_duration_days: Number(recordingAccessDays),
          }),
        }
      );

      setRecordingMessage(
        result.message || "Recording purchase settings updated."
      );
      await loadClass();
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setSavingRecordingSettings(false);
    }
  };

  const cancelClass = async () => {
    setSaving(true);
    setError("");
    try {
      await fetchJson(
        `${API_BASE}/api/live-classes/college-admin/classes/${params.id}/cancel/`,
        {
          method: "POST",
        }
      );
      await loadClass();
    } catch (err) {
      if (err instanceof Error && err.message !== "Unauthorized") {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div ref={feedbackScopeRef} className="teacher-dashboard college-detail-redesign detail-live-classes">
      <CollegeAdminSidebar />
      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={admin.organization || ""}
        />
        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap mb-4 college-detail-page-heading">
              <div>
                <h2 className="fw-bold mb-1 college-detail-title">Live Class Details</h2>
                <p className="text-muted mb-0">
                  Review schedule, academic, meeting, and recording details.
                </p>
              </div>

              {liveClass && (
                <div className="d-flex gap-2">
                  {liveClass.can_edit && (
                    <Link
                      className="btn btn-primary"
                      href={`/college-admin/live-classes/${liveClass.id}/edit`}
                    >
                      Edit
                    </Link>
                  )}
                  {liveClass.can_cancel && (
                    <button
                      className="btn btn-outline-danger"
                      type="button"
                      disabled={saving}
                      onClick={cancelClass}
                    >
                      {saving ? "Cancelling..." : "Cancel Class"}
                    </button>
                  )}
                </div>
              )}
            </div>

            {error && <div className="alert alert-danger">{error}</div>}

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading live class...
                </div>
              </div>
            ) : liveClass ? (
              <div className="college-detail-live-grid">
                <div className="card border-0 shadow-sm college-detail-live-card live-detail-card-1">
                  <div className="card-body p-4">
                    <h5 className="fw-bold mb-4 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="live" size={17}/></span><span>Live Class Information</span></h5>
                    <div className="row g-3 college-detail-fields">
                      <div className="col-md-4">
                        <div className="text-muted small college-detail-field-label"><AdminIcon name="documents" size={14}/><span>Title</span></div>
                        <div className="fw-semibold">{liveClass.title}</div>
                      </div>
                      <div className="col-md-4">
                        <div className="text-muted small college-detail-field-label"><AdminIcon name="status" size={14}/><span>Status</span></div>
                        <span className={statusClass(liveClass.status)}>
                          {formatStatus(liveClass.status)}
                        </span>
                      </div>
                      <div className="col-md-4">
                        <div className="text-muted small college-detail-field-label"><AdminIcon name="calendar" size={14}/><span>Date</span></div>
                        <div className="fw-semibold">
                          {formatAdminDate(liveClass.class_date)}
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="text-muted small college-detail-field-label"><AdminIcon name="pending" size={14}/><span>Start Time</span></div>
                        <div className="fw-semibold">
                          {formatTime12Hour(liveClass.start_time)}
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="text-muted small college-detail-field-label"><AdminIcon name="pending" size={14}/><span>End Time</span></div>
                        <div className="fw-semibold">
                          {formatTime12Hour(liveClass.end_time)}
                        </div>
                      </div>
                      <div className="col-12">
                        <div className="text-muted small college-detail-field-label"><AdminIcon name="documents" size={14}/><span>Description</span></div>
                        <div className="fw-semibold">
                          {formatValue(liveClass.description)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card border-0 shadow-sm college-detail-live-card live-detail-card-2">
                  <div className="card-body p-4">
                    <h5 className="fw-bold mb-4 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="classes" size={17}/></span><span>Academic Information</span></h5>
                    <div className="row g-3 college-detail-fields">
                      <div className="col-md-4">
                        <div className="text-muted small college-detail-field-label"><AdminIcon name="teachers" size={14}/><span>Teacher</span></div>
                        <div className="fw-semibold">
                          <Link
                            className="lms-entity-link"
                            href={`/college-admin/teachers/${liveClass.teacher_id}`}
                          >
                            {liveClass.teacher_name}
                          </Link>
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="text-muted small college-detail-field-label"><AdminIcon name="subjects" size={14}/><span>Subject</span></div>
                        <div className="fw-semibold">
                          <Link
                            className="lms-entity-link"
                            href={`/college-admin/subjects/${liveClass.subject_id}/edit`}
                          >
                            {liveClass.subject_name}
                            {liveClass.subject_code
                              ? ` (${liveClass.subject_code})`
                              : ""}
                          </Link>
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="text-muted small college-detail-field-label"><AdminIcon name="classes" size={14}/><span>Class / Section</span></div>
                        <div className="fw-semibold">
                          <Link
                            className="lms-entity-link"
                            href={`/college-admin/classes/${liveClass.class_id}/edit`}
                          >
                            {liveClass.class_name}
                          </Link>{" "}
                          /{" "}
                          <Link
                            className="lms-entity-link lms-entity-link-muted"
                            href={`/college-admin/classes/${liveClass.class_id}/edit`}
                          >
                            {liveClass.section_name}
                          </Link>
                        </div>
                      </div>
                      <div className="col-md-4">
                        <div className="text-muted small college-detail-field-label"><AdminIcon name="calendar" size={14}/><span>Academic Session</span></div>
                        <div className="fw-semibold">
                          <Link
                            className="lms-entity-link"
                            href={`/college-admin/academic-sessions/${liveClass.academic_session_id}/edit`}
                          >
                            {liveClass.academic_session}
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card border-0 shadow-sm college-detail-live-card live-detail-card-3">
                  <div className="card-body p-4">
                    <h5 className="fw-bold mb-4 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="live" size={17}/></span><span>Meeting Information</span></h5>
                    <div className="row g-3 college-detail-fields">
                      <div className="col-12">
                        <div className="text-muted small college-detail-field-label"><AdminIcon name="live" size={14}/><span>Meeting Link</span></div>
                        <div className="fw-semibold">
                          {formatValue(liveClass.meeting_link)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card border-0 shadow-sm college-detail-live-card live-detail-card-4">
                  <div className="card-body p-4">
                    <h5 className="fw-bold mb-4 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="live" size={17}/></span><span>Recording Information</span></h5>
                    {liveClass.recording.exists ? (
                      <>
                        <div className="row g-3 college-detail-fields">
                          <div className="col-md-4">
                            <div className="text-muted small college-detail-field-label"><AdminIcon name="documents" size={14}/><span>Title</span></div>
                            <div className="fw-semibold">
                              {formatValue(liveClass.recording.title)}
                            </div>
                          </div>
                          <div className="col-md-4">
                            <div className="text-muted small college-detail-field-label"><AdminIcon name="status" size={14}/><span>Status</span></div>
                            <span
                              className={
                                liveClass.recording.is_available
                                  ? "badge bg-success"
                                  : "badge bg-secondary"
                              }
                            >
                              {liveClass.recording.is_available
                                ? "Available"
                                : "Unavailable"}
                            </span>
                          </div>
                          <div className="col-md-4">
                            <div className="text-muted small college-detail-field-label"><AdminIcon name="calendar" size={14}/><span>Uploaded At</span></div>
                            <div className="fw-semibold">
                              {formatValue(liveClass.recording.uploaded_at)}
                            </div>
                          </div>
                        </div>

                        <hr className="my-4" />

                        <div className="row g-3 align-items-end">
                          <div className="col-md-4">
                            <label className="form-label fw-semibold">
                              Student Purchase Price
                            </label>
                            <input name="price"
                              type="number"
                              className="form-control"
                              min="0"
                              step="0.01"
                              value={recordingPrice}
                              onChange={(event) =>
                                setRecordingPrice(event.target.value)
                              }
                              placeholder="Set price"
                            />
                            <div className="form-text">
                              Leave empty to keep this recording unavailable for
                              purchase. Use 0 for free unlock.
                            </div>
                          </div>

                          <div className="col-md-4">
                            <label className="form-label fw-semibold">
                              Access Duration
                            </label>
                            <div className="input-group">
                              <input name="access_duration_days"
                                type="number"
                                className="form-control"
                                min="1"
                                step="1"
                                value={recordingAccessDays}
                                onChange={(event) =>
                                  setRecordingAccessDays(event.target.value)
                                }
                              />
                              <span className="input-group-text">days</span>
                            </div>
                          </div>

                          <div className="col-md-4">
                            <button
                              type="button"
                              className="btn btn-primary"
                              disabled={
                                savingRecordingSettings ||
                                !recordingAccessDays ||
                                Number(recordingAccessDays) <= 0
                              }
                              onClick={() => void saveRecordingSettings()}
                            >
                              {savingRecordingSettings
                                ? "Saving..."
                                : "Save Purchase Settings"}
                            </button>
                          </div>
                        </div>

                        {recordingMessage && (
                          <div className="alert alert-success mt-3 mb-0">
                            {recordingMessage}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-muted">
                        No recording is available for this live class.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
