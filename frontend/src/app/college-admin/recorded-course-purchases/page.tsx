"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";
import { formatUiLabel } from "@/utils/uiLabel";
import RecordedPurchaseProof from "@/components/recorded/RecordedPurchaseProof";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";

import { formatAdminDate, formatAdminMoney as money } from "@/utils/adminFormat";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import AdminIcon from "@/components/college-admin/AdminIcon";


import "../../teacher/dashboard/dashboard.css";
import "../detail-pages.css";
import "../manage-pages.css";

const API_BASE = getApiBaseUrl();

type StudentSummary = {
  id: number;
  name: string;
  admission_number: string;
};

type CoursePurchase = {
  id: number;
  course: {
    id: number;
    title: string;
  };
  student: StudentSummary;
  buyer_type: string;
  amount: string;
  status: string;
  payment_method: string;
  payment_reference: string;
  has_payment_proof?: boolean;
  payment_needs_review?: boolean;
  paid_at: string | null;
  created_at: string;
};

type ClassPurchase = {
  id: number;
  recording: {
    id: number;
    public_id: string;
    title: string;
    live_class_title: string;
    class_date: string;
    subject_name: string;
  };
  student: StudentSummary;
  buyer_type: string;
  amount: string;
  status: string;
  payment_method: string;
  payment_reference: string;
  has_payment_proof?: boolean;
  payment_needs_review?: boolean;
  paid_at: string | null;
  created_at: string;
};

type VerifyTarget =
  | {
      type: "course";
      id: number;
      title: string;
    }
  | {
      type: "class";
      id: number;
      title: string;
    };

function getSavedAdmin() {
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

function purchaseBadge(status: string) {
  if (status === "paid") {
    return "badge bg-success";
  }
  if (status === "pending") {
    return "badge bg-warning text-dark";
  }
  return "badge bg-secondary";
}

export default function RecordedContentPurchasesPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const verifyDialogRef = useFeedbackFormRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [admin] = useState<any>(getSavedAdmin);

  const [coursePurchases, setCoursePurchases] = useState<CoursePurchase[]>([]);
  const [classPurchases, setClassPurchases] = useState<ClassPurchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [verifyTarget, setVerifyTarget] = useState<VerifyTarget | null>(null);
  const [method, setMethod] = useState("cash");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const verificationHasProof = verifyTarget?.type === "course"
    ? coursePurchases.find(p => p.id === verifyTarget.id)?.has_payment_proof
    : classPurchases.find(p => p.id === verifyTarget?.id)?.has_payment_proof;


  const load = useCallback(async () => {
    const token = localStorage.getItem("college_admin_access_token");

    if (!token) {
      router.replace("/college-admin/login");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const headers = {
        Authorization: `Bearer ${token}`,
      };

      const [courseResponse, classResponse] = await Promise.all([
        feedbackFetch(
          `${API_BASE}/api/recorded-courses/college-admin/purchases/`,
          { headers, cache: "no-store" }, feedbackFormRef.current
        ),
        feedbackFetch(
          `${API_BASE}/api/recorded-courses/college-admin/recorded-class-purchases/`,
          { headers, cache: "no-store" }, feedbackFormRef.current
        ),
      ]);

      if (courseResponse.status === 401 || classResponse.status === 401) {
        router.replace("/college-admin/login");
        return;
      }

      const [courseResult, classResult] = await Promise.all([
        courseResponse.json().catch(() => ({})),
        classResponse.json().catch(() => ({})),
      ]);

      if (!courseResponse.ok) {
        throw new Error(
          courseResult?.detail || "Unable to load recorded course purchases."
        );
      }

      if (!classResponse.ok) {
        throw new Error(
          classResult?.detail || "Unable to load recorded class purchases."
        );
      }

      setCoursePurchases(courseResult.purchases || []);
      setClassPurchases(classResult.purchases || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load purchases."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const dialog = verifyDialogRef.current;
    if (!dialog) return;
    if (verifyTarget && !dialog.open) dialog.showModal();
    else if (!verifyTarget && dialog.open) dialog.close();
    if (!verifyTarget) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [verifyTarget]);

  function closeVerification() {
    if (busy) return;
    setVerifyTarget(null);
    setError("");
    setReference("");
  }

  async function verify(event: FormEvent) {
    event.preventDefault();

    if (!verifyTarget || busy) {
      return;
    }
    if (!verificationHasProof && !reference.trim()) {
      setError("Payment proof or a verified transaction/receipt reference is required.");
      return;
    }

    const token = localStorage.getItem("college_admin_access_token");

    if (!token) {
      return;
    }

    setBusy(true);
    setError("");

    try {
      const endpoint =
        verifyTarget.type === "course"
          ? `${API_BASE}/api/recorded-courses/college-admin/purchases/${verifyTarget.id}/verify/`
          : `${API_BASE}/api/recorded-courses/college-admin/recorded-class-purchases/${verifyTarget.id}/verify/`;

      const response = await feedbackFetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          payment_method: method,
          payment_reference: reference,
        }),
      }, feedbackFormRef.current);

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          result?.detail ||
            result?.payment_method ||
            result?.payment_reference ||
            "Unable to verify payment."
        );
      }

      setVerifyTarget(null);
      setReference("");
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to verify payment."
      );
    } finally {
      setBusy(false);
    }
  }

  async function rejectPending(type: "course" | "class", id: number, title: string) {
    if (!window.confirm(`Reject pending purchase for "${title}"? No payment will be verified or deleted.`)) return;
    const token = localStorage.getItem("college_admin_access_token");
    if (!token) { router.replace("/college-admin/login"); return; }
    setBusy(true);
    setError("");
    try {
      const endpoint = type === "course"
        ? `${API_BASE}/api/recorded-courses/college-admin/purchases/${id}/reject/`
        : `${API_BASE}/api/recorded-courses/college-admin/recorded-class-purchases/${id}/reject/`;
      const response = await feedbackFetch(endpoint, {
        method: "POST", headers: { Authorization: `Bearer ${token}` },
      }, feedbackFormRef.current);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Unable to reject purchase.");
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to reject purchase."); }
    finally { setBusy(false); }
  }

  const pending =
    coursePurchases.filter((item) => item.status === "pending").length +
    classPurchases.filter((item) => item.status === "pending").length;

  return (
    <div className="teacher-dashboard college-detail-redesign college-manage-redesign manage-recorded-course-purchases">
      <CollegeAdminSidebar />

      <main className="teacher-dashboard-main">
        <CollegeAdminTopbar
          name={admin.name || admin.username || "College Admin"}
          organization={admin.organization || ""}
        />

        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <div className="d-flex justify-content-between align-items-start flex-wrap gap-3 mb-4">
              <div>
                <h2 className="fw-bold mb-1">Recorded Content Purchases</h2>
                <p className="text-muted mb-0">
                  Verify payments before students receive access to recorded
                  courses or individual class recordings.
                </p>
              </div>
              <span className="badge bg-warning text-dark fs-6">
                {pending} Pending
              </span>
            </div>

            {error && !verifyTarget && <div className="alert alert-danger" role="alert">{error}</div>}

            <div className="card border-0 shadow-sm mb-4">
              <div className="card-body border-bottom">
                <h5 className="fw-bold mb-1 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="fees" size={17}/></span><span>Recorded Course Purchases</span></h5>
                <div className="text-muted small">
                  Purchases for complete recorded courses.
                </div>
              </div>

              <div className="table-responsive">
                {loading ? (
                  <div className="p-5 text-center text-muted">
                    Loading purchases...
                  </div>
                ) : coursePurchases.length === 0 ? (
                  <div className="p-5 text-center text-muted">
                    No recorded course purchases yet.
                  </div>
                ) : (
                  <table className="table align-middle mb-0 college-detail-table">
                    <thead>
                      <tr>
                        <th scope="col">Student</th>
                        <th scope="col">Course</th>
                        <th scope="col">Buyer</th>
                        <th scope="col">Amount</th>
                        <th scope="col">Created</th>
                        <th scope="col">Status</th>
                        <th scope="col">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {coursePurchases.map((purchase) => (
                        <tr key={purchase.id}>
                          <td>
                            <div className="fw-semibold">
                              {purchase.student.name}
                            </div>
                            <small className="text-muted">
                              {purchase.student.admission_number || "-"}
                            </small>
                          </td>
                          <td>{purchase.course.title}</td>
                          <td className="text-capitalize">
                            {purchase.buyer_type}
                          </td>
                          <td>{money(purchase.amount)}</td>
                          <td>
                            {formatAdminDate(purchase.created_at)}
                          </td>
                          <td>
                            <span className={purchaseBadge(purchase.status)}>
                              {formatUiLabel(purchase.status)}
                            </span>
                          </td>
                          <td>
                            {purchase.payment_needs_review && <div className="small text-warning">Payment evidence needs review</div>}
                            <RecordedPurchaseProof type="course" purchaseId={purchase.id} hasProof={purchase.has_payment_proof} role="college-admin" />
                            {purchase.status === "pending" ? (
                              <div className="d-flex gap-2 flex-wrap">
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                disabled={busy}
                                aria-haspopup="dialog"
                                onClick={() => {
                                  setError("");
                                  setVerifyTarget({
                                    type: "course",
                                    id: purchase.id,
                                    title: purchase.course.title,
                                  });
                                  setMethod(purchase.payment_method || "cash");
                                  setReference(purchase.payment_reference || "");
                                }}
                              >
                                Verify Payment
                              </button>
                              <button type="button" className="btn btn-outline-danger btn-sm" disabled={busy} onClick={() => void rejectPending("course", purchase.id, purchase.course.title)}>Reject</button>
                              </div>
                            ) : (
                              <div>
                                <small>
                                  {purchase.payment_method || (purchase.status === "paid" ? "Verified" : purchase.status === "failed" ? "Rejected" : purchase.status)}
                                </small>
                                {purchase.payment_reference && (
                                  <div className="text-muted small">
                                    {purchase.payment_reference}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            <div className="card border-0 shadow-sm">
              <div className="card-body border-bottom">
                <h5 className="fw-bold mb-1 college-detail-heading"><span className="college-detail-heading-icon"><AdminIcon name="fees" size={17}/></span><span>Recorded Class Purchases</span></h5>
                <div className="text-muted small">
                  Purchases for individual recordings uploaded after live
                  classes.
                </div>
              </div>

              <div className="table-responsive">
                {loading ? (
                  <div className="p-5 text-center text-muted">
                    Loading purchases...
                  </div>
                ) : classPurchases.length === 0 ? (
                  <div className="p-5 text-center text-muted">
                    No recorded class purchases yet.
                  </div>
                ) : (
                  <table className="table align-middle mb-0 college-detail-table">
                    <thead>
                      <tr>
                        <th scope="col">Student</th>
                        <th scope="col">Recorded Class</th>
                        <th scope="col">Subject / Date</th>
                        <th scope="col">Amount</th>
                        <th scope="col">Created</th>
                        <th scope="col">Status</th>
                        <th scope="col">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {classPurchases.map((purchase) => (
                        <tr key={purchase.id}>
                          <td>
                            <div className="fw-semibold">
                              {purchase.student.name}
                            </div>
                            <small className="text-muted">
                              {purchase.student.admission_number || "-"}
                            </small>
                          </td>
                          <td>{purchase.recording.title}</td>
                          <td>
                            <div>{purchase.recording.subject_name}</div>
                            <small className="text-muted">
                              {formatAdminDate(purchase.recording.class_date)}
                            </small>
                          </td>
                          <td>{money(purchase.amount)}</td>
                          <td>
                            {formatAdminDate(purchase.created_at)}
                          </td>
                          <td>
                            <span className={purchaseBadge(purchase.status)}>
                              {formatUiLabel(purchase.status)}
                            </span>
                          </td>
                          <td>
                            {purchase.payment_needs_review && <div className="small text-warning">Payment evidence needs review</div>}
                            <RecordedPurchaseProof type="class" purchaseId={purchase.id} hasProof={purchase.has_payment_proof} role="college-admin" />
                            {purchase.status === "pending" ? (
                              <div className="d-flex gap-2 flex-wrap">
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                disabled={busy}
                                aria-haspopup="dialog"
                                onClick={() => {
                                  setError("");
                                  setVerifyTarget({
                                    type: "class",
                                    id: purchase.id,
                                    title: purchase.recording.title,
                                  });
                                  setMethod(purchase.payment_method || "cash");
                                  setReference(purchase.payment_reference || "");
                                }}
                              >
                                Verify Payment
                              </button>
                              <button type="button" className="btn btn-outline-danger btn-sm" disabled={busy} onClick={() => void rejectPending("class", purchase.id, purchase.recording.title)}>Reject</button>
                              </div>
                            ) : (
                              <div>
                                <small>
                                  {purchase.payment_method || (purchase.status === "paid" ? "Verified" : purchase.status === "failed" ? "Rejected" : purchase.status)}
                                </small>
                                {purchase.payment_reference && (
                                  <div className="text-muted small">
                                    {purchase.payment_reference}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            <dialog ref={verifyDialogRef} className="purchase-verify-dialog" aria-labelledby="purchase-verify-title" onCancel={event => { event.preventDefault(); closeVerification(); }}>
              {verifyTarget && <>
                <div className="purchase-verify-header">
                  <span className="purchase-verify-icon"><AdminIcon name="fees" size={21}/></span>
                  <div className="purchase-verify-heading">
                    <h2 id="purchase-verify-title">Verify Payment</h2>
                    <p>{verifyTarget.title}</p>
                  </div>
                  <button type="button" className="purchase-verify-close" aria-label="Close payment verification" disabled={busy} onClick={closeVerification}>×</button>
                </div>
                <form ref={feedbackFormRef} onSubmit={verify}>
                  <div className="purchase-verify-body">
                    <div className="alert alert-warning purchase-verify-warning">
                      Confirm that payment has actually been received before verifying. Verification immediately grants the student access.
                    </div>
                    {error && <div className="alert alert-danger purchase-verify-error" role="alert">{error}</div>}
                    <div className="purchase-verify-fields">
                      <div>
                        <label className="form-label" htmlFor="purchase-verify-method">Payment Method <span className="text-danger">*</span></label>
                        <select id="purchase-verify-method" name="payment_method" className="form-select" value={method} onChange={event => setMethod(event.target.value)} required disabled={busy}>
                          <option value="cash">Cash</option>
                          <option value="bank_transfer">Bank Transfer</option>
                          <option value="upi">UPI</option>
                          <option value="card">Card</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label className="form-label" htmlFor="purchase-verify-reference">Payment Reference {!verificationHasProof && <span className="text-danger">*</span>}</label>
                        <input id="purchase-verify-reference" name="payment_reference" className="form-control" value={reference} onChange={event => setReference(event.target.value)} placeholder="Receipt / UTR / transaction reference" required={!verificationHasProof} maxLength={120} pattern={method === "upi" ? "[0-9]{12}" : undefined} aria-describedby="purchase-verify-reference-help" readOnly={busy}/>
                        <small id="purchase-verify-reference-help" className="text-muted">{method === "upi" ? "Enter the verified 12-digit UPI reference." : "Required without uploaded proof. Check the receipt or bank transaction before granting access."}</small>
                      </div>
                    </div>
                  </div>
                  <div className="purchase-verify-footer">
                    <button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={closeVerification}>Cancel</button>
                    <button type="submit" className="btn btn-success" disabled={busy}>{busy ? "Verifying..." : "Confirm & Grant Access"}</button>
                  </div>
                </form>
              </>}
            </dialog>          </div>
        </div>
      </main>
    </div>
  );
}
