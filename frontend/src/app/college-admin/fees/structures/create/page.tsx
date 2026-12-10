"use client";
import CollegeAdminSidebar from "@/components/college-admin/CollegeAdminSidebar";
import CollegeAdminTopbar from "@/components/college-admin/CollegeAdminTopbar";
import FeeStructureForm from "@/components/college-admin/FeeStructureForm";
import { useState } from "react";
import Link from "next/link";
import AdminIcon from "@/components/college-admin/AdminIcon";
import { AccountSetupGuide } from "@/components/college-admin/AccountCreateFields";
import "../../../students/students.css";
import "../../../../teacher/dashboard/dashboard.css";
function saved(){if(typeof window==="undefined")return{};try{return JSON.parse(localStorage.getItem("college_admin_user")||"{}")}catch{return{}}}
export default function CreateFeeStructurePage(){const [a]=useState<any>(saved);return <div className="teacher-dashboard college-admin-students-ui student-create-redesign college-create-standard fee-create-redesign"><CollegeAdminSidebar/><main className="teacher-dashboard-main"><CollegeAdminTopbar name={a.name||a.username||"College Admin"} organization={a.organization||""}/><div className="teacher-dashboard-content student-management-page"><div className="container-fluid"><div className="student-page-header"><div><Link className="student-back-link mb-3" href="/college-admin/fees/structures"><AdminIcon name="back" size={17}/> Back to Fee Structures</Link><div className="student-page-kicker">FINANCE &amp; REPORTS</div><h1>Create Fee Structure</h1><p>Set the class fee and break it into fee components.</p></div></div><div className="student-form-shell"><div className="student-create-main"><FeeStructureForm/></div><AccountSetupGuide title="Fee Structure Setup" items={["Choose the academic session and class.","Add each charge as a separate component. The total is calculated automatically.","Review the due date and activation status before saving."]}/></div></div></div></main></div>}