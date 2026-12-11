"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { classStatus } from "@/utils/portalStatus";
import AdminIcon from "@/components/college-admin/AdminIcon";
import ManagementSummary from "@/components/college-admin/ManagementSummary";
import TeacherIcon from "@/components/teacher/TeacherIcon";
import { formatAdminDate } from "@/utils/adminFormat";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import TeacherSidebar from "@/components/teacher/TeacherSidebar";
import TeacherTopbar from "@/components/teacher/TeacherTopbar";
import { formatTime12Hour } from "@/utils/time";
import "../dashboard/dashboard.css";
import "./classes-refresh.css";

interface TeacherClass {
  id: number;
  title: string;
  description: string;
  class_date: string;
  start_time: string;
  end_time: string;
  meeting_link: string;
  status: string;
  category: string;
  subject_name: string;
  section_name: string;
  classroom_name: string;
  has_recording: boolean;
  can_start: boolean;
  can_complete: boolean;
}

interface ClassesResponse {
  count: number;
  classes: TeacherClass[];
}

interface TeacherUser {
  username?: string;
  name?: string;
  organization?: string;
}

function getSavedTeacher() {
  if (typeof window === "undefined") {
    return {};
  }

  const savedTeacher = localStorage.getItem("teacher_user");

  if (!savedTeacher) {
    return {};
  }

  try {
    return JSON.parse(savedTeacher);
  } catch {
    return {};
  }
}

export default function TeacherClassesPage() {
  const router = useRouter();

  const [classes, setClasses] = useState<TeacherClass[]>([]);
  const [teacher] = useState<TeacherUser>(getSavedTeacher);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  useEffect(() => {
    const token = localStorage.getItem("teacher_access_token");

    if (!token) {
      router.replace("/teacher/login");
      return;
    }

    const fetchClasses = async () => {
      setError("");
      try {
        const response = await feedbackFetch(
          `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/live-classes/teacher/classes/`,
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
          throw new Error(
            result.detail || "Unable to load classes."
          );
        }

        const data = result as ClassesResponse;

        setClasses(data.classes);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load classes."
        );
      } finally {
        setLoading(false);
      }
    };

    fetchClasses();
  }, [router, refreshKey]);

  const counts = {
    all: classes.length,
    today: classes.filter(item=>item.category==="today").length,
    upcoming: classes.filter(item=>item.category==="upcoming").length,
    completed: classes.filter(item=>item.category==="completed").length,
  };
  const searchTerm = search.trim().toLowerCase();
  const filteredClasses = classes.filter(item=>
    (filter==="all" || item.category===filter) &&
    (!searchTerm || [item.title,item.subject_name,item.classroom_name,item.section_name].some(value=>String(value || "").toLowerCase().includes(searchTerm)))
  );

  const updateClassStatus = async (
    liveClass: TeacherClass,
    nextStatus: "live" | "completed"
  ) => {
    const token = localStorage.getItem("teacher_access_token");

    if (!token) {
      router.replace("/teacher/login");
      return;
    }

    try {
      setUpdatingId(liveClass.id);
      setError("");
      setMessage("");

      const response = await feedbackFetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/live-classes/teacher/classes/${liveClass.id}/status/`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            status: nextStatus,
          }),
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
        throw new Error(
          result.detail || "Unable to update class status."
        );
      }

      setClasses((items) =>
        items.map((item) =>
          item.id === liveClass.id
            ? {
                ...item,
                status: result.class.status,
                category:
                  result.class.status === "completed"
                    ? "completed"
                    : item.category,
                can_start: result.class.can_start,
                can_complete: result.class.can_complete,
              }
            : item
        )
      );

      setMessage(result.message || "Class status updated.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update class status."
      );
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="teacher-dashboard teacher-classes-refresh">
      <TeacherSidebar />

      <main className="teacher-dashboard-main">
        <TeacherTopbar
          name={teacher.name || teacher.username || "Teacher"}
          organization={teacher.organization || ""}
        />

        <div className="teacher-dashboard-content">
          <div className="container-fluid">

            <header className="tc-page-header">
              <div><span className="tc-kicker">Teacher Portal</span><h2 className="fw-bold mb-1">My Classes</h2><p className="text-muted mb-0">View and manage your assigned classes.</p></div>
              <button type="button" className="btn btn-outline-secondary" disabled={loading || updatingId!==null} onClick={()=>{setLoading(true);setRefreshKey(value=>value+1);}}>Refresh</button>
            </header>
            <ManagementSummary items={[
              {label:"Total Classes",value:loading?"—":counts.all,icon:"classes",tone:"blue"},
              {label:"Today's Classes",value:loading?"—":counts.today,icon:"calendar",tone:"purple"},
              {label:"Upcoming",value:loading?"—":counts.upcoming,icon:"pending",tone:"blue"},
              {label:"Completed",value:loading?"—":counts.completed,icon:"status",tone:"green"},
            ]}/>
            <section className="tc-list-panel" aria-label="Class directory">
              <div className="tc-list-heading"><span className="tc-heading-icon"><AdminIcon name="classes" size={19}/></span><div><h3>Class Schedule</h3><p>Browse classes by schedule and status.</p></div><span className="tc-visible-count">{loading?"—":filteredClasses.length} of {loading?"—":counts.all} classes</span></div>
              <div className="tc-filter-bar">
                <div className="tc-tabs" aria-label="Class categories">
                  {([{value:"all",label:"All"},{value:"today",label:"Today"},{value:"upcoming",label:"Upcoming"},{value:"completed",label:"Completed"}] as const).map(({value,label})=><button key={value} type="button" className={filter===value?"active":""} aria-pressed={filter===value} onClick={()=>setFilter(value)}>{label}<span>{loading?"—":counts[value]}</span></button>)}
                </div>
                <div className="tc-search"><AdminIcon name="search" size={17}/><input type="search" className="form-control" aria-label="Search classes" placeholder="Search class or subject..." value={search} onChange={event=>setSearch(event.target.value)}/></div>
              </div>
            {loading && (
              <div className="tc-state" role="status">Loading classes...</div>
            )}

            {error && (
              <div className="alert alert-danger mx-3" role="alert">
                {error}
              </div>
            )}

            {message && (
              <div className="alert alert-success mx-3" role="status">
                {message}
              </div>
            )}

            {!loading &&
              !error &&
              filteredClasses.length === 0 && (
                <div className="tc-state tc-empty"><span className="tc-empty-icon"><TeacherIcon name="calendar" size={26}/></span><h5>{searchTerm?"No matching classes":filter==="all"?"No Classes Assigned Yet":"No Classes in This Category"}</h5><p>{searchTerm?"Try a different class or subject name.":filter==="all"?"Contact your college administrator to assign your classes.":"Choose another category to see your classes."}</p>{(filter!=="all"||searchTerm)&&<button type="button" className="btn btn-outline-primary btn-sm" onClick={()=>{setFilter("all");setSearch("");}}>Show All Classes</button>}</div>
              )}

              {!loading && !error && filteredClasses.length>0 && <div className="tc-class-grid">
                {filteredClasses.map(liveClass=><article key={liveClass.id} className="tc-class-card">
                  <header className="tc-class-header">
                    <span className="tc-class-icon"><TeacherIcon name="video" size={21}/></span>
                    <div className="tc-class-title"><h4>{liveClass.title}</h4><p>{[liveClass.subject_name,liveClass.classroom_name,liveClass.section_name].filter(Boolean).join(" · ")}</p></div>
                    <span className={classStatus(liveClass.status).className}>{classStatus(liveClass.status).label}</span>
                  </header>
                  <dl className="tc-class-details">
                    <div><TeacherIcon name="calendar" size={18}/><div><dt>Date</dt><dd>{formatAdminDate(liveClass.class_date)}</dd></div></div>
                    <div><TeacherIcon name="clock" size={18}/><div><dt>Time</dt><dd>{formatTime12Hour(liveClass.start_time)} – {formatTime12Hour(liveClass.end_time)}</dd></div></div>
                  </dl>
                  {liveClass.description && <p className="tc-description">{liveClass.description}</p>}
                  {(liveClass.has_recording || (liveClass.meeting_link && liveClass.status!=="completed") || liveClass.can_start || liveClass.can_complete) && <footer className="tc-class-actions">
                    {liveClass.has_recording && (
                          <span className="badge bg-success">
                            <TeacherIcon name="recordings" size={14}/> Recording Available
                          </span>
                        )}

                        {liveClass.meeting_link &&
                          liveClass.status !== "completed" && (
                            <a
                              href={liveClass.meeting_link}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-primary btn-sm"
                            >
                              <TeacherIcon name="video" size={15}/> Open Class
                            </a>
                          )}

                        {liveClass.can_start && (
                          <button
                            type="button"
                            className="btn btn-outline-primary btn-sm"
                            disabled={updatingId === liveClass.id}
                            onClick={() =>
                              updateClassStatus(liveClass, "live")
                            }
                          >
                            {updatingId === liveClass.id
                              ? "Updating..."
                              : "Start Class"}
                          </button>
                        )}

                        {liveClass.can_complete && (
                          <button
                            type="button"
                            className="btn btn-outline-success btn-sm"
                            disabled={updatingId === liveClass.id}
                            onClick={() =>
                              updateClassStatus(liveClass, "completed")
                            }
                          >
                            {updatingId === liveClass.id
                              ? "Updating..."
                              : "Mark Completed"}
                          </button>
                        )}
                  </footer>}
                </article>)}
              </div>}
            </section>

          </div>
        </div>
      </main>
    </div>
  );
}
