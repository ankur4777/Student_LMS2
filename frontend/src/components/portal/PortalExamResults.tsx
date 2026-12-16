"use client";

import { useState } from "react";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";

type SubjectResult = {
  subject_id: number;
  subject_name: string;
  marks_obtained: string;
  maximum_marks: string;
  percentage: number;
  remarks: string;
  teacher_name: string;
};

type ExamResult = {
  id: number;
  name: string;
  exam_date: string;
  classroom_name: string;
  section_name: string;
  subjects: SubjectResult[];
  total_obtained: number;
  total_maximum: number;
  percentage: number;
};

const percent = (value: number) => Number.isFinite(value) ? `${Number(value.toFixed(2))}%` : "—";
const dateLabel = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value || "—" : date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
};

type ResultTokenKey = "student_access_token" | "parent_access_token";

function printResult(exam: ExamResult, studentName: string, rollNumber: string, tokenKey: ResultTokenKey) {
  // Open synchronously from the click so popup blockers do not block async branding.
  const openedPopup = window.open("", "_blank", "width=960,height=820");
  if (!openedPopup) return false;
  // Keep a non-null Window reference for nested asynchronous branding callbacks.
  const popup: Window = openedPopup;
  popup.opener = null;
  const doc = popup.document;
  doc.title = exam.name + " - Examination Result";
  const style = doc.createElement("style");
  style.textContent = `
    @page{size:A4 portrait;margin:14mm}
    *{box-sizing:border-box}
    body{margin:0;background:#f5f7fa;color:#172033;font:13px/1.5 Arial,Helvetica,sans-serif}
    .toolbar{max-width:820px;margin:18px auto 0;padding:0 16px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
    .toolbar p{margin:0;color:#526174;font-size:12px;flex:1}
    button{font:600 13px Arial,sans-serif;cursor:pointer;background:#bd1728;color:#fff;border:1px solid #bd1728;padding:11px 15px;border-radius:7px}
    button:disabled{opacity:.5;cursor:not-allowed}
    button:focus-visible{outline:2px solid #172033;outline-offset:3px}
    .report{background:#fff;max-width:788px;margin:16px auto 32px;padding:28px;border:1px solid #dfe4eb;border-top:5px solid #bd1728;border-radius:10px;box-shadow:0 5px 22px #1720330b;overflow-wrap:anywhere}
    .brand{display:flex;align-items:center;gap:17px;padding-bottom:18px;border-bottom:1px solid #dfe4eb}
    .logo{width:78px;height:78px;flex:0 0 78px;display:grid;place-items:center;border:1px solid #dfe4eb;border-radius:10px;background:#fff;overflow:hidden}
    .logo img{width:100%;height:100%;padding:5px;object-fit:contain}
    .initials{font-size:23px;font-weight:700;color:#bd1728}
    .brand-copy{flex:1;min-width:0}
    .brand-copy h1{font-size:23px;line-height:1.25;margin:0 0 5px}
    .brand-copy p{margin:0;font-size:11px;color:#64748b;letter-spacing:1.4px;text-transform:uppercase;font-weight:700}
    .published{font-size:11px;font-weight:700;color:#08752f;background:#e3f6e8;border:1px solid #bfe1c8;border-radius:20px;padding:6px 11px;white-space:nowrap}
    .heading{margin:20px 0 14px}
    .heading h2{font-size:22px;color:#bd1728;margin:0 0 4px;line-height:1.3}
    .heading h3{font-size:16px;margin:0;font-weight:700}
    .details{display:grid;grid-template-columns:1fr 1fr;gap:12px 20px;padding:14px;background:#f5f7fa;border:1px solid #dfe4eb;border-radius:8px}
    .field{min-width:0}
    .field span,.metric span{display:block;color:#526174;font-size:11px;font-weight:600;margin-bottom:4px}
    .field strong{font-size:13px;display:block}
    .metrics{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin:16px 0 20px}
    .metric{border:1px solid #dfe4eb;border-radius:8px;padding:12px;min-width:0}
    .metric strong{display:block;font-size:19px;line-height:1.3;font-variant-numeric:tabular-nums}
    .metric.score{background:#f4fbf6;border-color:#bfe1c8}
    .metric.score strong{color:#08752f}
    .section-title{font-size:15px;margin:0 0 9px;color:#172033}
    table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:11px;margin:0 0 16px}
    th,td{border:1px solid #dfe4eb;padding:9px 7px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
    thead th{background:#bd1728;color:#fff;font-weight:700}
    tbody tr:nth-child(even){background:#f5f7fa}
    .num{text-align:center;font-variant-numeric:tabular-nums}
    tfoot th,tfoot td{background:#eef1f5;font-weight:700}
    .foot{border-top:1px solid #dfe4eb;padding-top:12px;color:#64748b;font-size:10px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
    .foot p{margin:0}
    .brand,.heading,.details,.metrics,.metric,.foot,tr{break-inside:avoid}
    .section-title{break-after:avoid}
    thead{display:table-header-group}
    @media screen and (max-width:560px){.report{margin:10px;padding:14px}.brand{flex-wrap:wrap;gap:10px}.logo{width:56px;height:56px;flex-basis:56px}.brand-copy h1{font-size:18px}.metrics{gap:5px}.metric{padding:7px}.metric strong{font-size:15px}th,td{padding:5px 3px;font-size:10px}}
    @media print{html,body{background:#fff;margin:0;padding:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}.toolbar{display:none!important}.report{max-width:none;margin:0;padding:0;border:0;border-top:4px solid #bd1728;padding-top:12px;border-radius:0;box-shadow:none}table{font-size:10.5px}th,td{padding:7px 5px}}
  `;
  doc.head.appendChild(style);
  const meta = doc.createElement("meta"); meta.name = "viewport"; meta.content = "width=device-width, initial-scale=1"; doc.head.appendChild(meta);
  doc.documentElement.lang = "en";
  function add(tag: string, value: string, parent: HTMLElement, className = "") {
    const el = doc.createElement(tag);
    el.textContent = value;
    if (className) el.className = className;
    parent.appendChild(el);
    return el;
  }
  const toolbar = add("div", "", doc.body, "toolbar");
  const message = add("p", "Loading college branding…", toolbar);
  const retry = add("button", "Retry Branding", toolbar) as HTMLButtonElement;
  retry.hidden = true;
  const button = add("button", "Print / Save as PDF", toolbar) as HTMLButtonElement;
  button.disabled = true;
  button.addEventListener("click", () => popup.print());
  const report = add("main", "", doc.body, "report");
  const brand = add("header", "", report, "brand");
  const logo = add("div", "", brand, "logo");
  const initials = add("span", "", logo, "initials");
  const brandCopy = add("div", "", brand, "brand-copy");
  const institution = add("h1", "Loading institution…", brandCopy);
  add("p", "Academic examination report", brandCopy);
  add("span", "Published", brand, "published");
  const heading = add("div", "", report, "heading");
  add("h2", "Examination Result", heading);
  add("h3", exam.name, heading);
  const details = add("section", "", report, "details");
  const field = (label: string, value: string) => {
    const item = add("div", "", details, "field");
    add("span", label, item);
    add("strong", value || "—", item);
  };
  field("Student Name", studentName);
  field("Roll Number", rollNumber);
  field("Class / Section", [exam.classroom_name, exam.section_name].filter(Boolean).join(" / "));
  field("Exam Date", dateLabel(exam.exam_date));
  const metrics = add("section", "", report, "metrics");
  [["Marks Obtained", String(exam.total_obtained)], ["Maximum Marks", String(exam.total_maximum)], ["Overall Percentage", percent(exam.percentage)]].forEach(([label, value], index) => {
    const metric = add("div", "", metrics, index === 2 ? "metric score" : "metric");
    add("span", label, metric); add("strong", value, metric);
  });
  add("h3", "Subject-wise Results", report, "section-title");
  const table = doc.createElement("table");
  report.appendChild(table);
  const cols = doc.createElement("colgroup");
  ["22%","12%","13%","14%","22%","17%"].forEach(width=>{const col=doc.createElement("col");col.style.width=width;cols.appendChild(col);});
  table.appendChild(cols);
  const header = table.createTHead().insertRow();
  ["Subject", "Marks", "Maximum", "Percentage", "Teacher", "Remarks"].forEach((value,index) => {
    const th=add("th",value,header,index>=1&&index<=3?"num":"");th.setAttribute("scope","col");
  });
  const body=table.createTBody();
  exam.subjects.forEach(subject=>{
    const row=body.insertRow();
    [subject.subject_name,subject.marks_obtained,subject.maximum_marks,percent(subject.percentage),subject.teacher_name||"—",subject.remarks||"—"].forEach((value,index)=>add("td",String(value),row,index>=1&&index<=3?"num":""));
  });
  if(!exam.subjects.length){const cell=body.insertRow().insertCell();cell.colSpan=6;cell.textContent="No subject details available.";}
  const total=table.createTFoot().insertRow();
  add("th","Total",total).setAttribute("scope","row");
  [String(exam.total_obtained),String(exam.total_maximum),percent(exam.percentage)].forEach(value=>add("td",value,total,"num"));
  add("td","",total).setAttribute("colspan","2");
  const footer=add("footer","",report,"foot");
  add("p","Computer-generated examination result · Published marks only",footer);
  add("p","Powered by Shabdd Learning Solution (MySLS)",footer);

  async function loadBranding() {
    if (popup.closed) return;
    retry.hidden = true;
    button.disabled = true;
    message.textContent = "Loading college branding…";
    try {
      const token=localStorage.getItem(tokenKey);
      if(!token) throw new Error("Please sign in again.");
      const response=await fetch(`${getApiBaseUrl()}/api/accounts/organization-branding/`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store",signal:AbortSignal.timeout(10000)});
      if(!response.ok) throw new Error("Unable to load college branding.");
      const data=await response.json();
      if(popup.closed)return;
      if(typeof data.name!=="string"||!data.name.trim())throw new Error("College name is unavailable.");
      const name=data.name.trim();
      institution.textContent=name;
      initials.textContent=name.split(/\s+/).slice(0,2).map((part:string)=>part.charAt(0).toUpperCase()).join("");
      let logoLoaded=false;
      if(typeof data.logo==="string"&&data.logo.trim()){
        const url=new URL(data.logo,window.location.href);
        if(url.protocol==="https:"||url.protocol==="http:"){
          const img=doc.createElement("img");
          img.alt=name+" logo";
          img.referrerPolicy="no-referrer";
          logoLoaded=await new Promise<boolean>(resolve=>{
            const timer=window.setTimeout(()=>finish(false),7000);
            function finish(ok:boolean){window.clearTimeout(timer);img.onload=null;img.onerror=null;resolve(ok);}
            img.onload=()=>finish(true);
            img.onerror=()=>finish(false);
            img.src=url.href;
          });
          if(popup.closed)return;
          if(logoLoaded){logo.replaceChildren(img);}
        }
      }
      if(!logoLoaded)logo.replaceChildren(initials);
      message.textContent=logoLoaded?"Ready to print on A4 or save as PDF.":data.logo?"College logo could not be loaded. Initials are shown instead.":"No college logo configured. Initials are shown instead.";
      button.disabled=false;
    } catch {
      if(popup.closed)return;
      institution.textContent="College branding unavailable";
      message.textContent="Unable to load your college details. Retry branding before printing.";
      retry.hidden=false;
    }
  }
  retry.addEventListener("click",()=>void loadBranding());
  void loadBranding();
  popup.focus();
  return true;
}

export default function PortalExamResults({ exams, studentName = "", rollNumber = "", tokenKey = "student_access_token" }: { exams: ExamResult[]; studentName?: string; rollNumber?: string; tokenKey?: ResultTokenKey }) {
  const [search, setSearch] = useState("");
  const [year, setYear] = useState("");
  const [sort, setSort] = useState("latest");
  const [expanded, setExpanded] = useState<number | null>(null);
  const [printError, setPrintError] = useState("");
  const scores = exams.map(exam => exam.percentage).filter(Number.isFinite);
  const average = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : NaN;
  const highest = scores.length ? Math.max(...scores) : NaN;
  const years = [...new Set(exams.map(exam => exam.exam_date?.slice(0, 4)).filter(value => /^\d{4}$/.test(value || "")))].sort().reverse();
  const query = search.trim().toLowerCase();
  const filtered = exams.filter(exam =>
    (!year || exam.exam_date?.startsWith(year)) &&
    (!query || [exam.name, exam.classroom_name, exam.section_name, exam.exam_date, ...exam.subjects.flatMap(subject => [subject.subject_name, subject.teacher_name])].some(value => String(value ?? "").toLowerCase().includes(query)))
  ).sort((a, b) => sort === "highest" ? b.percentage - a.percentage : sort === "lowest" ? a.percentage - b.percentage : sort === "oldest" ? (a.exam_date || "").localeCompare(b.exam_date || "") : (b.exam_date || "").localeCompare(a.exam_date || ""));

  function exportExam(exam: ExamResult) {
    setPrintError(printResult(exam, studentName, rollNumber, tokenKey) ? "" : "Allow pop-ups for this portal to print or save your result as a PDF.");
  }

  return (
    <section className="per-results" aria-label="Published examination results">
      <div className="per-metrics">
        {[
          { label: "Total Exams", value: exams.length, tone: "blue", note: "Published examinations" },
          { label: "Average Score", value: percent(average), tone: "red", note: "Mean of examination percentages" },
          { label: "Highest Score", value: percent(highest), tone: "green", note: "Best examination percentage" },
        ].map(metric => <div className="per-metric" key={metric.label}>
          <span>{metric.label}</span><strong className={"per-" + metric.tone}>{metric.value}</strong><small>{metric.note}</small>
        </div>)}
      </div>
      <div className="per-panel">
        <div className="per-toolbar">
          <div><h3>Examination history</h3><p>Search and view subject-wise marks.</p></div>
          <div className="per-filters">
            <label><span>Search</span><input className="form-control" type="search" placeholder="Exam or subject..." value={search} onChange={e => setSearch(e.target.value)} /></label>
            <label><span>Exam year</span><select className="form-select" value={year} onChange={e => setYear(e.target.value)}><option value="">All years</option>{years.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
            <label><span>Sort by</span><select className="form-select" value={sort} onChange={e => setSort(e.target.value)}><option value="latest">Latest first</option><option value="oldest">Oldest first</option><option value="highest">Highest score</option><option value="lowest">Lowest score</option></select></label>
          </div>
        </div>
        {printError && <div role="alert" className="alert alert-warning mx-3">{printError}</div>}
        <div className="per-list-head per-grid" aria-hidden="true"><span>Examination</span><span>Marks</span><span>Score</span><span>Status</span><span>Action</span></div>
        {filtered.length === 0 && <div className="per-no-match"><strong>No matching results</strong><p>Try a different search or year.</p><button className="btn btn-outline-secondary btn-sm" onClick={() => { setSearch(""); setYear(""); }}>Clear filters</button></div>}
        {filtered.map(exam => {
          const open = expanded === exam.id;
          const score = Number.isFinite(exam.percentage) ? Math.min(100, Math.max(0, exam.percentage)) : 0;
          return <article className="per-exam" key={exam.id}>
            <div className="per-grid per-row">
              <div className="per-exam-name"><strong>{exam.name}</strong><small>{dateLabel(exam.exam_date)} · {[exam.classroom_name, exam.section_name].filter(Boolean).join(" - ")}</small></div>
              <div><span className="per-mobile-label">Marks</span><strong>{exam.total_obtained} / {exam.total_maximum}</strong></div>
              <div className="per-score"><span className="per-mobile-label">Score</span><strong>{percent(exam.percentage)}</strong><progress className={score >= 80 ? "per-progress-high" : ""} value={score} max={100} aria-label={"Score for " + exam.name} /></div>
              <div><span className="per-mobile-label">Status</span><span className="per-published">Published</span></div>
              <button type="button" className="per-view" aria-expanded={open} aria-controls={"per-detail-" + exam.id} onClick={() => setExpanded(open ? null : exam.id)}><span>{open ? "Hide result" : "View result"}</span><svg className="per-view-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6"/></svg></button>
            </div>
            <div id={"per-detail-" + exam.id} hidden={!open} className="per-detail">
              <div className="per-detail-head"><h4>Subject-wise results</h4><button type="button" className="btn btn-outline-primary btn-sm" onClick={() => exportExam(exam)}>Print / Save PDF</button></div>
              <div className="table-responsive"><table className="table align-middle per-subject-table">
                <thead><tr>{["Subject", "Marks", "Maximum", "Percentage", "Teacher", "Remarks"].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
                <tbody>{exam.subjects.map(subject => <tr key={subject.subject_id}><th scope="row">{subject.subject_name}</th><td>{subject.marks_obtained}</td><td>{subject.maximum_marks}</td><td>{percent(subject.percentage)}</td><td>{subject.teacher_name || "—"}</td><td>{subject.remarks || "—"}</td></tr>)}
                {exam.subjects.length === 0 && <tr><td colSpan={6}>No subject details available.</td></tr>}</tbody>
              </table></div>
            </div>
          </article>;
        })}
        <div className="per-footer" aria-live="polite">Showing {filtered.length} of {exams.length} published examinations</div>
      </div>
      <style>{`
        .per-results{--per-red:#BD1728;--per-navy:#172033;--per-muted:#64748B;--per-border:#DFE4EB;color:var(--per-navy);min-width:0}
        .per-results .per-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-bottom:20px}
        .per-results .per-metric,.per-results .per-panel{background:#fff;border:1px solid var(--per-border);border-radius:14px;box-shadow:0 3px 12px #17203308;min-width:0}
        .per-results .per-metric{padding:18px 20px;display:flex;flex-direction:column;gap:5px}
        .per-results .per-metric span{font-weight:600;font-size:14px;color:var(--per-muted)}
        .per-results .per-metric strong{font-size:clamp(23px,2.3vw,32px);line-height:1.2;font-variant-numeric:tabular-nums}
        .per-results .per-metric small,.per-results .per-exam-name small{font-size:12px;color:var(--per-muted)}
        .per-results .per-blue{color:#1759CF}.per-results .per-red{color:var(--per-red)}.per-results .per-green{color:#08752F}
        .per-results .per-panel{overflow:hidden}
        .per-results .per-toolbar{display:flex;align-items:end;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:20px}
        .per-results .per-toolbar h3{font-size:19px;font-weight:700;margin:0 0 4px;color:var(--per-navy)}
        .per-results .per-toolbar p{font-size:13px;color:var(--per-muted);margin:0}
        .per-results .per-filters{display:flex;gap:10px;flex-wrap:wrap;align-items:end;max-width:100%}
        .per-results .per-filters label{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:600;min-width:0;flex:1}
        .per-results .per-filters label:first-child{flex:1.5;min-width:150px}
        .per-results .per-filters .form-control,.per-results .per-filters .form-select{font-size:13px;min-height:39px;border-color:var(--per-border);border-radius:8px;width:100%}
        .per-results .per-grid{display:grid;grid-template-columns:minmax(0,2fr) minmax(65px,.8fr) minmax(90px,1fr) minmax(86px,.8fr) minmax(132px,.85fr);gap:14px;align-items:center;padding:14px 20px}
        .per-results .per-list-head{background:var(--per-red);color:#fff;font-size:12px;font-weight:700;text-transform:uppercase}
        .per-results .per-exam{border-bottom:1px solid var(--per-border)}
        .per-results .per-row{min-height:80px;font-size:14px}
        .per-results .per-row:hover{background:#fafbfc}
        .per-results .per-exam-name,.per-results .per-score{display:flex;flex-direction:column;gap:5px;min-width:0;overflow-wrap:anywhere}
        .per-results progress{width:100%;max-width:120px;height:6px;appearance:none;border:0;border-radius:10px;background:#e7efff;overflow:hidden}
        .per-results progress::-webkit-progress-bar{background:#e7efff;border-radius:10px}
        .per-results progress::-webkit-progress-value{background:#1759CF;border-radius:10px}
        .per-results progress::-moz-progress-bar{background:#1759CF;border-radius:10px}
        .per-results progress.per-progress-high::-webkit-progress-value{background:#08752F}
        .per-results progress.per-progress-high::-moz-progress-bar{background:#08752F}
        .per-results .per-published{display:inline-flex;padding:5px 10px;border-radius:20px;background:#E3F6E8;color:#08752F;font-size:12px;font-weight:700;white-space:nowrap}
        .per-results .per-view{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:36px;border:1px solid var(--per-border);border-radius:8px;background:#fff;color:var(--per-red);padding:8px 10px;font-weight:600;font-size:13px;line-height:1.2;white-space:nowrap}
        .per-results .per-view .per-view-chevron{display:block;flex:0 0 16px;width:16px;height:16px;transition:transform .15s ease}
        .per-results .per-view[aria-expanded=true] .per-view-chevron{transform:rotate(180deg)}
        @media(prefers-reduced-motion:reduce){.per-results .per-view .per-view-chevron{transition:none}}
        .per-results .per-view:hover,.per-results .per-view[aria-expanded=true]{background:#FFF0F2;border-color:var(--per-red)}
        .per-results .per-view:focus-visible{outline:2px solid var(--per-red);outline-offset:2px}
        .per-results .per-detail{padding:16px 20px 20px;background:#F5F7FA;border-top:1px solid var(--per-border)}
        .per-results .per-detail[hidden]{display:none}
        .per-results .per-detail-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px}
        .per-results .per-detail-head h4{font-size:15px;font-weight:700;margin:0}
        .per-results .per-subject-table{margin:0;background:white;font-size:13px;min-width:560px}
        .per-results .per-subject-table th,.per-results .per-subject-table td{padding:10px;overflow-wrap:anywhere}
        .per-results .per-subject-table thead th{background:var(--per-red);color:white}
        .per-results .per-footer,.per-results .per-no-match{padding:16px 20px;color:var(--per-muted);font-size:13px}
        .per-results .per-no-match{text-align:center;padding:30px}
        .per-results .per-mobile-label{display:none}
        @media(max-width:1100px){.per-results .per-toolbar{align-items:stretch;flex-direction:column}.per-results .per-filters{width:100%}}
        @media(max-width:900px){.per-results .per-list-head{display:none}.per-results .per-row{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding:16px}.per-results .per-exam-name{grid-column:1/-1}.per-results .per-view{grid-column:1/-1;text-align:center}.per-results .per-mobile-label{display:block;color:var(--per-muted);font-size:11px;margin-bottom:3px}.per-results .per-score{gap:3px}.per-results .per-detail{padding:14px}}
        @media(max-width:576px){.per-results .per-metrics{grid-template-columns:1fr;gap:8px}.per-results .per-metric{padding:12px 14px;display:grid;grid-template-columns:1fr auto;align-items:center}.per-results .per-metric small{grid-column:1/-1}.per-results .per-toolbar{padding:14px}.per-results .per-filters label:first-child{flex-basis:100%}.per-results .per-row{gap:8px}.per-results .per-published{padding:5px 7px}}
      `}</style>
    </section>
  );
}
