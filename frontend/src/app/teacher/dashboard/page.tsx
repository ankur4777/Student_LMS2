"use client";
import { formatUiLabel } from "@/utils/uiLabel";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import TeacherSidebar from "@/components/teacher/TeacherSidebar";
import TeacherTopbar from "@/components/teacher/TeacherTopbar";
import TeacherIcon from "@/components/teacher/TeacherIcon";
import NoticeFeed from "@/components/notices/NoticeFeed";
import { formatTime12Hour } from "@/utils/time";

import "./dashboard.css";
import "./teacher-dashboard-refresh.css";

interface TeacherInfo {
  username: string;
  name: string;
  organization: string;
}

interface Summary {
  assigned_classes: number;
  today_classes: number;
  upcoming_classes: number;
  recordings: number;
}

interface Assignment {
  id: number;
  subject_name: string;
  section_name: string;
}

interface AssignedClassSummary {
  classroom_id: number;
  classroom_name: string;
  academic_session: string;
  sections: string[];
  subjects: string[];
  total_students: number;
}

interface TeacherClass {
  id: number;
  title: string;
  description: string;
  class_date: string;
  start_time: string;
  end_time: string;
  meeting_link: string;
  status: string;
  subject_name: string;
  section_name: string;
}

interface Recording {
  public_id: string;
  title: string;
  class_title: string;
  class_date: string;
  subject_name: string;
  section_name: string;
  is_available: boolean;
  uploaded_at: string;
}

interface TeacherDashboardData {
  teacher: TeacherInfo;
  summary: Summary;
  assignments: Assignment[];
  assigned_classes: AssignedClassSummary[];
  today_classes: TeacherClass[];
  upcoming_classes: TeacherClass[];
  recordings: Recording[];
}

function formatDate(value: string) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function TeacherDashboard() {
  const router = useRouter();
  const [data, setData] = useState<TeacherDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadDashboard() {
      const token = localStorage.getItem("teacher_access_token");

      if (!token) {
        router.replace("/teacher/login");
        return;
      }

      try {
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/accounts/teacher/dashboard/`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (response.status === 401) {
          localStorage.removeItem("teacher_access_token");
          localStorage.removeItem("teacher_refresh_token");
          localStorage.removeItem("teacher_user");
          router.replace("/teacher/login");
          return;
        }

        const result = await response.json();

        if (!response.ok) {
          setError(result.detail || "Unable to load teacher dashboard.");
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

  if (loading) {
    return (
      <div className="teacher-dashboard teacher-dashboard-polished teacher-dashboard-refresh">
        <TeacherSidebar />
        <main className="teacher-dashboard-main">
          <div className="teacher-dashboard-content">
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
      <div className="teacher-dashboard teacher-dashboard-polished teacher-dashboard-refresh">
        <TeacherSidebar />
        <main className="teacher-dashboard-main">
          <div className="teacher-dashboard-content">
            <div className="container-fluid">
              <div className="alert alert-danger">{error}</div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (!data) return null;

  const quickLinks = [
    { label: "My Classes", href: "/teacher/classes", icon: "classes" as const },
    { label: "Attendance", href: "/teacher/attendance", icon: "attendance" as const },
    { label: "Assignments", href: "/teacher/assignments", icon: "assignments" as const },
    { label: "Results", href: "/teacher/results", icon: "results" as const },
    { label: "Documents", href: "/teacher/documents", icon: "documents" as const },
  ];

  return (
    <div className="teacher-dashboard teacher-dashboard-polished teacher-dashboard-refresh">
      <TeacherSidebar />

      <main className="teacher-dashboard-main">
        <TeacherTopbar
          name={data.teacher.name}
          organization={data.teacher.organization}
        />

        <div className="teacher-dashboard-content">
          <div className="container-fluid">
            <section className="teacher-welcome">
              <div>
                <h1>Welcome back, {data.teacher.name || data.teacher.username}</h1>
                <p>
                  Manage today&apos;s teaching work, upcoming classes, attendance and academic tasks.
                </p>
              </div>

              <div className="teacher-welcome-actions">
                <Link className="btn btn-primary" href="/teacher/classes">
                  <TeacherIcon name="classes" size={16} />
                  My Classes
                </Link>
                <Link className="btn btn-outline-primary" href="/teacher/attendance">
                  <TeacherIcon name="attendance" size={16} />
                  Attendance
                </Link>
              </div>
            </section>

            <section className="teacher-overview-grid">
              <div className="teacher-overview-card portal-overview-tone tone-purple">
                <span className="teacher-overview-icon">
                  <TeacherIcon name="assignments" size={20} />
                </span>
                <div>
                  <small>Teaching Assignments</small>
                  <strong>{data.summary.assigned_classes}</strong>
                  <span>Active subject and section assignments</span>
                </div>
              </div>

              <div className="teacher-overview-card portal-overview-tone tone-blue">
                <span className="teacher-overview-icon">
                  <TeacherIcon name="calendar" size={20} />
                </span>
                <div>
                  <small>Today&apos;s Classes</small>
                  <strong>{data.summary.today_classes}</strong>
                  <span>Classes scheduled for today</span>
                </div>
              </div>

              <div className="teacher-overview-card portal-overview-tone tone-amber">
                <span className="teacher-overview-icon">
                  <TeacherIcon name="clock" size={20} />
                </span>
                <div>
                  <small>Upcoming Classes</small>
                  <strong>{data.summary.upcoming_classes}</strong>
                  <span>Upcoming teaching sessions</span>
                </div>
              </div>

              <div className="teacher-overview-card portal-overview-tone tone-blue">
                <span className="teacher-overview-icon">
                  <TeacherIcon name="recordings" size={20} />
                </span>
                <div>
                  <small>Recordings</small>
                  <strong>{data.summary.recordings}</strong>
                  <span>Uploaded recorded classes</span>
                </div>
              </div>
            </section>

            <section className="teacher-panel teacher-assigned-classes-panel">
              <div className="teacher-panel-header">
                <div>
                  <h2><span className="td-section-icon"><TeacherIcon name="students" size={18}/></span>Assigned Classes & Students</h2>
                  <p>
                    Total students you teach in each assigned class.
                  </p>
                </div>
                <Link className="td-panel-link" href="/teacher/students">View Students<TeacherIcon name="arrow" size={14}/></Link>
              </div>

              {data.assigned_classes.length === 0 ? (
                <div className="td-empty"><span className="td-empty-icon"><TeacherIcon name="classes" size={23}/></span><div><strong>No classes assigned yet</strong><p>Contact your college administrator.</p></div></div>
              ) : (
                <div className="teacher-assigned-class-grid">
                  {data.assigned_classes.map((item) => (
                    <div
                      className="teacher-assigned-class-card"
                      key={item.classroom_id}
                    >
                      <div className="teacher-assigned-class-top">
                        <div className="td-class-identity"><span className="td-item-icon tone-blue"><TeacherIcon name="classes" size={20}/></span><div>
                          <strong>{item.classroom_name}</strong>
                          <small>
                            {item.academic_session || "Academic session"}
                          </small>
                        </div></div>

                        <div className="teacher-student-count"><TeacherIcon name="students" size={19}/>
                          <strong>{item.total_students}</strong>
                          <span>Students</span>
                        </div>
                      </div>

                      <div className="teacher-assigned-class-meta">
                        <div><span className="td-meta-label">Sections</span><div className="td-tags">{item.sections.length?item.sections.map(section=><span key={section} className="td-tag section-tag">{section}</span>):<span>—</span>}</div></div><div><span className="td-meta-label">Subjects</span><div className="td-tags">{item.subjects.length?item.subjects.map(subject=><span key={subject} className="td-tag">{subject}</span>):<span>—</span>}</div></div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="teacher-dashboard-grid td-schedule-grid">
              <article className="teacher-panel td-today-panel">
                <div className="teacher-panel-header">
                  <div>
                    <h2><span className="td-section-icon"><TeacherIcon name="calendar" size={18}/></span>Today&apos;s Classes</h2>
                    <p>Your schedule and quick class access for today.</p>
                  </div>
                  <Link className="td-panel-link" href="/teacher/classes">View All<TeacherIcon name="arrow" size={14}/></Link>
                </div>

                <div className="teacher-class-list">
                  {data.today_classes.length === 0 ? (
                    <div className="td-empty"><span className="td-empty-icon"><TeacherIcon name="calendar" size={24}/></span><div><strong>No classes scheduled for today</strong><p>Your upcoming teaching sessions are available in My Classes.</p></div><Link className="btn btn-outline-primary btn-sm" href="/teacher/classes">View Schedule</Link></div>
                  ) : (
                    data.today_classes.map((liveClass) => (
                      <div className="teacher-class-item td-record-row" key={liveClass.id}>
                        <span className="td-item-icon tone-blue"><TeacherIcon name="video" size={19}/></span><div className="td-record-copy">
                          <strong>{liveClass.title}</strong>
                          <small>
                            {liveClass.subject_name} · {liveClass.section_name}
                          </small>
                          <div className="teacher-class-meta">
                            <span>{formatTime12Hour(liveClass.start_time)} - {formatTime12Hour(liveClass.end_time)}</span>
                            <span className={`td-class-status status-${liveClass.status.toLowerCase().replace(/[^a-z0-9]+/g,"-")}`}>{formatUiLabel(liveClass.status)}</span>
                          </div>
                        </div>

                        {liveClass.meeting_link && (
                          <a
                            href={liveClass.meeting_link}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-primary btn-sm"
                          >
                            Open Class
                          </a>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </article>

              <article className="teacher-panel td-quick-panel">
                <div className="teacher-panel-header">
                  <div>
                    <h2><span className="td-section-icon"><TeacherIcon name="dashboard" size={18}/></span>Quick Access</h2>
                    <p>Open common teaching tasks quickly.</p>
                  </div>
                </div>

                <div className="teacher-quick-links">
                  {quickLinks.map((item) => (
                    <Link className="teacher-quick-link" href={item.href} key={item.href}>
                      <span>
                        <span className={`td-item-icon tone-${item.icon==="attendance"?"green":item.icon==="assignments"?"purple":item.icon==="results"?"blue":item.icon==="documents"?"slate":"red"}`}><TeacherIcon name={item.icon} size={18}/></span>
                        <span>{item.label}</span>
                      </span>
                      <TeacherIcon name="arrow" size={15} />
                    </Link>
                  ))}
                </div>
              </article>
            </section>

            <section className="teacher-dashboard-grid td-academic-grid">
              {(data.assignments.length > 0 || data.assigned_classes.length > 0) && <article className="teacher-panel">
                <div className="teacher-panel-header">
                  <div>
                    <h2><span className="td-section-icon"><TeacherIcon name="assignments" size={18}/></span>Teaching Assignments</h2>
                    <p>Subjects and sections currently assigned to you.</p>
                  </div>
                  <Link className="td-panel-link" href="/teacher/classes">My Classes<TeacherIcon name="arrow" size={14}/></Link>
                </div>

                <div className="teacher-assignment-list">
                  {data.assignments.length === 0 ? (
                    <div className="td-empty"><span className="td-empty-icon"><TeacherIcon name="assignments" size={23}/></span><div><strong>No teaching assignments found</strong><p>Assigned subjects will appear here.</p></div></div>
                  ) : (
                    data.assignments.map((assignment) => (
                      <div className="teacher-assignment-item td-record-row" key={assignment.id}><span className="td-item-icon tone-purple"><TeacherIcon name="classes" size={18}/></span><div className="td-record-copy"><strong>{assignment.subject_name}</strong><small>{assignment.section_name}</small></div><span className="td-assigned-badge">Assigned</span></div>
                    ))
                  )}
                </div>
              </article>}

              <article className="teacher-panel">
                <div className="teacher-panel-header">
                  <div>
                    <h2><span className="td-section-icon"><TeacherIcon name="recordings" size={18}/></span>Recent Recordings</h2>
                    <p>Your latest uploaded recorded classes.</p>
                  </div>
                  <Link className="td-panel-link" href="/teacher/recordings">View All<TeacherIcon name="arrow" size={14}/></Link>
                </div>

                <div className="teacher-assignment-list">
                  {data.recordings.length === 0 ? (
                    <div className="td-empty"><span className="td-empty-icon"><TeacherIcon name="recordings" size={23}/></span><div><strong>No recordings uploaded</strong><p>Uploaded class recordings will appear here.</p></div><Link className="btn btn-outline-primary btn-sm" href="/teacher/recordings">Upload Recording</Link></div>
                  ) : (
                    data.recordings.slice(0, 4).map((recording) => (
                      <div className="teacher-assignment-item td-record-row" key={recording.public_id}><span className="td-item-icon tone-blue"><TeacherIcon name="recordings" size={20}/></span><div className="td-record-copy"><strong>{recording.title}</strong><small>{recording.subject_name} · {recording.section_name} · {formatDate(recording.class_date)}</small></div><span className={`td-recording-badge ${recording.is_available?"available":"unavailable"}`}>{recording.is_available?"Available":"Unavailable"}</span></div>
                    ))
                  )}
                </div>
              </article>
            </section>

            <div className="teacher-notice-wrap">
              <NoticeFeed
                tokenKey="teacher_access_token"
                loginPath="/teacher/login"
                compactDashboard
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
