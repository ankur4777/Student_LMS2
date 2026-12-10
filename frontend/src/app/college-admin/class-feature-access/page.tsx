"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";
import SearchableSelect from "@/components/common/SearchableSelect";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";

import "../../teacher/dashboard/dashboard.css";
import "../detail-pages.css";
import "../manage-pages.css";

import { getApiBaseUrl } from "@/lib/apiBaseUrl";
const API_BASE = getApiBaseUrl();

interface AdminUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface ClassRoom {
  id: number;
  name: string;
  academic_session: string;
}

interface FeatureAccess {
  key: string;
  label: string;
  student_enabled: boolean;
  parent_enabled: boolean;
  parent_supported: boolean;
}

function getSavedAdmin(): AdminUser {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    return JSON.parse(
      localStorage.getItem("college_admin_user") || "{}"
    );
  } catch {
    return {};
  }
}

export default function CollegeAdminClassFeatureAccessPage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();
  const [admin] = useState<AdminUser>(getSavedAdmin);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [selectedClassId, setSelectedClassId] = useState("");
  const [features, setFeatures] = useState<FeatureAccess[]>([]);
  const [savedFeatures, setSavedFeatures] = useState<FeatureAccess[]>([]);
  const hasUnsavedChanges = JSON.stringify(features) !== JSON.stringify(savedFeatures);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const warnOnUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const warnOnLink = (event: MouseEvent) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      const button = event.target instanceof Element ? event.target.closest("button") : null;
      if (!(link instanceof HTMLAnchorElement) && button?.textContent?.trim() !== "Logout") return;
      if (link instanceof HTMLAnchorElement && (link.target === "_blank" || link.hasAttribute("download") || link.href === window.location.href)) return;
      if (!window.confirm("Discard unsaved changes?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    const warnOnHistoryNavigation = (event: Event) => {
      if ((event as Event & { navigationType?: string }).navigationType === "traverse" && event.cancelable && !window.confirm("Discard unsaved changes?")) event.preventDefault();
    };
    window.addEventListener("beforeunload", warnOnUnload);
    document.addEventListener("click", warnOnLink, true);
    navigation?.addEventListener("navigate", warnOnHistoryNavigation);
    return () => {
      window.removeEventListener("beforeunload", warnOnUnload);
      document.removeEventListener("click", warnOnLink, true);
      navigation?.removeEventListener("navigate", warnOnHistoryNavigation);
    };
  }, [hasUnsavedChanges]);

  const clearSession = useCallback(() => {
    localStorage.removeItem("college_admin_access_token");
    localStorage.removeItem("college_admin_refresh_token");
    localStorage.removeItem("college_admin_user");
  }, []);

  const request = useCallback(
    async (url: string, options: RequestInit = {}) => {
      const token = localStorage.getItem(
        "college_admin_access_token"
      );

      if (!token) {
        router.replace("/college-admin/login");
        throw new Error("Unauthorized");
      }

      const response = await feedbackFetch(url, {
        ...options,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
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
        throw new Error(
          result?.detail ||
            "Unable to manage class feature access."
        );
      }

      return result;
    },
    [clearSession, router]
  );

  const loadFeatureAccess = useCallback(
    async (classId: string) => {
      if (!classId) {
        setFeatures([]);
        setSavedFeatures([]);
        return;
      }

      const url = new URL(
        `${API_BASE}/api/academics/college-admin/class-feature-access/`, window.location.origin
      );
      url.searchParams.set("class_id", classId);

      const result = await request(url.toString());
      setFeatures(result.features || []);
      setSavedFeatures(result.features || []);
    },
    [request]
  );

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        setError("");

        const result = await request(
          `${API_BASE}/api/academics/college-admin/classes/`
        );

        if (!active) {
          return;
        }

        const classList: ClassRoom[] = result.classes || [];
        setClasses(classList);

        if (classList.length > 0) {
          const firstClassId = String(classList[0].id);
          setSelectedClassId(firstClassId);
          await loadFeatureAccess(firstClassId);
        }
      } catch (err) {
        if (
          active &&
          err instanceof Error &&
          err.message !== "Unauthorized"
        ) {
          setError(err.message);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void load();

    return () => {
      active = false;
    };
  }, [loadFeatureAccess, request]);

  const handleClassChange = async (classId: string) => {
    if (classId === selectedClassId || (hasUnsavedChanges && !window.confirm("Discard unsaved changes?"))) return;
    setSelectedClassId(classId);
    setFeatures([]);
    setSavedFeatures([]);
    setError("");
    setMessage("");
    setLoading(true);

    try {
      await loadFeatureAccess(classId);
    } catch (err) {
      if (
        err instanceof Error &&
        err.message !== "Unauthorized"
      ) {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const toggleStudentAccess = (featureKey: string) => {
    setFeatures((current) =>
      current.map((feature) =>
        feature.key === featureKey
          ? {
              ...feature,
              student_enabled: !feature.student_enabled,
            }
          : feature
      )
    );
    setMessage("");
  };

  const toggleParentAccess = (featureKey: string) => {
    setFeatures((current) =>
      current.map((feature) =>
        feature.key === featureKey &&
        feature.parent_supported
          ? {
              ...feature,
              parent_enabled: !feature.parent_enabled,
            }
          : feature
      )
    );
    setMessage("");
  };

  const saveAccess = async () => {
    if (!selectedClassId || !features.length || loading || saving) {
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const featureMap = Object.fromEntries(
        features.map((feature) => [
          feature.key,
          {
            student_enabled: feature.student_enabled,
            ...(feature.parent_supported
              ? { parent_enabled: feature.parent_enabled }
              : {}),
          },
        ])
      );

      const result = await request(
        `${API_BASE}/api/academics/college-admin/class-feature-access/`,
        {
          method: "PATCH",
          body: JSON.stringify({
            class_id: Number(selectedClassId),
            features: featureMap,
          }),
        }
      );

      setFeatures(result.features || []);
      setSavedFeatures(result.features || []);
      setMessage(
        result.message ||
          "Class feature access updated successfully."
      );
    } catch (err) {
      if (
        err instanceof Error &&
        err.message !== "Unauthorized"
      ) {
        setError(err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div ref={feedbackScopeRef} className="teacher-dashboard college-admin-feature-access college-detail-redesign college-manage-redesign manage-class-feature-access">
      <CollegeAdminSidebar />

      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={
            admin.name ||
            admin.username ||
            "College Admin"
          }
          organization={admin.organization || ""}
        />

        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <div className="mb-4">
              <h2 className="fw-bold mb-1">
                Class Feature Access
              </h2>

              <p className="text-muted mb-0">
                Control student and parent access independently for
                each class.
              </p>
            </div>

            {error && (
              <div className="alert alert-danger">
                {error}
              </div>
            )}

            {hasUnsavedChanges && <div className="alert alert-warning" role="status">You have unsaved changes. Select Save Access to apply them.</div>}
            {message && (
              <div className="alert alert-success">
                {message}
              </div>
            )}

            <div className="card border-0 shadow-sm mb-4">
              <div className="card-body p-4">
                <label className="form-label fw-semibold">
                  Select Class
                </label>

                <SearchableSelect name="class_id" searchLabel="Search classes"
                  className="form-select"
                  value={selectedClassId}
                  onChange={(event) =>
                    void handleClassChange(
                      event.target.value
                    )
                  }
                  disabled={classes.length === 0 || loading || saving}
                >
                  {classes.length === 0 ? (
                    <option value="">
                      No Classes Available
                    </option>
                  ) : (
                    classes.map((item) => (
                      <option
                        key={item.id}
                        value={item.id}
                      >
                        {item.name} -{" "}
                        {item.academic_session}
                      </option>
                    ))
                  )}
                </SearchableSelect>
              </div>
            </div>

            {loading ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center text-muted">
                  Loading feature access...
                </div>
              </div>
            ) : classes.length === 0 ? (
              <div className="card border-0 shadow-sm">
                <div className="card-body py-5 text-center">
                  <h5 className="fw-bold">
                    No Classes
                  </h5>

                  <p className="text-muted mb-0">
                    Create a class before configuring
                    feature access.
                  </p>
                </div>
              </div>
            ) : (
              <div className="card border-0 shadow-sm">
                <div className="card-body p-4">
                  <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap mb-4">
                    <div>
                      <h5 className="fw-bold mb-1 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="status" size={17}/></span><span>Class Feature Permissions</span></h5>

                      <p className="text-muted mb-0">
                        Student and parent permissions are separate.
                        Parent access is shown only for features
                        available in the Parent Portal.
                      </p>
                    </div>

                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void saveAccess()}
                      disabled={saving || loading || features.length === 0}
                    >
                      {saving
                        ? "Saving..."
                        : "Save Access"}
                    </button>
                  </div>

                  {features.length === 0 && <div className="alert alert-warning">Permissions could not be loaded. Select a class again to retry.</div>}
                  <div className="manage-permission-grid">
                    {features.map((feature) => (
                      <div
                        className="manage-permission-item"
                        key={feature.key}
                      >
                        <div className="border rounded-3 p-3 h-100 manage-permission-card">
                          <div className="fw-semibold mb-3">
                            {feature.label}
                            {feature.key === "assignment_reopen" && <p className="small text-muted fw-normal mt-1 mb-0">Allow students to request a new deadline for expired assignments and teachers to approve those requests. Existing approved extensions remain valid.</p>}
                          </div>

                          <div className="d-flex flex-column gap-2">
                            <div className="d-flex justify-content-between align-items-center gap-3">
                              <div>
                                <div className="fw-medium">
                                  Student Access
                                </div>
                                <small className="text-muted">
                                  {feature.student_enabled
                                    ? "Allowed"
                                    : "Restricted"}
                                </small>
                              </div>

                              <div className="form-check form-switch m-0">
                                <input
                                  className="form-check-input"
                                  type="checkbox"
                                  role="switch"
                                  disabled={saving}
                                  aria-label={`Toggle student access for ${feature.label}`}
                                  checked={
                                    feature.student_enabled
                                  }
                                  onChange={() =>
                                    toggleStudentAccess(
                                      feature.key
                                    )
                                  }
                                />
                              </div>
                            </div>

                            {feature.parent_supported ? (
                              <div className="d-flex justify-content-between align-items-center gap-3 border-top pt-3">
                                <div>
                                  <div className="fw-medium">
                                    Parent Access
                                  </div>
                                  <small className="text-muted">
                                    {feature.parent_enabled
                                      ? "Allowed"
                                      : "Restricted"}
                                  </small>
                                </div>

                                <div className="form-check form-switch m-0">
                                  <input
                                    className="form-check-input"
                                    type="checkbox"
                                    role="switch"
                                  disabled={saving}
                                    aria-label={`Toggle parent access for ${feature.label}`}
                                    checked={
                                      feature.parent_enabled
                                    }
                                    onChange={() =>
                                      toggleParentAccess(
                                        feature.key
                                      )
                                    }
                                  />
                                </div>
                              </div>
                            ) : (
                              <div className="border-top pt-3 text-muted small">
                                Parent access is not applicable to
                                this feature.
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
