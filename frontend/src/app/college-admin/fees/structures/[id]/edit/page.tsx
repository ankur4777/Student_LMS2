"use client";
import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import FeeStructureForm from "@/components/college-admin/FeeStructureForm";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import "../../../../../teacher/dashboard/dashboard.css";
import "../../../../students/students.css";
import AdminIcon from "@/components/college-admin/AdminIcon";
import { AccountSetupGuide } from "@/components/college-admin/AccountCreateFields";
function saved(){if(typeof window==="undefined")return{};try{return JSON.parse(localStorage.getItem("college_admin_user")||"{}")}catch{return{}}}
export default function EditFeeStructurePage(){const p=useParams<{id:string}>(),router=useRouter(),[a]=useState<any>(saved);return <div className="teacher-dashboard college-admin-students-ui student-create-redesign college-edit-redesign fee-edit-redesign"><CollegeAdminSidebar/><main className="teacher-dashboard-main"><CollegeAdminTopbar name={a.name||a.username||"College Admin"} organization={a.organization||""}/><div className="teacher-dashboard-content student-management-page"><div className="container-fluid"><div className="student-page-header"><div><button type="button" className="student-back-link mb-3" onClick={()=>router.push("/college-admin/fees/structures")}><AdminIcon name="back" size={17}/> Back to Fee Structures</button><div className="student-page-kicker">FINANCE &amp; REPORTS</div><h1>Edit Fee Structure</h1><p className="text-muted mb-0">Update fee structure details and components.</p></div></div><div className="student-form-shell"><div className="student-create-main"><FeeStructureForm structureId={p.id}/></div><AccountSetupGuide title="Editing Guidance" items={["Review the academic session and class.","Update each fee component and check the calculated total.","Review the due date and activation status before saving."]}/></div></div></div></main></div>}