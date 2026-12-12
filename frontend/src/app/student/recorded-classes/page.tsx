"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import PortalEmptyActions, { PortalEmptyIcon } from "@/components/portal/PortalEmptyActions";
import RecordedPurchaseProof from "@/components/recorded/RecordedPurchaseProof";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import StudentSidebar from "@/components/student/studentsidebar";
import StudentTopbar from "@/components/student/studentTopbar";
import StudentFeatureRestricted, {
  isClassFeatureRestricted,
} from "@/components/student/StudentFeatureRestricted";
import { useCurrency } from "@/hooks/useCurrency";
import { formatTime12Hour } from "@/utils/time";

import "../dashboard/dashboard.css";
import StudentIcon from "@/components/student/StudentIcon";
import { CatalogThumbnail } from "@/components/recorded/CourseThumbnailUpload";
import "./library-refresh.css";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

type StudentUser = {
  username?: string;
  name?: string;
  organization?: string;
};

type RecordedClass = {
  id: number;
  title: string;
  class_date: string;
  start_time: string;
  end_time: string;
  teacher_name: string;
  subject_name: string;
  section_name: string;
  recording_public_id: string | null;
  recording_price: string | null;
  recording_access_duration_days: number | null;
  recording_price_configured: boolean;
  recording_has_access: boolean;
  recording_access_expires_at: string | null;
  recording_purchase_status: string | null;
  recording_playback_url: string | null;
};

type PurchasedCourse = {
  id: number;
  title: string;
  description: string;
  access_expires_at: string | null;
  thumbnail_url?: string;
  lessons: {
    id: number;
    title: string;
    description: string;
    position: number;
    is_active: boolean;
  }[];
};

function dateLabel(value:string|null) {
  if(!value)return "—";
  const date=new Date(value.length===10?value+"T00:00:00":value);
  return Number.isNaN(date.getTime())?value:date.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"});
}
function recordingStatus(item:RecordedClass){
  if(item.recording_has_access&&item.recording_public_id)return {key:"available",label:"Available",tone:"green"};
  if(item.recording_purchase_status==="pending")return {key:"pending",label:"Pending verification",tone:"amber"};
  if(item.recording_price_configured&&item.recording_public_id)return {key:"purchase",label:"Available to purchase",tone:"blue"};
  return {key:"unavailable",label:"Not for sale yet",tone:"slate"};
}

function getSavedStudent(): StudentUser {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    return JSON.parse(localStorage.getItem("student_user") || "{}");
  } catch {
    return {};
  }
}

export default function StudentRecordedClassesPage() {
  const router = useRouter();
  const [student] = useState<StudentUser>(getSavedStudent);
  const [classes, setClasses] = useState<RecordedClass[]>([]);
  const [classPurchases, setClassPurchases] = useState<{id:number; recording:{public_id:string}; status:string; has_payment_proof?:boolean}[]>([]);
  const [courses, setCourses] = useState<PurchasedCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyRecording, setBusyRecording] = useState<string | null>(null);
  const [refreshIndex, setRefreshIndex] = useState(0);
  const [courseSearch,setCourseSearch]=useState("");
  const [recordingSearch,setRecordingSearch]=useState("");
  const [recordingFilter,setRecordingFilter]=useState("all");
  const { formatCurrency: money, base_currency, currency, preferred_currency, loading: currencyLoading } = useCurrency("student");

  useEffect(() => {
    const token = localStorage.getItem("student_access_token");

    if (!token) {
      router.replace("/student/login");
      return;
    }

    const clearSession = () => {
      localStorage.removeItem("student_access_token");
      localStorage.removeItem("student_refresh_token");
      localStorage.removeItem("student_user");
    };

    async function load() {
      try {
        setLoading(true);
        setError("");

        const headers = {
          Authorization: `Bearer ${token}`,
        };

        const [recordingsResponse, coursesResponse, purchasesResponse] = await Promise.all([
          feedbackFetch(`${API_BASE}/api/live-classes/student/recorded/`, {
            headers,
          }),
          feedbackFetch(`${API_BASE}/api/recorded-courses/student/my-courses/`, {
            headers,
          }),
          feedbackFetch(`${API_BASE}/api/recorded-courses/student/recorded-class-purchases/`, {headers}),
        ]);

        if (
          recordingsResponse.status === 401 ||
          coursesResponse.status === 401
        ) {
          clearSession();
          router.replace("/student/login");
          return;
        }

        const recordingsResult = await recordingsResponse.json();

        if (!recordingsResponse.ok) {
          throw new Error(
            recordingsResult.detail || "Unable to load recorded classes."
          );
        }

        setClasses(recordingsResult || []);
        if (purchasesResponse.ok) {
          const result = await purchasesResponse.json();
          setClassPurchases(result.purchases || []);
        } else { setClassPurchases([]); }

        const coursesResult = await coursesResponse.json();

        if (coursesResponse.ok) {
          setCourses(coursesResult.courses || []);
        } else if (isClassFeatureRestricted(coursesResult?.detail || "")) {
          // Recorded Courses can be restricted independently from
          // regular class recordings.
          setCourses([]);
        } else {
          throw new Error(
            coursesResult.detail || "Unable to load purchased courses."
          );
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Unable to load recordings."
        );
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, [refreshIndex, router]);

  async function purchaseRecording(publicId: string) {
    const token = localStorage.getItem("student_access_token");

    if (!token) {
      router.replace("/student/login");
      return;
    }

    setBusyRecording(publicId);
    setError("");

    try {
      const response = await feedbackFetch(
        `${API_BASE}/api/recorded-courses/student/recorded-class-purchases/`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            recording_public_id: publicId,
          }),
        }
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          result?.detail || "Unable to purchase this recorded class."
        );
      }

      setRefreshIndex((value) => value + 1);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to purchase this recorded class."
      );
    } finally {
      setBusyRecording(null);
    }
  }

  const courseTerm=courseSearch.trim().toLowerCase();
  const recordingTerm=recordingSearch.trim().toLowerCase();
  const visibleCourses=courses.filter(item=>[item.title,item.description].some(v=>(v||"").toLowerCase().includes(courseTerm)));
  const visibleRecordings=classes.filter(item=>(recordingFilter==="all"||recordingStatus(item).key===recordingFilter)&&[item.title,item.teacher_name,item.subject_name,item.section_name,item.class_date].some(v=>(v||"").toLowerCase().includes(recordingTerm)));
  return (
    <div className="student-dashboard">
      <StudentSidebar />

      <main className="student-dashboard-main">
        <StudentTopbar
          name={student.name || student.username || "Student"}
          organization={student.organization || ""}
        />

        <div className="student-dashboard-content">
          <div className="container-fluid">{!currencyLoading && currency !== base_currency && <div className="alert alert-light small">Displayed amounts are estimates in {currency}. Payments and ledger amounts are recorded in {base_currency}.</div>}{!currencyLoading && preferred_currency && currency !== preferred_currency && <div className="alert alert-warning small">Exchange rate unavailable. Showing {base_currency} amounts instead.</div>}
            {isClassFeatureRestricted(error) ? (
              <StudentFeatureRestricted featureName="Recorded Classes" />
            ) : (
              <div className="sl-library">
                <header className="sl-page-heading"><h2>My Learning Library</h2><p>Continue your purchased courses and watch your class recordings.</p></header>
                {error&&<div className="alert alert-danger" role="alert">{error}<button type="button" className="btn btn-outline-danger btn-sm ms-2" disabled={loading||!!busyRecording} onClick={()=>setRefreshIndex(v=>v+1)}>Try Again</button></div>}
                {loading?<div className="sl-panel sl-empty" role="status">Loading your learning library...</div>:<>
                  {!error&&<div className="sl-stats">
                    {([{label:"Purchased Courses",value:courses.length,icon:"courses",tone:"blue"},{label:"Class Recordings",value:classes.length,icon:"recordings",tone:"purple"},{label:"Unlocked Recordings",value:classes.filter(item=>recordingStatus(item).key==="available").length,icon:"video",tone:"green"}] as const).map(item=><div className="sl-stat" key={item.label}><span className={`sl-icon sl-${item.tone}`}><StudentIcon name={item.icon} size={21}/></span><div><small>{item.label}</small><strong>{item.value}</strong></div></div>)}
                  </div>}
                  {!error&&<section className="sl-panel" aria-labelledby="sl-course-heading">
                    <div className="sl-heading"><span className="sl-icon sl-red"><StudentIcon name="courses" size={21}/></span><div className="sl-heading-copy"><div className="sl-title"><h5 id="sl-course-heading">Purchased Recorded Courses</h5><span className="sl-count">{courses.length} total</span></div><p>Continue learning from your unlocked courses.</p></div><Link href="/student/recorded-courses" className="btn btn-outline-primary btn-sm">Browse Courses <StudentIcon name="arrow" size={14}/></Link></div>
                    {courses.length>0&&<div className="sl-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input type="search" className="form-control" aria-label="Search purchased courses" placeholder="Search purchased courses..." value={courseSearch} onChange={e=>setCourseSearch(e.target.value)}/></div>}
                    {!visibleCourses.length?<div className="sl-empty"><PortalEmptyIcon/><strong>{courses.length?"No matching courses":"No purchased courses yet"}</strong><span>{courses.length?"Try another search.":"Purchased courses with active access will appear here."}</span>{courses.length?<button type="button" className="btn btn-outline-primary btn-sm" onClick={()=>setCourseSearch("")}>Clear Search</button>:<PortalEmptyActions links={[["Buy Recorded Courses","/student/recorded-courses"]]}/>}</div>:<div className="sl-course-grid">
                      {visibleCourses.map(course=><article key={course.id} className="sl-course">
                        <div className="sl-cover"><span className="sl-cover-fallback"><StudentIcon name="courses" size={42}/></span><CatalogThumbnail url={course.thumbnail_url} overlay/><span className="sl-cover-label">Recorded Course</span></div>
                        <div className="sl-course-body"><div className="sl-course-title"><h6>{course.title}</h6><span className="sl-status sl-green">Active access</span></div><p>{course.description||"Watch your lessons during the active access period."}</p><div className="sl-course-meta"><span><StudentIcon name="classes" size={16}/>{course.lessons.length} lessons</span><span><StudentIcon name="calendar" size={16}/>{course.access_expires_at?"Until "+dateLabel(course.access_expires_at):"Active access"}</span></div><Link className="btn btn-primary btn-sm sl-open" href={`/student/recorded-courses/${course.id}`}>Open Course <StudentIcon name="arrow" size={16}/></Link></div>
                      </article>)}
                    </div>}
                  </section>}
                  {!error&&<section className="sl-panel" aria-labelledby="sl-recordings-heading">
                    <div className="sl-heading"><span className="sl-icon sl-red"><StudentIcon name="recordings" size={21}/></span><div className="sl-heading-copy"><div className="sl-title"><h5 id="sl-recordings-heading">Class Recordings</h5><span className="sl-count">{classes.length} total</span></div><p>Recordings from your regular live classes.</p></div></div>
                    <div className="sl-filters"><div className="sl-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input className="form-control" type="search" aria-label="Search class recordings" placeholder="Search recordings..." value={recordingSearch} onChange={e=>setRecordingSearch(e.target.value)}/></div><select className="form-select" aria-label="Filter recording access" value={recordingFilter} onChange={e=>setRecordingFilter(e.target.value)}>{[["all","All recordings"],["available","Unlocked"],["pending","Pending verification"],["purchase","Available to purchase"],["unavailable","Not for sale yet"]].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></div>
                    {!visibleRecordings.length?<div className="sl-empty"><PortalEmptyIcon/><strong>{classes.length?"No matching recordings":"No class recordings found"}</strong><span>{classes.length?"Try another search or filter.":"Your class recordings will appear here."}</span>{classes.length?<button type="button" className="btn btn-outline-primary btn-sm" onClick={()=>{setRecordingFilter("all");setRecordingSearch("");}}>Clear Filters</button>:<PortalEmptyActions links={[["My Classes","/student/classes"]]}/>}</div>:<div className="sl-list">
                      <div className="sl-row-grid sl-table-head" aria-hidden="true"><span>Recording / Subject</span><span>Teacher</span><span>Date & Time</span><span>Access / Status</span><span>Action</span></div>
                      {visibleRecordings.map(recording=>{
                        const status=recordingStatus(recording);
                        return <article key={recording.id} className="sl-recording">
                          <div className="sl-row-grid sl-row">
                            <div className="sl-name"><span className="sl-icon sl-blue"><StudentIcon name="video" size={20}/></span><div><h6>{recording.title}</h6><small>{recording.subject_name} · Section {recording.section_name}</small></div></div>
                            <div><span className="sl-mobile-label">Teacher</span><strong>{recording.teacher_name||"—"}</strong></div>
                            <div><span className="sl-mobile-label">Date & Time</span><strong>{dateLabel(recording.class_date)}</strong><small>{formatTime12Hour(recording.start_time)} – {formatTime12Hour(recording.end_time)}</small></div>
                            <div><span className="sl-mobile-label">Access / Status</span><span className={`sl-status sl-${status.tone}`}>{status.label}</span>{status.key==="available"&&recording.recording_access_expires_at&&<small>Until {dateLabel(recording.recording_access_expires_at)}</small>}{status.key==="purchase"&&<small>{money(recording.recording_price||0)} · {recording.recording_access_duration_days||180} days</small>}</div>
                            <div className="sl-action">{status.key==="available"?<Link href={`/student/recordings/${recording.recording_public_id}`} className="btn btn-primary btn-sm"><StudentIcon name="video" size={15}/> Watch Recording</Link>:status.key==="purchase"?<button type="button" className="btn btn-primary btn-sm" disabled={!!busyRecording} onClick={()=>void purchaseRecording(recording.recording_public_id as string)}>{busyRecording===recording.recording_public_id?"Processing...":Number(recording.recording_price||0)===0?"Get Access":"Purchase Recording"}</button>:<span className="sl-muted">{status.key==="pending"?"Awaiting approval":"—"}</span>}</div>
                          </div>
                          {status.key==="pending"&&<div className="sl-proof"><strong>Payment verification</strong><p>Submit your payment proof for college approval.</p>{classPurchases.filter(p=>p.recording.public_id===recording.recording_public_id&&p.status==="pending").slice(0,1).map(p=><RecordedPurchaseProof key={p.id} type="class" purchaseId={p.id} hasProof={p.has_payment_proof} role="student" onUploaded={()=>setRefreshIndex(v=>v+1)}/>)}</div>}
                        </article>;
                      })}
                    </div>}
                    <div className="sl-footer">Showing {visibleRecordings.length} of {classes.length} recordings</div>
                  </section>}
                </>}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
