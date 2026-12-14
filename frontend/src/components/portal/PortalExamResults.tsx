"use client";

import { useState } from "react";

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

function printResult(exam: ExamResult, studentName: string) {
  const popup = window.open("", "_blank", "width=900,height=720");
  if (!popup) return false;
  popup.opener = null;
  const doc = popup.document;
  doc.title = exam.name + " - Examination Result";
  const style = doc.createElement("style");
  style.textContent = "body{font:14px Arial,sans-serif;color:#172033;padding:28px}h1{color:#BD1728}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{border:1px solid #dfe4eb;padding:9px;text-align:left;overflow-wrap:anywhere}th{background:#f1f3f5}tr{break-inside:avoid} @media print{button{display:none}body{padding:0}}";
  doc.head.appendChild(style);
  const add = (tag: string, value: string, parent: HTMLElement = doc.body) => {
    const el = doc.createElement(tag);
    el.textContent = value;
    parent.appendChild(el);
    return el;
  };
  add("h1", "Examination Result");
  add("h2", exam.name);
  if (studentName) add("p", "Student: " + studentName);
  add("p", "Class: " + [exam.classroom_name, exam.section_name].filter(Boolean).join(" - ") + " | Exam date: " + dateLabel(exam.exam_date));
  add("p", "Total marks: " + exam.total_obtained + " / " + exam.total_maximum + " | Percentage: " + percent(exam.percentage) + " | Status: Published");
  const table = doc.createElement("table");
  doc.body.appendChild(table);
  const header = table.createTHead().insertRow();
  ["Subject", "Marks", "Maximum", "Percentage", "Teacher", "Remarks"].forEach(value => add("th", value, header));
  const body = table.createTBody();
  exam.subjects.forEach(subject => {
    const row = body.insertRow();
    [subject.subject_name, subject.marks_obtained, subject.maximum_marks, percent(subject.percentage), subject.teacher_name || "—", subject.remarks || "—"].forEach(value => add("td", String(value), row));
  });
  const button = add("button", "Print / Save as PDF");
  button.addEventListener("click", () => popup.print());
  popup.focus();
  return true;
}

export default function PortalExamResults({ exams, studentName = "" }: { exams: ExamResult[]; studentName?: string }) {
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
    setPrintError(printResult(exam, studentName) ? "" : "Allow pop-ups for this portal to print or save your result as a PDF.");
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
              <button type="button" className="per-view" aria-expanded={open} aria-controls={"per-detail-" + exam.id} onClick={() => setExpanded(open ? null : exam.id)}>{open ? "Hide result" : "View result"} <span aria-hidden="true">{open ? "⌃" : "⌄"}</span></button>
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
        .per-results .per-grid{display:grid;grid-template-columns:minmax(0,2fr) minmax(65px,.8fr) minmax(90px,1fr) minmax(86px,.8fr) minmax(105px,.85fr);gap:14px;align-items:center;padding:14px 20px}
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
        .per-results .per-view{border:1px solid var(--per-border);border-radius:8px;background:#fff;color:var(--per-red);padding:8px;font-weight:600;font-size:13px;white-space:nowrap}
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
