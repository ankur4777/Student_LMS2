"use client";

import { useRef, useState } from "react";

type Cell = string | number | null | undefined;
type Report = {title:string;filename:string;details:Cell[][];headers:string[];rows:Cell[][];landscape?:boolean};
type Props = {getReport:()=>Report|Promise<Report>;disabled?:boolean;hint?:string};

// Quoting alone does not prevent spreadsheet formula execution.
function csvCell(value:Cell) {
  let text=String(value??"");
  if(typeof value==="string"&&/^[\s\u0000-\u001f\u007f\u200b-\u200f\uFEFF]*[=+\-@]/.test(text))text="'"+text;
  if(typeof value==="string"&&/^[\t\r\n]/.test(text))text="'"+text;
  return '"'+text.replace(/"/g,'""')+'"';
}
function saveCsv(report:Report) {
  const rows:Cell[][]=[[report.title],...report.details,[],report.headers,...report.rows];
  const blob=new Blob(["\uFEFF",rows.map(row=>row.map(csvCell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url;a.download=report.filename.replace(/[^a-zA-Z0-9_-]/g,"-")+".csv";
  document.body.appendChild(a);
  try{a.click();}finally{a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
function renderPrint(popup:Window,report:Report) {
  const doc=popup.document;
  doc.title=report.title;
  doc.documentElement.lang="en";
  doc.body.replaceChildren();
  const style=doc.createElement("style");
  style.textContent="@page{size:A4 "+(report.landscape?"landscape":"portrait")+";margin:12mm}"+
    "*{box-sizing:border-box}body{font:12px/1.5 Arial,sans-serif;color:#172033;margin:0;background:#f5f7fa}"+
    "main{max-width:1100px;margin:20px auto;padding:22px;background:white;border-top:5px solid #bd1728}"+
    "h1{font-size:23px;margin:0 0 12px;color:#bd1728}h2{font-size:14px;margin:18px 0 8px}"+
    ".details{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 14px;padding:12px;background:#f5f7fa;border:1px solid #dfe4eb}"+
    ".details div{overflow-wrap:anywhere}.details span{font-size:10px;color:#526174;display:block}.details strong{display:block}"+
    "table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:10px}th,td{padding:6px;border:1px solid #dfe4eb;text-align:left;vertical-align:top;overflow-wrap:anywhere;white-space:pre-wrap}"+
    "thead th{background:#bd1728;color:white}tbody tr:nth-child(even){background:#f5f7fa}thead{display:table-header-group}tr{break-inside:avoid}"+
    "footer{font-size:10px;color:#64748b;margin-top:16px;border-top:1px solid #dfe4eb;padding-top:8px}"+
    "button{background:#bd1728;color:white;border:0;border-radius:6px;padding:10px 15px;cursor:pointer;margin-bottom:15px}"+
    "@media print{body{background:white;print-color-adjust:exact;-webkit-print-color-adjust:exact}main{max-width:none;margin:0;padding:10px 0 0}button{display:none!important}.details{break-inside:avoid}}";
  doc.head.appendChild(style);
  function add(tag:string,text:Cell,parent:HTMLElement,cls?:string) {
    const el=doc.createElement(tag);el.textContent=String(text??"");if(cls)el.className=cls;parent.appendChild(el);return el;
  }
  const main=add("main","",doc.body);
  const button=add("button","Print / Save as PDF",main) as HTMLButtonElement;
  button.type="button";button.addEventListener("click",()=>popup.print());
  add("h1",report.title,main);
  const details=add("section","",main,"details");
  report.details.forEach(([label,value])=>{const field=add("div","",details);add("span",label,field);add("strong",value??"—",field);});
  add("h2","Attendance Records",main);
  const table=doc.createElement("table");main.appendChild(table);
  const header=table.createTHead().insertRow();
  report.headers.forEach(label=>add("th",label,header).setAttribute("scope","col"));
  const body=table.createTBody();
  report.rows.forEach(values=>{const row=body.insertRow();values.forEach(value=>add("td",value,row));});
  add("footer","Generated from MySLS attendance records · Late is included in present; excused is excluded from the attendance percentage.",main);
  popup.focus();
}
export default function AttendanceExport({getReport,disabled=false,hint}:Props) {
  const [busy,setBusy]=useState<"csv"|"pdf"|null>(null);
  const [error,setError]=useState("");
  const running=useRef(false);
  async function run(format:"csv"|"pdf") {
    if(disabled||running.current)return;
    running.current=true;setBusy(format);setError("");
    let popup:Window|null=null;
    try{
      if(format==="pdf"){
        popup=window.open("","_blank","width=1100,height=820");
        if(!popup)throw new Error("Allow pop-ups to open the printable report.");
        popup.opener=null;
        popup.document.body.textContent="Loading attendance report...";
      }
      const report=await getReport();
      if(!report.rows.length)throw new Error("No attendance records to download.");
      if(format==="csv")saveCsv(report);
      else if(popup&&!popup.closed)renderPrint(popup,report);
    }catch(err){
      if(popup&&!popup.closed)popup.close();
      setError(err instanceof Error?err.message:"Unable to export attendance.");
    }finally{running.current=false;setBusy(null);}
  }
  return <div className="attendance-export-controls" style={{maxWidth:"100%"}}>
    <div className="d-flex flex-wrap align-items-center gap-2">
      <button type="button" className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1" disabled={disabled||busy!==null} onClick={()=>void run("csv")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3"/></svg>{busy==="csv"?"Downloading...":"Download Attendance (CSV)"}</button>
      <button type="button" className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1" disabled={disabled||busy!==null} onClick={()=>void run("pdf")}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6z"/></svg>{busy==="pdf"?"Preparing...":"Print / Save PDF"}</button>
    </div>
    {hint&&<small className="text-muted d-block mt-1">{hint}</small>}
    {error&&<small className="text-danger d-block mt-1" role="alert">{error}</small>}
  </div>;
}
