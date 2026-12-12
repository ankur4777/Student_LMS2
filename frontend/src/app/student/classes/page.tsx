"use client";
import { classStatus } from "@/utils/portalStatus";
import PortalEmptyActions, { PortalEmptyIcon } from "@/components/portal/PortalEmptyActions";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import StudentSidebar from "@/components/student/studentsidebar";
import StudentTopbar from "@/components/student/studentTopbar";
import StudentFeatureRestricted, { isClassFeatureRestricted } from "@/components/student/StudentFeatureRestricted";
import { formatTime12Hour } from "@/utils/time";

import "../dashboard/dashboard.css";
import StudentIcon from "@/components/student/StudentIcon";
import "./classes-refresh.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

interface StudentUser {
  username?: string;
  name?: string;
  organization?: string;
}

interface LiveClass {
  id: number;
  title: string;
  description: string;
  class_date: string;
  start_time: string;
  end_time: string;
  meeting_link: string;
  status: string;
  can_join: boolean;
  teacher_name: string;
  subject_name: string;
  section_name: string;
}

type ClassFilter = "all" | "today" | "upcoming" | "live" | "completed" | "expired" | "cancelled";
const FILTERS: {value:ClassFilter;label:string}[] = [{value:"all",label:"All"},{value:"today",label:"Today"},{value:"upcoming",label:"Upcoming"},{value:"live",label:"Live"},{value:"completed",label:"Completed"},{value:"expired",label:"Expired"},{value:"cancelled",label:"Cancelled"}];

function getSavedStudent() {
  if (typeof window === "undefined") {
    return {};
  }

  const savedStudent = localStorage.getItem("student_user");

  if (!savedStudent) {
    return {};
  }

  try {
    return JSON.parse(savedStudent);
  } catch {
    return {};
  }
}

function todayLocal() {
  const date=new Date();
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
function matchesFilter(item:LiveClass,filter:ClassFilter,today:string) {
  if(filter==="all")return true;
  if(filter==="today")return item.class_date===today;
  if(filter==="upcoming")return (item.status==="scheduled"||item.status==="upcoming")&&item.class_date>=today;
  return item.status===filter;
}
function dateLabel(value:string){
  if(!value)return "—";
  const date=new Date(value+"T00:00:00");
  return Number.isNaN(date.getTime())?value:date.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"});
}

export default function StudentClassesPage() {
  const router = useRouter();

  const [student] = useState<StudentUser>(getSavedStudent);
  const [classes, setClasses] = useState<LiveClass[]>([]);
  const [filter, setFilter] = useState<ClassFilter>("all");
  const [search,setSearch]=useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const token = localStorage.getItem("student_access_token");

    if (!token) {
      router.replace("/student/login");
      return;
    }

    let active=true;
    let inFlight=false;
    async function loadClasses() {
      if(inFlight)return;
      inFlight=true;
      try {

        const response = await fetch(
          `${API_BASE}/api/live-classes/student/classes/`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            cache:"no-store",
          }
        );

        if (response.status === 401) {
          localStorage.removeItem("student_access_token");
          localStorage.removeItem("student_refresh_token");
          localStorage.removeItem("student_user");
          router.replace("/student/login");
          return;
        }

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.detail || "Unable to load classes.");
        }

        if(active){setClasses(Array.isArray(result)?result:[]);setError("");}
      } catch (err) {
        if(active)setError(err instanceof Error ? err.message : "Unable to load classes.");
      } finally {
        inFlight=false;
        if(active)setLoading(false);
      }
    }

    loadClasses();

    const intervalId = window.setInterval(loadClasses, 5000);

    return () => {
      active=false;
      window.clearInterval(intervalId);
    };
  }, [router]);

  const today=todayLocal();
  const counts=useMemo(()=>Object.fromEntries(FILTERS.map(f=>[f.value,classes.filter(item=>matchesFilter(item,f.value,today)).length])),[classes,today]);
  const filteredClasses=useMemo(()=>{
    const term=search.trim().toLowerCase();
    return classes.filter(item=>matchesFilter(item,filter,today)&&(!term||[item.title,item.subject_name,item.section_name,item.teacher_name,item.description,item.class_date].some(value=>(value||"").toLowerCase().includes(term))));
  },[classes,filter,search,today]);

  return (
    <div className="student-dashboard">
      <StudentSidebar />

      <main className="student-dashboard-main">
        <StudentTopbar
          name={student.name || student.username || "Student"}
          organization={student.organization || ""}
        />

        <div className="student-dashboard-content">
          <div className="container-fluid">
            {isClassFeatureRestricted(error) ? (
              <StudentFeatureRestricted featureName="My Classes" />
            ) : (
              <div className="sc-refresh">
                <header className="sc-page-heading"><h2>My Classes</h2><p>View your class schedule, join live sessions and track completed lessons.</p></header>
                {!loading&&!error&&<div className="sc-stats">
                  {([{label:"Total Classes",key:"all",icon:"classes",tone:"blue"},{label:"Today",key:"today",icon:"calendar",tone:"purple"},{label:"Upcoming",key:"upcoming",icon:"clock",tone:"amber"},{label:"Completed",key:"completed",icon:"attendance",tone:"green"}] as const).map(item=><button type="button" key={item.key} className={"sc-stat"+(filter===item.key?" is-selected":"")} onClick={()=>setFilter(item.key)} aria-pressed={filter===item.key}><span className={`sc-icon sc-${item.tone}`}><StudentIcon name={item.icon} size={21}/></span><span><small>{item.label}</small><strong>{counts[item.key]}</strong></span></button>)}
                </div>}
                <section className="sc-panel" aria-labelledby="sc-list-heading">
                  <div className="sc-heading"><span className="sc-icon sc-red"><StudentIcon name="classes" size={21}/></span><div><div className="sc-title"><h5 id="sc-list-heading">Class Schedule</h5><span className="sc-count">{classes.length} total</span></div><p>Find your scheduled classes.</p></div><div className="sc-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input className="form-control" type="search" aria-label="Search classes" placeholder="Search classes..." value={search} onChange={e=>setSearch(e.target.value)}/></div></div>
                  <div className="sc-filters" aria-label="Filter classes">{FILTERS.map(item=><button type="button" key={item.value} aria-pressed={filter===item.value} className={`sc-filter ${filter===item.value?"is-active":""}`} onClick={()=>setFilter(item.value)}>{item.label}<span>{counts[item.value]||0}</span></button>)}</div>
                  {loading&&<div className="sc-empty" role="status">Loading classes...</div>}
                  {error&&<div className="alert alert-danger" role="alert">{error}</div>}
                  {!loading&&!error&&!filteredClasses.length&&<div className="sc-empty"><PortalEmptyIcon/><strong>No classes found</strong><span>{search||filter!=="all"?"Try another search or filter.":"Your assigned classes will appear here."}</span>{search||filter!=="all"?<button type="button" className="btn btn-outline-primary btn-sm" onClick={()=>{setFilter("all");setSearch("");}}>Clear Filters</button>:<PortalEmptyActions links={[["Recorded Classes","/student/recorded-classes"],["Buy Recorded Courses","/student/recorded-courses"]]}/>}</div>}
                  {!loading&&!error&&filteredClasses.length>0&&<div className="sc-list">
                    <div className="sc-row-grid sc-table-head" aria-hidden="true"><span>Class / Subject</span><span>Teacher</span><span>Date & Time</span><span>Status</span><span>Action</span></div>
                    {filteredClasses.map(item=><article key={item.id} className="sc-row-grid sc-row">
                      <div className="sc-class-name"><span className="sc-icon sc-blue"><StudentIcon name="video" size={20}/></span><div><h6>{item.title}</h6><small>{item.subject_name}{item.section_name?` · Section ${item.section_name}`:""}</small>{item.description&&<p className="sc-description">{item.description}</p>}</div></div>
                      <div><span className="sc-mobile-label">Teacher</span><strong>{item.teacher_name||"—"}</strong></div>
                      <div><span className="sc-mobile-label">Date & Time</span><strong>{dateLabel(item.class_date)}</strong><small>{formatTime12Hour(item.start_time)} – {formatTime12Hour(item.end_time)}</small></div>
                      <div><span className="sc-mobile-label">Status</span><span className={classStatus(item.status).className}>{classStatus(item.status).label}</span></div>
                      <div className="sc-actions">{item.status==="live"&&item.can_join&&item.meeting_link?<a className="btn btn-primary btn-sm" href={item.meeting_link} target="_blank" rel="noreferrer"><StudentIcon name="video" size={15}/> Join Class</a>:item.status==="scheduled"||item.status==="upcoming"?<button type="button" className="btn btn-outline-secondary btn-sm" disabled title="The teacher has not started this class yet.">Join Class</button>:<span className="sc-no-action">—</span>}</div>
                    </article>)}
                  </div>}
                  {!loading&&!error&&<div className="sc-footer">Showing {filteredClasses.length} of {classes.length} classes</div>}
                </section>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
