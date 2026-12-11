"use client";
import {useState} from "react";
import {adminDonutBackground, adminDonutSegments} from "@/utils/adminCharts";

type Segment = {label:string; value:number; color:string; textColor:string};
export default function AttendanceRing({series,overallLabel,attendanceColor}:{
  series:Segment[]; overallLabel:string; attendanceColor:string;
}) {
  const [hovered,setHovered]=useState<string|null>(null);
  const [focused,setFocused]=useState<string|null>(null);
  const segments=adminDonutSegments(series);
  const active=segments.find(segment=>segment.label===(hovered??focused));
  const percentage=(value:number)=>`${Number(value.toFixed(1))}%`;
  return <div className="cad-ring cad-interactive-ring" role="group"
    aria-label={`Overall attendance ${overallLabel}. Segment percentages use all attendance records, including excused records.`}
    style={{background:adminDonutBackground(series)}} onPointerLeave={()=>setHovered(null)}>
    <div className={`cad-ring-inner portal-metric portal-tone-${attendanceColor}`} aria-hidden="true">
      <strong style={active?{color:active.textColor}:undefined}>{active?percentage(active.percentage):overallLabel}</strong>
      <span>{active?active.label:"Overall Attendance"}</span>
    </div>
    <svg className="cad-ring-hit-areas" viewBox="0 0 100 100" aria-label="Attendance breakdown">
      {segments.map(segment=>{
        const length=segment.end-segment.start;
        const label=`${segment.label}: ${percentage(segment.percentage)} (${segment.value} record${segment.value===1?"":"s"})`;
        return <circle key={segment.label} cx="50" cy="50" r="45.42" pathLength={360}
          transform="rotate(-90 50 50)" fill="none" stroke="transparent" strokeWidth="9.16"
          strokeDasharray={`${length} ${360-length}`} strokeDashoffset={-segment.start}
          className="cad-ring-segment" tabIndex={0} role="button" aria-label={label}
          onPointerEnter={()=>setHovered(segment.label)} onPointerLeave={()=>setHovered(null)}
          onFocus={()=>setFocused(segment.label)} onBlur={()=>setFocused(null)}
          onClick={event=>{event.currentTarget.focus();setFocused(segment.label);}}
          onKeyDown={event=>{if(event.key==="Escape"){setHovered(null);setFocused(null);event.currentTarget.blur();}else if(event.key==="Enter"||event.key===" "){event.preventDefault();setFocused(segment.label);}}}>
          <title>{label}</title>
        </circle>;
      })}
    </svg>
    {active&&<div className="cad-ring-tooltip" role="tooltip"><span className="cad-ring-tooltip-dot" style={{backgroundColor:active.color}}/><span>{active.label}: <strong>{percentage(active.percentage)}</strong></span></div>}
  </div>;
}
