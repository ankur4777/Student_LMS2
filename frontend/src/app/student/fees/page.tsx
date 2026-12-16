"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";
import PortalEmptyActions from "@/components/portal/PortalEmptyActions";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import StudentFeatureRestricted, {
  isClassFeatureRestricted,
} from "@/components/student/StudentFeatureRestricted";
import StudentIcon from "@/components/student/StudentIcon";
import StudentSidebar from "@/components/student/studentsidebar";
import StudentTopbar from "@/components/student/studentTopbar";
import { useCurrency } from "@/hooks/useCurrency";
import { formatAdminDate } from "@/utils/adminFormat";

import "../dashboard/dashboard.css";
import "./fees.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

type FeeInstallment = {
  id: number;
  name: string;
  amount: string;
  paid_amount: string;
  outstanding_amount: string;
  due_date: string;
  status: string;
};

type FeePayment = {
  id: number;
  amount: string;
  payment_date: string;
  payment_method: string;
  reference_number: string;
  installment?: { name: string } | null;
};

type Fee = {
  id: number;
  payable_amount: string;
  paid_amount: string;
  outstanding_amount: string;
  due_date: string;
  status: string;
  fee_structure: { name: string };
  academic_session: { name: string };
  installments?: FeeInstallment[];
  payments?: FeePayment[];
};

interface StudentUser {
  username?: string;
  name?: string;
  organization?: string;
}

function getSavedStudent(): StudentUser {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    return JSON.parse(
      localStorage.getItem("student_user") || "{}"
    );
  } catch {
    return {};
  }
}

function statusLabel(value: string) {
  return String(value || "")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function statusTone(value: string) {
  const normalized = String(value || "").toLowerCase();

  if (normalized === "paid") return "is-paid";
  if (normalized === "overdue") return "is-overdue";
  if (normalized === "partially_paid") return "is-partial";

  return "is-pending";
}

const formatDate = formatAdminDate;

export default function StudentFeesPage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();
  const [student] = useState<StudentUser>(getSavedStudent);
  const [fees, setFees] = useState<Fee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloadError,setDownloadError]=useState("");
  const [downloadPath,setDownloadPath]=useState<string|null>(null);
  const [proofError,setProofError]=useState("");
  const [refreshKey,setRefreshKey]=useState(0);
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState("all");
  const [payFee, setPayFee] = useState<Fee | null>(null);
  const [proofAmount, setProofAmount] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submittingProof, setSubmittingProof] = useState(false);
  const [proofMessage, setProofMessage] = useState("");
  const { formatCurrency: money, base_currency, currency, preferred_currency, loading: currencyLoading } = useCurrency("student");

  useEffect(() => {
    const token = localStorage.getItem("student_access_token");

    if (!token) {
      router.replace("/student/login");
      return;
    }

    async function loadFees() {
      try {
        setLoading(true);
        setError("");

        const response = await feedbackFetch(
          `${API_BASE}/api/fees/student/`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
          }, feedbackScopeRef.current
        );

        if (response.status === 401) {
          localStorage.removeItem("student_access_token");
          localStorage.removeItem("student_refresh_token");
          localStorage.removeItem("student_user");
          router.replace("/student/login");
          return;
        }

        const contentType =
          response.headers.get("content-type") || "";

        if (!contentType.includes("application/json")) {
          throw new Error(
            "Fees are temporarily unavailable. Please refresh the page."
          );
        }

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result?.detail || "Unable to load fees."
          );
        }

        setFees(result.student_fees || []);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load fees."
        );
      } finally {
        setLoading(false);
      }
    }

    void loadFees();
  }, [router,refreshKey]);

  const totals = useMemo(
    () =>
      fees.reduce(
        (summary, fee) => ({
          payable:
            summary.payable +
            Number(fee.payable_amount || 0),
          paid:
            summary.paid +
            Number(fee.paid_amount || 0),
          pending:
            summary.pending +
            Number(fee.outstanding_amount || 0),
        }),
        {
          payable: 0,
          paid: 0,
          pending: 0,
        }
      ),
    [fees]
  );

  const filters=[["all","All"],["pending","Pending"],["partially_paid","Partially Paid"],["paid","Paid"],["overdue","Overdue"]] as const;
  const term=search.trim().toLowerCase();
  const visibleFees=fees.filter(fee=>(filter==="all"||fee.status===filter)&&[fee.fee_structure?.name,fee.academic_session?.name,statusLabel(fee.status)].some(value=>(value||"").toLowerCase().includes(term)));
  const paidPercent=totals.payable>0?Math.max(0,Math.min(100,totals.paid/totals.payable*100)):null;
  const downloadPdf = async (
    path: string,
    filename: string
  ) => {
    const token = localStorage.getItem("student_access_token");

    if (!token) {
      router.replace("/student/login");
      return;
    }

    if(downloadPath)return;
    setDownloadError("");
    setDownloadPath(path);

    try {
      const response = await feedbackFetch(
        `${API_BASE}${path}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }, feedbackScopeRef.current
      );

      if (!response.ok) {
        const data = await response
          .json()
          .catch(() => ({}));

        throw new Error(
          data.detail || "Unable to download document."
        );
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");

      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch (err) {
      setDownloadError(err instanceof Error?err.message:"Unable to download document.");
    } finally {setDownloadPath(null);}
  };

  const submitPaymentProof = async () => {
    if(submittingProof)return;
    if (!payFee || !proofFile || !proofAmount) {
      setProofError("Enter the amount and select a payment proof document.");
      return;
    }

    const amount=Number(proofAmount);
    if(!Number.isFinite(amount)||amount<=0||amount>Number(payFee.outstanding_amount)||!/^\d+(\.\d{1,2})?$/.test(proofAmount)){setProofError("Enter a valid amount up to the outstanding balance, with at most two decimal places.");return;}
    if (proofFile.size > 5 * 1024 * 1024) {
      setProofError("Payment proof must be 5 MB or smaller.");
      return;
    }

    const token = localStorage.getItem("student_access_token");
    if (!token) {
      router.replace("/student/login");
      return;
    }

    setSubmittingProof(true);
    setProofError("");
    setProofMessage("");

    try {
      const formData = new FormData();
      formData.append("amount", proofAmount);
      formData.append("proof_document", proofFile);

      const response = await feedbackFetch(
        `${API_BASE}/api/fees/student/${payFee.id}/payment-proof/`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        }, feedbackScopeRef.current
      );

      const contentType = response.headers.get("content-type") || "";

      if (response.status === 413) {
        throw new Error(
          "The server rejected the upload because the file is too large. Please upload a file up to 5 MB."
        );
      }

      if (!contentType.includes("application/json")) {
        throw new Error(
          `Unable to submit payment proof (server returned ${response.status}).`
        );
      }

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result?.detail || "Unable to submit payment proof.");
      }

      setProofMessage(
        "Payment proof submitted successfully. Waiting for college verification."
      );
      setPayFee(null);
      setProofFile(null);
      setProofAmount("");
    } catch (err) {
      setProofError(
        err instanceof Error
          ? err.message
          : "Unable to submit payment proof."
      );
    } finally {
      setSubmittingProof(false);
    }
  };

  const featureRestricted =
    isClassFeatureRestricted(error);

  return (
    <div ref={feedbackScopeRef} className="student-dashboard">
      <StudentSidebar />

      <main className="student-dashboard-main">
        <StudentTopbar
          name={
            student.name ||
            student.username ||
            "Student"
          }
          organization={student.organization || ""}
        />

        <div className="student-dashboard-content">
          <div className="container-fluid">{!currencyLoading && currency !== base_currency && <div className="alert alert-light small">Displayed amounts are estimates in {currency}. Payments and ledger amounts are recorded in {base_currency}.</div>}{!currencyLoading && preferred_currency && currency !== preferred_currency && <div className="alert alert-warning small">Exchange rate unavailable. Showing {base_currency} amounts instead.</div>}
            {featureRestricted ? (
              <StudentFeatureRestricted featureName="Fees" />
            ) : (
              <div className="student-fees-page sf-refresh">
                <section className="student-fees-header">
                  <div>
                    <div className="student-fees-kicker">
                      STUDENT PORTAL
                    </div>
                    <h1>My Fees</h1>
                    <p>
                      Review your fee balance, installments,
                      payments and receipts.
                    </p>
                  </div>

                  <span className="student-fees-header-icon">
                    <StudentIcon name="fees" size={22} />
                  </span>
                </section>

                {error && (
                  <div className="alert alert-danger sf-feedback" role="alert"><span>{error}</span><button type="button" className="btn btn-outline-danger btn-sm" disabled={loading} onClick={()=>{setLoading(true);setError("");setRefreshKey(k=>k+1);}}>Try Again</button></div>
                )}

                {downloadError&&<div className="alert alert-danger sf-feedback" role="alert"><span>{downloadError}</span><button type="button" className="btn btn-outline-secondary btn-sm" onClick={()=>setDownloadError("")}>Dismiss</button></div>}

                {proofMessage && (
                  <div className="alert alert-success">
                    {proofMessage}
                  </div>
                )}

                {loading ? (
                  <section className="student-fees-card">
                    <div className="student-fees-loading">
                      Loading fee details...
                    </div>
                  </section>
                ) : !error ? (
                  <>
                    <section className="student-fees-summary">
                      <article className="student-fees-summary-card">
                        <span className="student-fees-summary-icon">
                          <StudentIcon name="fees" size={20} />
                        </span>
                        <div>
                          <span>Total Payable</span>
                          <strong>{money(totals.payable)}</strong>
                          <small>
                            Total fee assigned to you
                          </small>
                        </div>
                      </article>

                      <article className="student-fees-summary-card is-paid">
                        <span className="student-fees-summary-icon">
                          <StudentIcon name="fees" size={20} />
                        </span>
                        <div>
                          <span>Total Paid</span>
                          <strong>{money(totals.paid)}</strong>
                          <small>
                            Payments recorded so far
                          </small>
                        </div>
                      </article>

                      <article className="student-fees-summary-card is-pending">
                        <span className="student-fees-summary-icon">
                          <StudentIcon name="clock" size={20} />
                        </span>
                        <div>
                          <span>Total Pending</span>
                          <strong>{money(totals.pending)}</strong>
                          <small>
                            Remaining outstanding balance
                          </small>
                        </div>
                      </article>
                    </section>

                    <section className="student-fees-card sf-directory">
                      <div className="sf-heading"><span className="sf-icon"><StudentIcon name="fees" size={22}/></span><div><h2>Fee Overview <span className="sf-count">{fees.length} assigned</span></h2><p>Track assigned fees, installments and verified payments.</p></div></div>
                      {paidPercent!==null&&<div className="sf-progress"><div><strong>Payment progress</strong><span>{paidPercent.toFixed(1)}% paid</span></div><progress max={100} value={paidPercent} aria-label="Percentage of total fees paid"/></div>}
                      {fees.length>0&&<><div className="sf-search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" className="form-control" placeholder="Search fee or academic session..." aria-label="Search assigned fees" value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="sf-filters" aria-label="Filter fee status">{filters.map(([key,label])=><button type="button" key={key} className={`sf-filter ${filter===key?"is-active":""}`} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{label}<span>{fees.filter(f=>key==="all"||f.status===key).length}</span></button>)}</div></>}
                    {fees.length === 0 ? (
                      <div className="sf-empty-box">
                        <div className="portal-empty-state student-fees-empty">
                          <span className="student-fees-empty-icon">
                            <StudentIcon name="fees" size={24} />
                          </span>
                          <strong>No fees assigned yet</strong>
                          <p>
                            Fee details will appear here once
                            your college assigns them.
                          </p><PortalEmptyActions links={[["Buy Recorded Courses","/student/recorded-courses"]]} />
                        </div>
                      </div>
                    ) : visibleFees.length===0 ? <div className="sf-empty-box student-fees-empty"><strong>No matching fees</strong><p>Try another search or status filter.</p><button type="button" className="btn btn-outline-primary btn-sm" onClick={()=>{setSearch("");setFilter("all");}}>Clear Filters</button></div> : (
                      <section className="student-fees-list">
                        {visibleFees.map((fee) => (
                          <article
                            className="student-fees-card"
                            key={fee.id}
                          >
                            <header className="student-fee-card-header">
                              <div>
                                <span className="student-fee-session">
                                  {fee.academic_session?.name ||
                                    "Academic session"}
                                </span>
                                <h2>
                                  {fee.fee_structure?.name ||
                                    "Fee"}
                                </h2>
                              </div>

                              <div className="student-fee-header-actions">
                                <span
                                  className={`student-fee-status ${statusTone(
                                    fee.status
                                  )}`}
                                >
                                  {statusLabel(fee.status)}
                                </span>

                                <button
                                  type="button"
                                  className="btn btn-outline-primary btn-sm sf-action"
                                  disabled={downloadPath!==null}
                                  onClick={() =>
                                    void downloadPdf(
                                      `/api/fees/documents/invoice/${fee.id}/`,
                                      `fee-invoice-${fee.id}.pdf`
                                    )
                                  }
                                >
                                  <StudentIcon name="documents" size={16}/>{downloadPath===`/api/fees/documents/invoice/${fee.id}/`?"Downloading...":"Download Invoice"}
                                </button>

                                {Number(fee.outstanding_amount) > 0 && (
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm sf-action"
                                    onClick={() => {
                                      setPayFee(fee);
                                      setProofAmount(fee.outstanding_amount);
                                      setProofFile(null);
                                      setProofError("");
                                    }}
                                  >
                                    <StudentIcon name="fees" size={16}/> Pay Fee
                                  </button>
                                )}
                              </div>
                            </header>

                            <div className="student-fee-overview">
                              <div>
                                <span>Due Date</span>
                                <strong>
                                  {formatDate(fee.due_date)}
                                </strong>
                              </div>
                              <div>
                                <span>Payable</span>
                                <strong>
                                  {money(fee.payable_amount)}
                                </strong>
                              </div>
                              <div>
                                <span>Paid</span>
                                <strong>
                                  {money(fee.paid_amount)}
                                </strong>
                              </div>
                              <div>
                                <span>Pending</span>
                                <strong>
                                  {money(
                                    fee.outstanding_amount
                                  )}
                                </strong>
                              </div>
                            </div>

                            <div className="student-fees-section">
                              <div className="student-fees-section-heading">
                                <div>
                                  <h3>Installments</h3>
                                  <p>
                                    Scheduled fee payments and
                                    their current status.
                                  </p>
                                </div>
                                <span>
                                  {fee.installments?.length || 0}
                                </span>
                              </div>

                              <div className="table-responsive student-fees-table-wrap">
                                <table className="table align-middle student-fees-table">
                                  <thead>
                                    <tr>
                                      <th>Name</th>
                                      <th>Amount</th>
                                      <th>Paid</th>
                                      <th>Pending</th>
                                      <th>Due Date</th>
                                      <th>Status</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {fee.installments?.length ? (
                                      fee.installments.map(
                                        (installment) => (
                                          <tr
                                            key={
                                              installment.id
                                            }
                                          >
                                            <td>
                                              <strong>
                                                {
                                                  installment.name
                                                }
                                              </strong>
                                            </td>
                                            <td>
                                              {money(
                                                installment.amount
                                              )}
                                            </td>
                                            <td>
                                              {money(
                                                installment.paid_amount
                                              )}
                                            </td>
                                            <td>
                                              {money(
                                                installment.outstanding_amount
                                              )}
                                            </td>
                                            <td>
                                              {formatDate(
                                                installment.due_date
                                              )}
                                            </td>
                                            <td>
                                              <span
                                                className={`student-fee-status ${statusTone(
                                                  installment.status
                                                )}`}
                                              >
                                                {statusLabel(
                                                  installment.status
                                                )}
                                              </span>
                                            </td>
                                          </tr>
                                        )
                                      )
                                    ) : (
                                      <tr>
                                        <td
                                          colSpan={6}
                                          className="student-fees-table-empty"
                                        >
                                          No installments
                                          configured.
                                        </td>
                                      </tr>
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            </div>

                            <div className="student-fees-section">
                              <div className="student-fees-section-heading">
                                <div>
                                  <h3>Payment History</h3>
                                  <p>
                                    Payments recorded against
                                    this fee.
                                  </p>
                                </div>
                                <span>
                                  {fee.payments?.length || 0}
                                </span>
                              </div>

                              <div className="table-responsive student-fees-table-wrap">
                                <table className="table align-middle student-fees-table">
                                  <thead>
                                    <tr>
                                      <th>Date</th>
                                      <th>Amount</th>
                                      <th>Method</th>
                                      <th>Installment</th>
                                      <th>Reference</th>
                                      <th>Receipt</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {fee.payments?.length ? (
                                      fee.payments.map(
                                        (payment) => (
                                          <tr key={payment.id}>
                                            <td>
                                              {formatDate(
                                                payment.payment_date
                                              )}
                                            </td>
                                            <td>
                                              <strong>
                                                {money(
                                                  payment.amount
                                                )}
                                              </strong>
                                            </td>
                                            <td>
                                              {statusLabel(
                                                payment.payment_method
                                              )}
                                            </td>
                                            <td>
                                              {payment.installment
                                                ?.name ||
                                                "General"}
                                            </td>
                                            <td>
                                              {payment.reference_number ||
                                                "-"}
                                            </td>
                                            <td>
                                              <button
                                                type="button"
                                                className="btn btn-outline-primary btn-sm sf-action"
                                                disabled={downloadPath!==null}
                                                onClick={() =>
                                                  void downloadPdf(
                                                    `/api/fees/documents/receipt/${payment.id}/`,
                                                    `fee-receipt-${payment.id}.pdf`
                                                  )
                                                }
                                              >
                                                <StudentIcon name="documents" size={15}/>{downloadPath===`/api/fees/documents/receipt/${payment.id}/`?"Downloading...":"Receipt"}
                                              </button>
                                            </td>
                                          </tr>
                                        )
                                      )
                                    ) : (
                                      <tr>
                                        <td
                                          colSpan={6}
                                          className="student-fees-table-empty"
                                        >
                                          No payments recorded.
                                        </td>
                                      </tr>
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </article>
                        ))}
                      </section>
                    )}
                    <div className="sf-list-footer" aria-live="polite">Showing {visibleFees.length} of {fees.length} fees</div>
                    </section>
                  </>
                ) : null}
              </div>
            )}

            {payFee && (
              <>
                <div
                  className="modal fade show d-block"
                  tabIndex={-1}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="sf-proof-title"
                >
                  <div className="modal-dialog modal-dialog-centered">
                    <div className="modal-content sf-proof-modal">
                      <div className="modal-header">
                        <div>
                          <h5 className="modal-title" id="sf-proof-title">Submit Fee Payment Proof</h5>
                          <small className="text-muted">
                            {payFee.fee_structure?.name || "Fee"}
                          </small>
                        </div>
                        <button
                          type="button"
                          className="btn-close"
                          aria-label="Close"
                          disabled={submittingProof}
                          onClick={() => setPayFee(null)}
                        />
                      </div>
                      <div className="modal-body">
                        <div className="sf-proof-note">Your payment is recorded only after college verification. Upload proof in the original ledger currency.</div>
                        {proofError&&<div className="alert alert-danger" role="alert">{proofError}</div>}
                        <div className="mb-3">
                          <label className="form-label" htmlFor="sf-proof-amount">Amount Paid ({base_currency})</label>
                          <input
                            id="sf-proof-amount"
                            disabled={submittingProof}
                            type="number"
                            min="0.01"
                            step="0.01"
                            max={payFee.outstanding_amount}
                            className="form-control"
                            value={proofAmount}
                            onChange={(event) =>
                              setProofAmount(event.target.value)
                            }
                          />
                          <div className="form-text">
                            Pending balance: {money(payFee.outstanding_amount)}
                          </div>
                        </div>
                        <div>
                          <label className="form-label" htmlFor="sf-proof-file">
                            Payment Proof
                          </label>
                          <input
                            id="sf-proof-file"
                            disabled={submittingProof}
                            type="file"
                            className="form-control"
                            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                            onChange={(event) =>
                              setProofFile(
                                event.target.files?.[0] || null
                              )
                            }
                          />
                          <div className="form-text">
                            Upload PDF, JPG, PNG or WEBP. Maximum 5 MB.
                          </div>
                        </div>
                      </div>
                      <div className="modal-footer">
                        <button
                          type="button"
                          className="btn btn-outline-secondary"
                          onClick={() => setPayFee(null)}
                          disabled={submittingProof}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => void submitPaymentProof()}
                          disabled={
                            submittingProof ||
                            !proofFile ||
                            !proofAmount
                          }
                        >
                          {submittingProof
                            ? "Submitting..."
                            : "Submit Proof"}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="modal-backdrop fade show" />
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
