"use client";
import { parentChildRecordHref } from "@/utils/parentChildSelection";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

import ParentSidebar from "@/components/parent/ParentSidebar";
import ParentTopbar from "@/components/parent/ParentTopbar";

import "../../../student/dashboard/dashboard.css";
import "../../parent-overview-refresh.css";
import ParentIcon, { type ParentIconName } from "@/components/parent/ParentIcon";
import { formatAdminName as formatPortalName } from "@/utils/adminFormat";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface ParentUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface Child {
  student_profile_id: number;
  student_user_id: number;
  name: string;
  relationship_label: string;
  email: string;
  phone: string;
  address: string;
  admission_number: string;
  roll_number: string;
  enrollment_id: number | null;
  class_id: number | null;
  section_id: number | null;
  academic_session_id: number | null;
  classroom_name: string;
  section_name: string;
  academic_session_name: string;
  relationship: string;
}

function savedParent(): ParentUser {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem("parent_user") || "{}");
  } catch {
    return {};
  }
}

function value(value?: string | null) {
  return value || "-";
}


export default function ParentChildDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const [parent] = useState<ParentUser>(savedParent);
  const [child, setChild] = useState<Child | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey,setRefreshKey]=useState(0);

  useEffect(() => {
    const token = localStorage.getItem("parent_access_token");

    if (!token) {
      router.replace("/parent/login");
      return;
    }

    let active = true;

    const load = async () => {
      setLoading(true);setError("");setChild(null);
      try {
        const response = await fetch(
          `${API_BASE}/api/accounts/parent/children/`,
          {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
          }
        );

        if (response.status === 401) {
          localStorage.removeItem("parent_access_token");
          localStorage.removeItem("parent_refresh_token");
          localStorage.removeItem("parent_user");
          router.replace("/parent/login");
          return;
        }

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result?.detail || "Unable to load child details.");
        }

        const found = (result.children || []).find(
          (item: Child) =>
            String(item.student_profile_id) === String(params.id)
        );

        if (!found) {
          throw new Error("This student is not linked to your account.");
        }

        if (active) setChild(found);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load child details."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();

    return () => {
      active = false;
    };
  }, [params.id, router,refreshKey]);
  const recordLinks:{label:string;description:string;href:string;icon:ParentIconName}[]=[{label:"Attendance",description:"Review class attendance",href:"/parent/attendance",icon:"attendance"},{label:"Assignments",description:"Track submitted and pending work",href:"/parent/assignments",icon:"assignments"},{label:"Results",description:"Review published exam results",href:"/parent/results",icon:"results"},{label:"Fees",description:"View fee and payment records",href:"/parent/fees",icon:"fees"},{label:"Documents",description:"Access class study materials",href:"/parent/documents",icon:"documents"}];

  return (
    <div className="student-dashboard">
      <ParentSidebar />

      <main className="student-dashboard-main">
        <ParentTopbar
          name={parent.name || parent.username || "Parent"}
          organization={parent.organization || ""}
        />

        <div className="student-dashboard-content">
          <div className="container-fluid pd-refresh pd-detail">
            <header className="pd-detail-heading"><div><span className="pd-kicker">PARENT PORTAL · LINKED STUDENT</span><h2>Student Details</h2><p>Review your child&apos;s profile and academic information.</p></div><Link className="btn btn-outline-primary btn-sm pd-back" href="/parent/children">← Back to My Children</Link></header>
            {error&&<div className="alert alert-danger pd-feedback" role="alert"><span>{error}</span><button type="button" className="btn btn-outline-danger btn-sm" disabled={loading} onClick={()=>setRefreshKey(key=>key+1)}>Try Again</button></div>}
            {loading?<div className="pd-panel pd-empty" role="status">Loading student details...</div>:child&&!error?<>
              <section className="pd-panel pd-identity" aria-label="Linked student overview">
                <div className="pd-identity-main"><span className="pd-avatar pd-avatar-large">{(child.name||"Student").trim().split(/\s+/).filter(Boolean).slice(0,2).map(part=>part.charAt(0)).join("").toUpperCase()||"S"}</span><div><span className="pd-kicker">LINKED STUDENT</span><h3>{formatPortalName(child.name)||child.name}</h3><p>Student ID: {child.admission_number||child.student_profile_id}</p><span className="pd-tag pd-blue">{child.relationship_label||"Unspecified"}</span></div></div>
                <dl className="pd-identity-metrics">{[["Class",child.classroom_name],["Section",child.section_name],["Roll Number",child.roll_number],["Academic Session",child.academic_session_name]].map(([label,field])=><div key={label}><dt>{label}</dt><dd>{value(field)}</dd></div>)}</dl>
              </section>
              <div className="pd-details-grid">
                <section className="pd-panel"><div className="pd-heading"><span className="pd-icon pd-red"><ParentIcon name="school" size={21}/></span><div><h2>Academic Information</h2><p>Admission and current class details.</p></div></div><dl className="pd-fields">{[["Admission Number",child.admission_number],["Roll Number",child.roll_number],["Academic Session",child.academic_session_name],["Class",child.classroom_name],["Section",child.section_name],["Relationship",child.relationship_label||"Unspecified"]].map(([label,field])=><div key={label}><dt>{label}</dt><dd>{value(field)}</dd></div>)}</dl></section>
                <section className="pd-panel"><div className="pd-heading"><span className="pd-icon pd-red"><ParentIcon name="profile" size={21}/></span><div><h2>Contact Information</h2><p>Student contact and residential details.</p></div><span className="pd-tag pd-slate">View only</span></div><dl className="pd-contact">{[["Email",child.email],["Phone",child.phone],["Address",child.address]].map(([label,field])=><div key={label}><dt>{label}</dt><dd>{value(field)}</dd></div>)}</dl></section>
              </div>
              <section className="pd-panel"><div className="pd-heading"><span className="pd-icon pd-red"><ParentIcon name="documents" size={21}/></span><div><h2>Open Student Records</h2><p>Attendance, assignments, results and documents open for this student. Select your child on the Fees page.</p></div></div><div className="pd-records">{recordLinks.map(item=><Link className="pd-quick-item" href={["/parent/attendance","/parent/assignments","/parent/results","/parent/documents"].includes(item.href)?parentChildRecordHref(item.href,child.student_profile_id):item.href} key={item.href}><span className="pd-icon pd-blue"><ParentIcon name={item.icon} size={18}/></span><div><strong>{item.label}</strong><small>{item.description}</small></div><ParentIcon name="arrow" size={15}/></Link>)}</div></section>
            </>:null}
          </div>
        </div>
      </main>
    </div>
  );
}
