"use client";
import { useRef as useFeedbackScopeRef } from "react";
import { feedbackFetch } from "@/utils/formFeedback";
import PortalEmptyActions, { PortalEmptyIcon } from "@/components/portal/PortalEmptyActions";
import { formatAdminName as formatPortalName } from "@/utils/adminFormat";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import ParentFeatureRestricted, {
  isParentClassFeatureRestricted,
} from "@/components/parent/ParentFeatureRestricted";
import ParentSidebar from "@/components/parent/ParentSidebar";
import ParentTopbar from "@/components/parent/ParentTopbar";
import { useCurrency } from "@/hooks/useCurrency";

import "../../student/dashboard/dashboard.css";
import "../parent-records-refresh.css";
import {RecordHeading,RecordPicker,RecordStudent,RecordMetrics,RecordStatus} from "@/components/parent/ParentRecordUI";
import {formatAdminDate} from "@/utils/adminFormat";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

type Child = {
  student_profile_id: number;
  name: string;
  username: string;
  roll_number: string;
  classroom_name: string;
  section_name: string;
};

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

export default function ParentFeesPage() {
  const feedbackScopeRef = useFeedbackScopeRef<HTMLDivElement>(null);
  const router = useRouter();
  const [parent, setParent] = useState<any>({});
  const [children, setChildren] = useState<Child[]>([]);
  const [selected, setSelected] = useState("");
  const [fees, setFees] = useState<Fee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloadError,setDownloadError]=useState("");
  const [proofError,setProofError]=useState("");
  const [downloadPath,setDownloadPath]=useState("");
  const [search,setSearch]=useState("");
  const [statusFilter,setStatusFilter]=useState("all");
  const [proofMessage, setProofMessage] = useState("");
  const [payFee, setPayFee] = useState<Fee | null>(null);
  const [proofAmount, setProofAmount] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [submittingProof, setSubmittingProof] = useState(false);
  const { formatCurrency: money, base_currency, currency, preferred_currency, loading: currencyLoading } = useCurrency("parent");

  const clearSession = () => {
    localStorage.removeItem("parent_access_token");
    localStorage.removeItem("parent_refresh_token");
    localStorage.removeItem("parent_user");
  };

  const label = (value: string) =>
    value
      .replaceAll("_", " ")
      .replace(/\b\w/g, (character) => character.toUpperCase());

  const downloadPdf = async (path: string, filename: string) => {
    const token = localStorage.getItem("parent_access_token");
    if (!token) {
      router.replace("/parent/login");
      return;
    }

    if(downloadPath)return;
    setDownloadError("");setDownloadPath(path);

    try {
      const response = await feedbackFetch(`${API_BASE}${path}`, {
        headers: { Authorization: `Bearer ${token}` },
      }, feedbackScopeRef.current);

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.detail || "Unable to download document.");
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
      setDownloadError(
        err instanceof Error ? err.message : "Unable to download document."
      );
    } finally {setDownloadPath("");}
  };

  const loadFees = async (token: string, studentId: string) => {
    setLoading(true);
    setError("");

    try {
      const response = await feedbackFetch(
        `${API_BASE}/api/fees/parent/student/${studentId}/`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        }, feedbackScopeRef.current
      );

      if (response.status === 401) {
        clearSession();
        router.replace("/parent/login");
        return;
      }

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Unable to load fees.");
      }

      setFees(data.student_fees || []);
    } catch (err) {
      setFees([]);
      setError(err instanceof Error ? err.message : "Unable to load fees.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const token = localStorage.getItem("parent_access_token");
    if (!token) {
      router.replace("/parent/login");
      return;
    }

    try {
      setParent(JSON.parse(localStorage.getItem("parent_user") || "{}"));
    } catch {
      setParent({});
    }

    (async () => {
      try {
        const response = await feedbackFetch(
          `${API_BASE}/api/accounts/parent/children/`,
          {
            headers: { Authorization: `Bearer ${token}` },
          }, feedbackScopeRef.current
        );

        if (response.status === 401) {
          clearSession();
          router.replace("/parent/login");
          return;
        }

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.detail || "Unable to load children.");
        }

        const list = data.children || [];
        setChildren(list);

        if (list.length) {
          const id = String(list[0].student_profile_id);
          setSelected(id);
          await loadFees(token, id);
        } else {
          setLoading(false);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to load children."
        );
        setLoading(false);
      }
    })();
  }, [router]);

  const totals = useMemo(
    () =>
      fees.reduce(
        (summary, fee) => ({
          payable: summary.payable + Number(fee.payable_amount || 0),
          paid: summary.paid + Number(fee.paid_amount || 0),
          pending: summary.pending + Number(fee.outstanding_amount || 0),
        }),
        { payable: 0, paid: 0, pending: 0 }
      ),
    [fees]
  );

  const selectedChild = children.find(
    (child) => String(child.student_profile_id) === selected
  );
  const featureRestricted = isParentClassFeatureRestricted(error);

  const changeChild = async (id: string) => {
    if(loading||submittingProof||!children.some(child=>String(child.student_profile_id)===id))return;
    setSelected(id);
    setError("");setDownloadError("");setProofError("");setSearch("");setStatusFilter("all");
    setFees([]);
    setPayFee(null);
    setProofFile(null);
    setProofAmount("");
    setProofMessage("");

    const token = localStorage.getItem("parent_access_token");
    if (token && id) {
      await loadFees(token, id);
    }
  };

  const submitPaymentProof = async () => {
    if(submittingProof)return;
    if (!payFee || !selected || !proofAmount || !proofFile) {
      setProofError("Enter the amount and select a payment proof document.");
      return;
    }

    const amount=Number(proofAmount);
    if(!Number.isFinite(amount)||amount<=0||amount>Number(payFee.outstanding_amount)||!/^\d+(\.\d{1,2})?$/.test(proofAmount)){setProofError("Enter a valid amount up to the outstanding balance, with at most two decimal places.");return;}
    if (proofFile.size > 5 * 1024 * 1024) {
      setProofError("Payment proof must be 5 MB or smaller.");
      return;
    }

    const token = localStorage.getItem("parent_access_token");
    if (!token) {
      router.replace("/parent/login");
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
        `${API_BASE}/api/fees/parent/student/${selected}/fee/${payFee.id}/payment-proof/`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        }, feedbackScopeRef.current
      );

      if (response.status === 401) {
        clearSession();
        router.replace("/parent/login");
        return;
      }

      if (response.status === 413) {
        throw new Error(
          "The server rejected the upload because the file is too large. Please upload a file up to 5 MB."
        );
      }

      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new Error(
          `Unable to submit payment proof (server returned ${response.status}).`
        );
      }

      const result = await response.json();
      if (!response.ok) {
        throw new Error(
          result?.detail || "Unable to submit payment proof."
        );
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

  const filteredFees=fees.filter(fee=>(statusFilter==="all"||fee.status===statusFilter)&&[fee.fee_structure?.name,fee.academic_session?.name].some(value=>(value||"").toLowerCase().includes(search.trim().toLowerCase())));
  const feeStatuses=Array.from(new Set(fees.map(fee=>fee.status)));
  const paidPercent=totals.payable>0?Math.min(100,Math.max(0,100*totals.paid/totals.payable)):null;

  return (
    <div ref={feedbackScopeRef} className="student-dashboard">
      <ParentSidebar />

      <main className="student-dashboard-main">
        <ParentTopbar
          name={formatPortalName(parent.name) || parent.username || "Parent"}
          organization={parent.organization || ""}
        />

        <div className="student-dashboard-content">
          <div className="container-fluid pr-refresh pr-fees">{!currencyLoading && currency !== base_currency && <div className="alert alert-light small">Displayed amounts are estimates in {currency}. Payments and ledger amounts are recorded in {base_currency}.</div>}{!currencyLoading && preferred_currency && currency !== preferred_currency && <div className="alert alert-warning small">Exchange rate unavailable. Showing {base_currency} amounts instead.</div>}
            <RecordHeading title="Child Fees" description="Review fee balances, installments, payments and receipts for your linked children."/>
            <RecordPicker list={children} value={selected} onChange={id=>void changeChild(id)} disabled={loading||submittingProof} allowEmpty={false}/>
            {error&&!featureRestricted&&<div className="alert alert-danger" role="alert">{error}</div>}
            {downloadError&&<div className="alert alert-danger" role="alert">{downloadError} <button className="btn btn-outline-secondary btn-sm" type="button" onClick={()=>setDownloadError("")}>Dismiss</button></div>}
            {proofMessage&&<div className="alert alert-success" role="status">{proofMessage}</div>}
            {loading?<div className="pr-panel pr-empty" role="status">Loading fees...</div>:!error&&selected&&selectedChild?<><RecordStudent student={selectedChild}/><RecordMetrics items={[{label:"Total Payable",value:money(totals.payable),tone:"blue",icon:"fees",note:"Assigned fees"},{label:"Total Paid",value:money(totals.paid),tone:"green",icon:"attendance",note:"Recorded payments"},{label:"Total Pending",value:money(totals.pending),tone:"amber",icon:"calendar",note:"Outstanding balance"}]}/></>:!error&&!children.length?<div className="pr-panel pr-empty">No linked children found.</div>:null}
            {featureRestricted && (
              <ParentFeatureRestricted
                featureName="Fees"
                childName={selectedChild?.name}
              />
            )}

            {!loading &&
              !error &&
              selected &&
              fees.length === 0 && (
                <div className="pr-panel">
                  <div className="portal-empty-state pr-empty pr-fee-empty"><PortalEmptyIcon />
                    No fees assigned to this child.<PortalEmptyActions links={[["Recorded Courses","/parent/recorded-courses"],["My Children","/parent/children"]]} />
                  </div>
                </div>
              )}

            {!loading&&!error&&fees.length>0&&<section className="pr-panel"><div className="pr-toolbar"><div><h5>Fee Overview <span className="pr-count">{fees.length}</span></h5><p>Track assigned fees and recorded payments.</p></div><div className="pr-controls"><label>Search<input className="form-control" type="search" placeholder="Fee or academic session..." value={search} onChange={e=>setSearch(e.target.value)}/></label><label>Status<select className="form-select" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">All Status</option>{feeStatuses.map(status=><option key={status} value={status}>{label(status)}</option>)}</select></label></div></div>{paidPercent!==null&&<div className="pr-progress"><div><strong>Payment Progress</strong><span>{paidPercent.toFixed(1)}% paid</span></div><progress value={paidPercent} max={100} aria-label="Percentage of assigned fees paid"/></div>}{!filteredFees.length&&<div className="pr-empty">No matching fees. <button type="button" className="btn btn-outline-primary btn-sm" onClick={()=>{setSearch("");setStatusFilter("all");}}>Clear Filters</button></div>}</section>}
            {!loading&&!error&&filteredFees.map((fee) => (
              <div className="pr-panel pr-fee-card" key={fee.id}>
                <div className="pr-toolbar">
                  <h5>{fee.fee_structure?.name || "Fee"}</h5>

                  <div className="d-flex gap-2 align-items-center flex-wrap">
                    <button
                      type="button"
                      className="btn btn-outline-primary btn-sm"
                      disabled={!!downloadPath}
                      onClick={() =>
                        void downloadPdf(
                          `/api/fees/documents/invoice/${fee.id}/`,
                          `fee-invoice-${fee.id}.pdf`
                        )
                      }
                    >
                      {downloadPath===`/api/fees/documents/invoice/${fee.id}/`?"Downloading...":"Download Invoice"}
                    </button>

                    {Number(fee.outstanding_amount) > 0 && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setPayFee(fee);
                          setProofAmount(fee.outstanding_amount);
                          setProofFile(null);
                          setProofError("");
                          setProofMessage("");
                        }}
                      >
                        Pay Fee
                      </button>
                    )}

                    <RecordStatus status={fee.status}/>
                  </div>
                </div>

                <div className="pr-fee-overview">
                  <div className="col-md-3">
                    <strong>Session</strong>
                    <div>{fee.academic_session?.name || "-"}</div>
                  </div>
                  <div className="col-md-3">
                    <strong>Due Date</strong>
                    <div>{formatAdminDate(fee.due_date)}</div>
                  </div>
                  <div className="col-md-2">
                    <strong>Payable</strong>
                    <div>{money(fee.payable_amount)}</div>
                  </div>
                  <div className="col-md-2">
                    <strong>Paid</strong>
                    <div>{money(fee.paid_amount)}</div>
                  </div>
                  <div className="col-md-2">
                    <strong>Pending</strong>
                    <div>{money(fee.outstanding_amount)}</div>
                  </div>
                </div>

                <h6>Installments</h6>
                <div className="table-responsive pr-table mb-3">
                  <table className="table align-middle">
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
                        fee.installments.map((installment) => (
                          <tr key={installment.id}>
                            <td>{installment.name}</td>
                            <td>{money(installment.amount)}</td>
                            <td>{money(installment.paid_amount)}</td>
                            <td>
                              {money(installment.outstanding_amount)}
                            </td>
                            <td>{formatAdminDate(installment.due_date)}</td>
                            <td><RecordStatus status={installment.status}/></td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={6} className="text-muted">
                            No installments.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <h6>Payment History</h6>
                <div className="table-responsive pr-table">
                  <table className="table align-middle">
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
                        fee.payments.map((payment) => (
                          <tr key={payment.id}>
                            <td>{formatAdminDate(payment.payment_date)}</td>
                            <td>{money(payment.amount)}</td>
                            <td>{label(payment.payment_method)}</td>
                            <td>
                              {payment.installment?.name || "General"}
                            </td>
                            <td>{payment.reference_number || "-"}</td>
                            <td>
                              <button
                                type="button"
                                className="btn btn-outline-secondary btn-sm"
                                disabled={!!downloadPath}
                                onClick={() =>
                                  void downloadPdf(
                                    `/api/fees/documents/receipt/${payment.id}/`,
                                    `fee-receipt-${payment.id}.pdf`
                                  )
                                }
                              >
                                {downloadPath===`/api/fees/documents/receipt/${payment.id}/`?"Downloading...":"Receipt"}
                              </button>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={6} className="text-muted">
                            No payments recorded.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}

            {payFee && (
              <>
                <div
                  className="modal fade show d-block"
                  tabIndex={-1}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="pr-proof-title"
                >
                  <div className="modal-dialog modal-dialog-centered">
                    <div className="modal-content">
                      <div className="modal-header">
                        <div>
                          <h5 className="modal-title" id="pr-proof-title">
                            Submit Fee Payment Proof
                          </h5>
                          <small className="text-muted">
                            {selectedChild?.name || "Child"} ·{" "}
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
                        <div className="pr-note mb-3">Payments are recorded after college verification. Enter the amount in {base_currency}.</div>
                        {proofError&&<div className="alert alert-danger" role="alert">{proofError}</div>}
                        <div className="mb-3">
                          <label className="form-label" htmlFor="pr-proof-amount">
                            Amount Paid ({base_currency})
                          </label>
                          <input
                            id="pr-proof-amount"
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
                            Pending balance:{" "}
                            {money(payFee.outstanding_amount)}
                          </div>
                        </div>

                        <div>
                          <label className="form-label" htmlFor="pr-proof-file">
                            Payment Proof
                          </label>
                          <input
                            id="pr-proof-file"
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
