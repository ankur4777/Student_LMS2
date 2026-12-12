"use client";
import { attendanceTone } from "@/utils/metricTone";
import { formatAdminName as formatPortalName } from "@/utils/adminFormat";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import NoticeFeed from "@/components/notices/NoticeFeed";
import SecureVideoPlayer from "@/components/student/SecureVideoPlayer";
import StudentIcon from "@/components/student/StudentIcon";
import StudentSidebar from "@/components/student/studentsidebar";
import StudentTopbar from "@/components/student/studentTopbar";
import { formatTime12Hour } from "@/utils/time";

import "./dashboard.css";
import "./dashboard-refresh.css";

type StudentFeatureKey =
  | "classes"
  | "recorded_classes"
  | "recorded_courses"
  | "attendance"
  | "assignments"
  | "results"
  | "documents"
  | "fees"
  | "notifications";

interface StudentInfo {
  username: string;
  name: string;
  admission_number: string;
  organization: string | null;
  classroom: string;
  section: string;
  roll_number: string;
}

interface AttendanceSummary {
  total_classes: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  attended_classes: number;
  attendance_percentage: number | null;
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
  recording_public_id: string | null;
  recording_price: string | null;
  recording_price_configured: boolean;
  recording_has_access: boolean;
  recording_purchase_status: string | null;
  recording_playback_url: string | null;
}

interface DashboardData {
  student: StudentInfo;
  attendance: AttendanceSummary;
  today_classes: LiveClass[];
  upcoming_classes: LiveClass[];
  recorded_classes: LiveClass[];
  feature_access?: Partial<Record<StudentFeatureKey, boolean>>;
}

function formatDate(value: string) {
  if (!value) return "-";

  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function StudentDashboard() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [shareMessage, setShareMessage] = useState("");
  const [selectedRecording, setSelectedRecording] =
    useState<LiveClass | null>(null);

  const handleShareRecording = async (publicId: string) => {
    const shareUrl =
      `${window.location.origin}/student/recordings/${publicId}`;

    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareMessage("Recording link copied!");
    } catch {
      setShareMessage("Unable to copy recording link.");
    }

    setTimeout(() => setShareMessage(""), 2500);
  };

  useEffect(() => {
    async function loadDashboard() {
      const token = localStorage.getItem("student_access_token");

      if (!token) {
        router.replace("/student/login");
        return;
      }

      try {
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/accounts/student/dashboard/`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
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
          setError(result.detail || "Unable to load dashboard.");
          return;
        }

        setData(result);
      } catch {
        setError("Unable to connect to the server.");
      } finally {
        setLoading(false);
      }
    }

    void loadDashboard();
  }, [router]);

  useEffect(() => {
    const token = localStorage.getItem("student_access_token");

    if (!token) {
      return;
    }

    let active = true;

    const refreshTodayClasses = async () => {
      try {
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/live-classes/student/today/`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
          }
        );

        if (!response.ok) {
          return;
        }

        const result = await response.json();

        if (active && Array.isArray(result)) {
          setData((current) =>
            current
              ? {
                  ...current,
                  today_classes: result,
                }
              : current
          );
        }
      } catch {
        // Keep the current dashboard state if a background refresh fails.
      }
    };

    const intervalId = window.setInterval(
      refreshTodayClasses,
      5000
    );

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  if (loading) {
    return (
      <div className="student-dashboard student-dashboard-polished">
        <StudentSidebar />
        <main className="dashboard-main">
          <div className="dashboard-content">
            <div className="container-fluid">
              <div className="card">
                <div className="card-body py-5 text-center text-muted">
                  Loading dashboard...
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (error) {
    return (
      <div className="student-dashboard student-dashboard-polished">
        <StudentSidebar />
        <main className="dashboard-main">
          <div className="dashboard-content">
            <div className="container-fluid">
              <div className="alert alert-danger">{error}</div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (!data) return null;

  const featureEnabled = (key: StudentFeatureKey) =>
    data.feature_access?.[key] !== false;

  const classesEnabled = featureEnabled("classes");
  const recordedClassesEnabled = featureEnabled("recorded_classes");
  const attendanceEnabled = featureEnabled("attendance");
  const assignmentsEnabled = featureEnabled("assignments");

  const quickLinks = [
    {
      label: "My Classes",
      href: "/student/classes",
      icon: "classes" as const,
      featureKey: "classes" as const,
    },
    {
      label: "Attendance",
      href: "/student/attendance",
      icon: "attendance" as const,
      featureKey: "attendance" as const,
    },
    {
      label: "Assignments",
      href: "/student/assignments",
      icon: "assignments" as const,
      featureKey: "assignments" as const,
    },
    {
      label: "Results",
      href: "/student/results",
      icon: "results" as const,
      featureKey: "results" as const,
    },
    {
      label: "Fees",
      href: "/student/fees",
      icon: "fees" as const,
      featureKey: "fees" as const,
    },
  ].filter((item) => featureEnabled(item.featureKey));

  const showOverview =
    attendanceEnabled || classesEnabled || recordedClassesEnabled;
  const showLearning = classesEnabled || recordedClassesEnabled;
  const showProgress = attendanceEnabled || quickLinks.length > 0;
  const percent = data.attendance.attendance_percentage;
  const attendanceColor = attendanceTone(percent);
  const ringValue = attendanceColor === "neutral" ? 0 : Math.max(0,Math.min(100,percent ?? 0));
  const attendanceStats = [
    {label:"Present (incl. late)",value:data.attendance.present+data.attendance.late,tone:"green"},
    {label:"Absent",value:data.attendance.absent,tone:"red"},
    {label:"Late (subset)",value:data.attendance.late,tone:"amber"},
    {label:"Excused",value:data.attendance.excused,tone:"slate"},
  ];
  const statusInfo:Record<string,{label:string;tone:string}> = {
    live:{label:"Live",tone:"teal"}, scheduled:{label:"Upcoming",tone:"amber"},
    completed:{label:"Completed",tone:"green"}, cancelled:{label:"Cancelled",tone:"red"},
  };

  return (
    <div className="student-dashboard student-dashboard-polished">
      {shareMessage && <div className="share-toast">{shareMessage}</div>}

      <StudentSidebar />

      <main className="dashboard-main">
        <StudentTopbar
          name={data.student.name}
          organization={data.student.organization || ""}
        />

        <div className="dashboard-content">
          <div className="container-fluid">
            <section className="student-welcome">
              <div>
                <div className="student-welcome-kicker">
                  STUDENT PORTAL
                </div>

                <h1>
                  Welcome back,{" "}
                  {formatPortalName(data.student.name) || data.student.username}
                </h1>

                <p>
                  {data.student.classroom || "Your class"}
                  {data.student.section
                    ? ` · Section ${data.student.section}`
                    : ""}
                  {data.student.roll_number
                    ? ` · Roll ${data.student.roll_number}`
                    : ""}
                </p>
              </div>

              {(classesEnabled || assignmentsEnabled) && (
                <div className="student-welcome-actions">
                  {classesEnabled && (
                    <Link
                      className="btn btn-primary"
                      href="/student/classes"
                    >
                      <StudentIcon name="classes" size={16} />
                      My Classes
                    </Link>
                  )}

                  {assignmentsEnabled && (
                    <Link
                      className="btn btn-outline-primary"
                      href="/student/assignments"
                    >
                      <StudentIcon name="assignments" size={16} />
                      Assignments
                    </Link>
                  )}
                </div>
              )}
            </section>

            {showOverview && (
              <section className="student-overview-grid">
                {attendanceEnabled && (
                  <>
                    <div className="student-overview-card portal-overview-tone tone-blue">
                      <span className="student-overview-icon">
                        <StudentIcon name="classes" size={20} />
                      </span>

                      <div className="student-overview-copy">
                        <small>Total Classes</small>
                        <strong>{data.attendance.total_classes}</strong>
                        <span>Attendance records</span>
                      </div>
                    </div>

                    <div className="student-overview-card portal-overview-tone tone-attendance">
                      <span className="student-overview-icon">
                        <StudentIcon name="attendance" size={20} />
                      </span>

                      <div className="student-overview-copy">
                        <small>Attendance</small>
                        <strong className={`portal-metric-value portal-tone-${attendanceTone(data.attendance.attendance_percentage)}`}>{data.attendance.attendance_percentage == null ? "N/A" : `${data.attendance.attendance_percentage}%`}</strong>
                        <span>Overall attendance</span>
                      </div>
                    </div>
                  </>
                )}

                {classesEnabled && (
                  <div className="student-overview-card portal-overview-tone tone-amber">
                    <span className="student-overview-icon">
                      <StudentIcon name="clock" size={20} />
                    </span>

                    <div className="student-overview-copy">
                      <small>Upcoming Classes</small>
                      <strong>{data.upcoming_classes.length}</strong>
                      <span>Scheduled classes</span>
                    </div>
                  </div>
                )}

                {recordedClassesEnabled && (
                  <div className="student-overview-card portal-overview-tone tone-purple">
                    <span className="student-overview-icon">
                      <StudentIcon name="recordings" size={20} />
                    </span>

                    <div className="student-overview-copy">
                      <small>Recorded Classes</small>
                      <strong>{data.recorded_classes.length}</strong>
                      <span>Class recordings</span>
                    </div>
                  </div>
                )}
              </section>
            )}

            <div className="sd-refresh">
              {(showLearning||showProgress)&&<section className={"sd-columns"+(!showLearning||!showProgress?" sd-single":"")} aria-label="Student dashboard activities">
                {showLearning&&<div className="sd-column">
                  {classesEnabled&&<article className="sd-panel" aria-labelledby="sd-today">
                    <div className="sd-heading">
                      <span className="sd-icon sd-red"><StudentIcon name="calendar" size={20}/></span>
                      <div><div className="sd-heading-title"><h2 id="sd-today">Today&apos;s Classes</h2><span className="sd-count">{data.today_classes.length} today</span></div><p>Your class schedule and joining links.</p></div>
                      <Link className="sd-panel-link" href="/student/classes">View All <StudentIcon name="arrow" size={14}/></Link>
                    </div>
                    {data.today_classes.length===0?<div className="sd-empty"><span className="sd-icon sd-blue"><StudentIcon name="calendar" size={21}/></span><div><strong>No classes today</strong><p>Check My Classes for your upcoming schedule.</p></div></div>:<div className="sd-list">
                      {data.today_classes.map(liveClass=>{
                        const status=statusInfo[liveClass.status]||{label:liveClass.status||"Unavailable",tone:"slate"};
                        const joinable=liveClass.status==="live"&&liveClass.can_join&&liveClass.meeting_link;
                        return <div className="sd-list-row" key={liveClass.id}>
                          <div className="sd-item-main"><span className="sd-icon sd-blue"><StudentIcon name="video" size={21}/></span><div className="sd-item-copy"><strong>{liveClass.title}</strong><small>{liveClass.subject_name}{liveClass.teacher_name?` · ${liveClass.teacher_name}`:""}</small><span className="sd-time"><StudentIcon name="clock" size={13}/>{formatTime12Hour(liveClass.start_time)} – {formatTime12Hour(liveClass.end_time)}</span></div></div>
                          <div className="sd-item-actions"><span className={`sd-status sd-${status.tone}`}><i aria-hidden="true"/>{status.label}</span>
                            {joinable?<a className="btn btn-primary btn-sm" href={liveClass.meeting_link} target="_blank" rel="noreferrer">Join Class</a>:liveClass.status==="scheduled"?<button type="button" className="btn btn-outline-secondary btn-sm" disabled title="The teacher has not started this class yet.">Join Class</button>:null}
                          </div>
                        </div>;
                      })}
                    </div>}
                  </article>}
                  {recordedClassesEnabled&&<article className="sd-panel" aria-labelledby="sd-recordings">
                    <div className="sd-heading"><span className="sd-icon sd-red"><StudentIcon name="recordings" size={20}/></span><div><div className="sd-heading-title"><h2 id="sd-recordings">Recent Recordings</h2><span className="sd-count">{data.recorded_classes.length} total</span></div><p>Watch or purchase your latest class recordings.</p></div><Link className="sd-panel-link" href="/student/recorded-classes">View All <StudentIcon name="arrow" size={14}/></Link></div>
                    {!data.recorded_classes.length?<div className="sd-empty"><span className="sd-icon sd-blue"><StudentIcon name="recordings" size={21}/></span><div><strong>No recorded classes available</strong><p>New class recordings will appear here.{featureEnabled("recorded_courses")&&<> <Link href="/student/recorded-courses">Browse Recorded Courses</Link></>}</p></div></div>:<div className="sd-list">
                      {data.recorded_classes.slice(0,4).map(recording=><div className="sd-list-row" key={recording.id}>
                        <div className="sd-item-main"><span className="sd-icon sd-blue"><StudentIcon name="recordings" size={21}/></span><div className="sd-item-copy"><strong>{recording.title}</strong><small>{recording.subject_name} · {formatDate(recording.class_date)}</small></div></div>
                        <div className="sd-item-actions">
                          {recording.recording_playback_url?<><span className="sd-status sd-green"><i aria-hidden="true"/>Available</span><button type="button" className="btn btn-primary btn-sm" onClick={()=>setSelectedRecording(recording)}><StudentIcon name="video" size={15}/> Watch</button>{recording.recording_public_id&&<button type="button" className="btn btn-outline-secondary btn-sm" onClick={()=>void handleShareRecording(recording.recording_public_id!)}>Share</button>}</>:recording.recording_purchase_status==="pending"?<span className="sd-status sd-amber"><i aria-hidden="true"/>Purchase Pending</span>:recording.recording_price_configured?<Link href="/student/recorded-classes" className="btn btn-outline-primary btn-sm">Purchase</Link>:<span className="sd-status sd-slate">Not for sale yet</span>}
                        </div>
                      </div>)}
                    </div>}
                  </article>}
                </div>}
                {showProgress&&<div className="sd-column">
                  {attendanceEnabled&&<article className="sd-panel" aria-labelledby="sd-attendance">
                    <div className="sd-heading"><span className="sd-icon sd-red"><StudentIcon name="attendance" size={20}/></span><div><h2 id="sd-attendance">Attendance Summary</h2><p>Your overall attendance record.</p></div><Link className="sd-panel-link" href="/student/attendance">View Details <StudentIcon name="arrow" size={14}/></Link></div>
                    <div className="sd-attendance">
                      <div className={`sd-attendance-overview sd-attendance-${attendanceColor}`}>
                        <div className="sd-ring">
                          <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="43" fill="none" stroke="#e9edf2" strokeWidth="8"/><circle cx="50" cy="50" r="43" fill="none" stroke="currentColor" strokeWidth="8" pathLength="100" strokeDasharray={`${ringValue} 100`} strokeLinecap="round" transform="rotate(-90 50 50)"/></svg>
                          <strong>{attendanceColor==="neutral"?"N/A":`${percent}%`}</strong>
                        </div>
                        <div className="sd-attendance-copy"><strong>Overall Attendance</strong><span>{data.attendance.total_classes} total class records</span><small>Late attendance counts as present.</small></div>
                      </div>
                      <div className="sd-attendance-stats">{attendanceStats.map(stat=><div key={stat.label} className={`sd-stat sd-${stat.tone}`}><strong>{stat.value}</strong><span>{stat.label}</span></div>)}</div>
                    </div>
                  </article>}
                  {quickLinks.length>0&&<article className="sd-panel" aria-labelledby="sd-quick">
                    <div className="sd-heading"><span className="sd-icon sd-red"><StudentIcon name="dashboard" size={20}/></span><div><h2 id="sd-quick">Quick Access</h2><p>Go directly to your most-used sections.</p></div></div>
                    <div className="sd-quick-grid">
                      {quickLinks.map(item=><Link className="sd-quick-link" href={item.href} key={item.href}><span className={`sd-icon sd-${item.featureKey==="attendance"?"green":item.featureKey==="fees"?"amber":item.featureKey==="results"?"purple":"blue"}`}><StudentIcon name={item.icon} size={19}/></span><strong>{item.label}</strong><StudentIcon name="arrow" size={15}/></Link>)}
                    </div>
                  </article>}
                </div>}
              </section>}
              <div className="sd-notices"><NoticeFeed tokenKey="student_access_token" loginPath="/student/login" compactDashboard/></div>
            </div>
          </div>
        </div>
      </main>

      {recordedClassesEnabled &&
        selectedRecording &&
        selectedRecording.recording_playback_url && (
          <SecureVideoPlayer
            playbackUrl={selectedRecording.recording_playback_url}
            title={selectedRecording.title}
            onClose={() => setSelectedRecording(null)}
          />
        )}
    </div>
  );
}
