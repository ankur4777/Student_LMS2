"use client";
import {resolveVideoPlayback, type VideoProvider} from "@/utils/videoPlayback";
import ExternalVideoPlayer, {type VideoSample} from "@/components/recorded/ExternalVideoPlayer";
import { feedbackFetch } from "@/utils/formFeedback";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import StudentModuleQuiz from "@/components/recorded/StudentModuleQuiz";
import ModuleMaterials from "@/components/recorded/ModuleMaterials";
import { useParams, useRouter } from "next/navigation";

import StudentSidebar from "@/components/student/studentsidebar";
import StudentTopbar from "@/components/student/studentTopbar";
import StudentFeatureRestricted, {
  isClassFeatureRestricted,
} from "@/components/student/StudentFeatureRestricted";

import "../../dashboard/dashboard.css";
import "../recorded-courses.css";
import "./learning-refresh.css";
import StudentIcon from "@/components/student/StudentIcon";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

type LessonProgress = {
  position_seconds: number;
  watched_percent: number;
  completed: boolean;
  updated_at: string | null;
};

type Lesson = {
  id: number;
  title: string;
  description: string;
  position: number;
  module_id?: number | null;
  video_revision?: string;
  video_provider?: VideoProvider;
  progress?: LessonProgress;
};

type CourseModule = {
  id: number;
  title: string;
  description: string;
  position: number;
};

type ModuleState = {
  module_id: number;
  locked: boolean;
  status: "locked" | "available" | "in_progress" | "completed";
  quiz_required: boolean;
  quiz_passed: boolean;
  lessons_complete: boolean;
};

type Course = {
  id: number;
  title: string;
  description: string;
  access_expires_at: string | null;
  lessons: Lesson[];
  modules?: CourseModule[];
  module_states?: ModuleState[];
};

function groupCourseLessons(course: Course | null) {
  if (!course) return [];
  const lessons = [...course.lessons].sort((a, b) => a.position - b.position || a.id - b.id);
  const modules = [...(course.modules || [])].sort((a, b) => a.position - b.position || a.id - b.id);
  const states = new Map((course.module_states || []).map(state => [state.module_id, state]));
  const groups = modules.map((module) => ({
    id: module.id,
    title: module.title,
    description: module.description,
    position: module.position,
    state: states.get(module.id),
    lessons: lessons.filter((lesson) => lesson.module_id === module.id),
  })).filter((group) => group.lessons.length > 0);
  const moduleIds = new Set(modules.map((module) => module.id));
  const unassigned = lessons.filter((lesson) => lesson.module_id == null || !moduleIds.has(lesson.module_id));
  if (unassigned.length) groups.push({
    id: 0,
    title: groups.length ? "Additional Lessons" : "Lessons",
    description: "",
    position: 0,
    state: undefined,
    lessons: unassigned,
  });
  return groups;
}

function lessonLocked(course: Course | null, lessonId: number) {
  return groupCourseLessons(course).some(group => group.state?.locked && group.lessons.some(item => item.id === lessonId));
}

async function readJsonSafely(response: Response) {
  const contentType = response.headers.get("content-type") || "";

  if (!contentType.includes("application/json")) {
    return {};
  }

  try {
    return await response.json();
  } catch {
    return {};
  }
}

export default function PurchasedCoursePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const courseId = params.id;

  const [student, setStudent] = useState<any>({});
  const [course, setCourse] = useState<Course | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [videoUrl, setVideoUrl] = useState("");
  const [provider,setProvider]=useState<VideoProvider>("file");
  const [confirmingDrive,setConfirmingDrive]=useState(false);
  const [loading, setLoading] = useState(true);
  const [videoLoading, setVideoLoading] = useState(false);
  const [error, setError] = useState("");
  const currentUrl = useRef("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const loadedRevision = useRef<string | undefined>(undefined);
  const lastSaved = useRef(0);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const [videoLessonId, setVideoLessonId] = useState<number | null>(null);
  const [progressError, setProgressError] = useState("");
  const [moduleOpen,setModuleOpen]=useState<Record<number,boolean>>({});

  const submitProgress = useCallback((lessonId:number, revision:string|undefined, payload:VideoSample|{action:"confirm_watched"}, immediate=false) => {
    if(!revision)return Promise.resolve();
    const token=localStorage.getItem("student_access_token");
    if(!token)return Promise.resolve();
    const body=JSON.stringify({video_revision:revision,...payload});
    const send=async()=>{
      try{
        const response=await feedbackFetch(`${API_BASE}/api/recorded-courses/student/lessons/${lessonId}/progress/`,{
          method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body,keepalive:true,
        });
        const result=await readJsonSafely(response);
        if(!response.ok||!result.progress)throw new Error(result.detail||"Unable to save video progress.");
        setCourse(old=>old?{...old,module_states:result.module_states||old.module_states,lessons:old.lessons.map(item=>item.id===lessonId&&item.video_revision===revision?{...item,progress:result.progress}:item)}:old);
        setProgressError("");
      }catch(err){setProgressError(err instanceof Error?err.message:"Unable to save video progress.");}
    };
    if(immediate)return send();
    saveQueue.current=saveQueue.current.then(send,send);
    return saveQueue.current;
  },[]);
  const saveProgress = useCallback((video:HTMLVideoElement,lessonId:number,immediate=false)=>{
    if(!Number.isFinite(video.duration)||video.duration<=0||!loadedRevision.current)return;
    const ranges:number[][]=[];
    for(let i=0;i<video.played.length;i++){
      const start=video.played.start(i),end=video.played.end(i);
      if(end>start)ranges.push([start,end]);
    }
    if(ranges.length)void submitProgress(lessonId,loadedRevision.current,{duration_seconds:video.duration,position_seconds:video.currentTime,watched_ranges:ranges},immediate);
  },[submitProgress]);

  useEffect(() => {
    const flush = () => {
      if (videoRef.current && videoLessonId !== null) saveProgress(videoRef.current, videoLessonId, true);
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [videoLessonId, saveProgress]);

  const updateModuleStates = useCallback((states: ModuleState[]) => {
    setCourse(old => old ? {...old, module_states: states} : old);
  }, []);

  const chooseLesson = (id: number) => {
    if (id === selected || lessonLocked(course, id)) return;
    if (videoRef.current && videoLessonId !== null) saveProgress(videoRef.current, videoLessonId);
    const group=groupCourseLessons(course).find(item=>item.lessons.some(entry=>entry.id===id));
    if(group)setModuleOpen(old=>({...old,[group.id]:true}));
    setSelected(id);
  };

  useEffect(() => {
    try {
      setStudent(
        JSON.parse(localStorage.getItem("student_user") || "{}")
      );
    } catch {
      setStudent({});
    }

    const token = localStorage.getItem("student_access_token");

    if (!token) {
      router.replace("/student/login");
      return;
    }

    let active = true;

    async function loadCourse() {
      setLoading(true);
      setError("");

      try {
        const response = await feedbackFetch(
          `${API_BASE}/api/recorded-courses/student/my-courses/${courseId}/`,
          {
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
          }
        );

        if (response.status === 401) {
          router.replace("/student/login");
          return;
        }

        const result = await readJsonSafely(response);

        if (!response.ok) {
          throw new Error(
            (result as { detail?: string }).detail ||
              "Unable to open course."
          );
        }

        const nextCourse = (result as { course?: Course }).course;

        if (!nextCourse) {
          throw new Error("Course details are unavailable.");
        }

        if (active) {
          setCourse(nextCourse);
          const ordered = groupCourseLessons(nextCourse).filter(group => !group.state?.locked).flatMap(group => group.lessons);
          const recent = ordered.filter(item => !item.progress?.completed && item.progress?.updated_at)
            .sort((a,b) => Date.parse(b.progress!.updated_at!) - Date.parse(a.progress!.updated_at!))[0];
          const pendingQuiz = groupCourseLessons(nextCourse).find(group => !group.state?.locked && group.state?.quiz_required && group.state.lessons_complete && !group.state.quiz_passed);
          setSelected(pendingQuiz?.lessons[0]?.id ?? recent?.id ?? ordered.find(item => !item.progress?.completed)?.id ?? ordered[0]?.id ?? null);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to open course."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadCourse();

    return () => {
      active = false;

      if (currentUrl.current) {
        URL.revokeObjectURL(currentUrl.current);
        currentUrl.current = "";
      }
    };
  }, [courseId, router]);

  const selectedRevision = course?.lessons.find(item => item.id === selected)?.video_revision;
  useEffect(() => {
    if (!selected) {
      setVideoUrl("");
      return;
    }

    const token = localStorage.getItem("student_access_token");

    if (!token) {
      return;
    }

    let active = true;

    async function loadVideo() {
      setVideoLoading(true);
      setVideoLessonId(null);
      loadedRevision.current = undefined;
      setError("");

      try {
        const response = await feedbackFetch(
          `${API_BASE}/api/recorded-courses/student/lessons/${selected}/play/`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            cache: "no-store",
          }
        );

        if (!response.ok) {
          const result = await readJsonSafely(response);
          throw new Error(
            (result as { detail?: string }).detail ||
              "Unable to play this lesson."
          );
        }

        const playback = await resolveVideoPlayback(response);

        if (!active) {
          if(playback.objectUrl) URL.revokeObjectURL(playback.objectUrl);
          return;
        }

        if (currentUrl.current) {
          URL.revokeObjectURL(currentUrl.current);
        }

        const nextUrl = playback.url;
        currentUrl.current = playback.objectUrl || "";
        loadedRevision.current = selectedRevision;
        setProvider(playback.provider);
        setVideoUrl(nextUrl);
        setVideoLessonId(selected);
        lastSaved.current = Date.now();
      } catch (err) {
        if (active) {
          setVideoUrl("");
          setError(
            err instanceof Error
              ? err.message
              : "Unable to play this lesson."
          );
        }
      } finally {
        if (active) {
          setVideoLoading(false);
        }
      }
    }

    void loadVideo();

    return () => {
      active = false;
    };
  }, [selected, selectedRevision]);

  const groups = useMemo(() => groupCourseLessons(course), [course]);
  const orderedLessons = useMemo(() => groups.flatMap((group) => group.lessons), [groups]);
  const selectedIndex = orderedLessons.findIndex((lesson) => lesson.id === selected);
  const lesson = orderedLessons[selectedIndex];
  const selectedLocked = selected !== null && lessonLocked(course, selected);
  const currentGroup = groups.find((group) => group.lessons.some((item) => item.id === selected));
  const totalLessons = orderedLessons.length;
  const moduleCount = groups.filter((group) => group.id !== 0).length;
  const position = selectedIndex >= 0 ? selectedIndex + 1 : 0;
  const previousLocked = selectedIndex > 0 && lessonLocked(course, orderedLessons[selectedIndex - 1].id);
  const nextLocked = selectedIndex >= 0 && selectedIndex < totalLessons - 1 && lessonLocked(course, orderedLessons[selectedIndex + 1].id);
  const completedLessons = orderedLessons.filter(item => item.progress?.completed).length;
  const coursePercent = totalLessons ? Math.floor(100 * completedLessons / totalLessons) : 0;
  const completedModules=groups.filter(group=>group.id!==0&&group.state?.status==="completed").length;
  const watchedPercent=Math.max(0,Math.min(100,Number(lesson?.progress?.watched_percent)||0));

  const accessDate = course?.access_expires_at
    ? new Date(course.access_expires_at).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;

  const selectPreviousLesson = () => {
    if (!course || selectedIndex <= 0) {
      return;
    }

    chooseLesson(orderedLessons[selectedIndex - 1].id);
  };

  const selectNextLesson = () => {
    if (!course || selectedIndex < 0 || selectedIndex >= totalLessons - 1) {
      return;
    }

    chooseLesson(orderedLessons[selectedIndex + 1].id);
  };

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
              <StudentFeatureRestricted featureName="Recorded Courses" />
            ) : loading ? (
              <div className="dashboard-panel">
                <div className="empty-state">
                  Loading purchased course...
                </div>
              </div>
            ) : error && !course ? (
              <div className="alert alert-danger">{error}</div>
            ) : course ? (
              <div className="recorded-page slr-learning">
                <div className="recorded-page-header">
                  <div>
                    <div className="recorded-page-kicker">
                      Student Portal · Recorded Course
                    </div>
                    <Link
                      href="/student/recorded-courses"
                      className="recorded-back-button"
                    >
                      ← Back to Recorded Courses
                    </Link>
                  </div>
                </div>

                <section className="recorded-course-hero">
                  <div className="recorded-course-hero-copy">
                    <div className="recorded-page-kicker">
                      Your learning library
                    </div>
                    <h1>{course.title}</h1>
                    <p>
                      {course.description ||
                        "Work through the recorded lessons at your own pace."}
                    </p>
                  </div>

                  <div className="slr-overview" aria-label="Course summary">
                    <div className="slr-metric"><span className="slr-icon slr-blue"><StudentIcon name="classes" size={19}/></span><div><small>Lessons Completed</small><strong>{completedLessons} / {totalLessons}</strong></div></div>
                    {moduleCount>0&&<div className="slr-metric"><span className="slr-icon slr-purple"><StudentIcon name="courses" size={19}/></span><div><small>Modules Completed</small><strong>{completedModules} / {moduleCount}</strong></div></div>}
                    <div className="slr-metric"><span className="slr-icon slr-green"><StudentIcon name="calendar" size={19}/></span><div><small>Access {accessDate?"Until":"Period"}</small><strong>{accessDate||"No expiry specified"}</strong></div></div>
                  </div>
                </section>

                {error && (
                  <div className="alert alert-danger recorded-course-error">
                    {error}
                  </div>
                )}

                <div className="recorded-viewer-layout">
                  <section className="recorded-player-card">
                    <div className="recorded-player-head">
                      <span className="slr-icon slr-red"><StudentIcon name="video" size={22}/></span><div className="slr-player-title">
                        <small>{currentGroup?.id ? `Module ${currentGroup.position} · ${currentGroup.title}` : "Now Playing"}</small>
                        <h2>{lesson?.title || "Select a Lesson"}</h2>
                      </div>

                      {position > 0 && (
                        <span className="recorded-lesson-counter">
                          Lesson {position} of {totalLessons}
                        </span>
                      )}
                    </div>

                    <div className="recorded-video-shell">
                      {selectedLocked ? <div className="recorded-video-state"><strong>This module is locked.</strong></div> : videoLoading || (selected !== null && videoLessonId !== selected && !error) ? (
                        <div className="recorded-video-state">
                          <div>
                            <div className="recorded-video-spinner" />
                            <strong>Loading secure video...</strong>
                          </div>
                        </div>
                      ) : videoUrl && videoLessonId === selected ? (
                        (provider==="youtube"||provider==="drive") ? <ExternalVideoPlayer key={`${videoLessonId}-${videoUrl}`} provider={provider} url={videoUrl} title={lesson?.title||"Recorded lesson"} resume={lesson?.progress?.completed?0:lesson?.progress?.position_seconds||0} onSample={provider==="youtube"?(sample)=>{if(videoLessonId!==null)void submitProgress(videoLessonId,selectedRevision,sample);}:undefined}/> : <video
                          key={videoUrl}
                          ref={videoRef}
                          onLoadedMetadata={(event) => {
                            const video = event.currentTarget;
                            const resume = lesson?.progress?.position_seconds || 0;
                            if (!lesson?.progress?.completed && resume > 0 && resume < video.duration) video.currentTime = resume;
                          }}
                          onTimeUpdate={(event) => {
                            if (videoLessonId !== null && Date.now() - lastSaved.current >= 10000) {
                              lastSaved.current = Date.now();
                              saveProgress(event.currentTarget, videoLessonId);
                            }
                          }}
                          onPause={(event) => { if (videoLessonId !== null) saveProgress(event.currentTarget, videoLessonId); }}
                          onEnded={(event) => { if (videoLessonId !== null) saveProgress(event.currentTarget, videoLessonId); }}
                          controls
                          controlsList="nodownload"
                          disablePictureInPicture
                          onContextMenu={(event) => event.preventDefault()}
                          onError={()=>setError("Video unavailable. The video link may have expired or the format may not be supported by your browser.")}
                           src={videoUrl}
                        />
                      ) : (
                        <div className="recorded-video-state">
                          <div>
                            <strong>Video unavailable</strong>
                            <div className="mt-1 text-white-50">
                              Select another lesson or refresh the page.
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="recorded-lesson-info">
                      {progressError && <div className="alert alert-warning" role="status">{progressError}</div>}
                      {lesson&&<div className="slr-watch"><div className="slr-watch-heading"><strong>Lesson Progress</strong><span className={lesson.progress?.completed?"slr-green":"slr-blue"}>{lesson.video_provider==="drive"?(lesson.progress?.completed?"Completed (self-reported)":"Manual confirmation required"):lesson.progress?.completed?"✓ Completed":`${watchedPercent}% watched`}</span></div>{lesson.video_provider!=="drive"&&<progress max={100} value={watchedPercent} aria-label="Video watched percentage"/>}{lesson.video_provider==="drive"&&!lesson.progress?.completed&&<small>Automatic watch tracking is unavailable for Google Drive.</small>}</div>}
                      {lesson && provider==="drive" && videoLessonId===selected && !!videoUrl && !selectedLocked && !lesson.progress?.completed && <div className="alert alert-info"><p className="mb-2">After watching the entire Google Drive video, confirm completion. The LMS cannot verify watch duration for this source.</p><button type="button" className="btn btn-primary btn-sm" disabled={confirmingDrive} onClick={async()=>{if(!window.confirm("Confirm that you have watched the entire video?"))return;setConfirmingDrive(true);try{await submitProgress(lesson.id,lesson.video_revision,{action:"confirm_watched"});}finally{setConfirmingDrive(false);}}}>{confirmingDrive?"Saving...":"Mark as Watched"}</button></div>}
                      <div className="slr-description"><strong>About this lesson</strong><p>
                        {lesson?.description ||
                          "Select a lesson from the course content to begin watching."}
                      </p></div>

                      <div className="recorded-lesson-nav">
                        <button
                          type="button"
                          onClick={selectPreviousLesson}
                          disabled={selectedIndex <= 0 || previousLocked}
                        >
                          ← Previous Lesson
                        </button>

                        <button
                          type="button"
                          onClick={selectNextLesson}
                          disabled={
                            selectedIndex < 0 ||
                            selectedIndex >= totalLessons - 1 || nextLocked
                          }
                        >
                          {nextLocked ? "Next Module Locked" : selectedIndex === totalLessons-1 && totalLessons>0 ? "Last Lesson" : "Next Lesson →"}
                        </button>
                      </div>
                    </div>
                  </section>
                  <aside className="recorded-lessons-card">
                    <div className="recorded-lessons-head">
                      <div className="recorded-lessons-head-row">
                        <h2><StudentIcon name="courses" size={20}/> Course Content</h2>
                        <span>{totalLessons} lessons</span>
                      </div>

                      <div className="slr-course-completion"><span>{completedLessons} of {totalLessons} lessons completed</span><strong>{coursePercent}%</strong></div>
                      <div className="recorded-progress" role="progressbar" aria-label="Course completion" aria-valuenow={coursePercent} aria-valuemin={0} aria-valuemax={100}><div style={{width: `${coursePercent}%`}} /></div>
                    </div>

                    <div className="recorded-lesson-list">
                      {course.lessons.length === 0 ? (
                        <div className="recorded-empty-card">
                          No lessons have been added yet.
                        </div>
                      ) : (
                        groups.map(group=>{
                          const done=group.lessons.filter(item=>item.progress?.completed).length;
                          const isOpen=moduleOpen[group.id]??!group.state?.locked;
                          const isCurrent=group.id===currentGroup?.id;
                          const status=group.state?.status;
                          const stateLabel=status?({locked:"Locked",available:"Available",in_progress:"In progress",completed:"Completed"})[status]:"Available";
                          const tone=status==="locked"?"slate":status==="completed"?"green":status==="in_progress"?"amber":"blue";
                          return <section key={group.id} className={`recorded-module-group ${isCurrent?"slr-current":""}`} aria-label={group.title}>
                            <button type="button" className="recorded-module-heading slr-module-toggle" aria-expanded={isOpen} aria-controls={`slr-module-${group.id}`} onClick={()=>setModuleOpen(old=>({...old,[group.id]:!isOpen}))}>
                              <span className={`slr-icon slr-${tone}`}>{group.state?.locked?<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>:<StudentIcon name={status==="completed"?"attendance":"courses"} size={18}/>}</span>
                              <span className="slr-module-title"><small>{group.id!==0?`Module ${group.position}`:"Course lessons"} · {done}/{group.lessons.length} complete</small><strong>{group.title}</strong><span className={`slr-module-state slr-${tone}`}>{stateLabel}</span></span>
                              <svg className="slr-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
                            </button>
                            <div id={`slr-module-${group.id}`} className="slr-module-body" hidden={!isOpen}>
                              {group.state?.locked&&<p className="slr-module-note">Complete the previous module to unlock.</p>}
                              {!group.state?.locked&&group.state?.quiz_required&&!group.state.quiz_passed&&<p className="slr-module-note">Pass the quiz to complete this module.</p>}
                              {group.description&&<p className="slr-module-description">{group.description}</p>}
                              <div className="recorded-progress" role="progressbar" aria-label={`${group.title} completion`} aria-valuenow={Math.floor(100*done/group.lessons.length)} aria-valuemin={0} aria-valuemax={100}><div style={{width:`${100*done/group.lessons.length}%`}}/></div>
                              {group.lessons.map((item,index)=><button key={item.id} type="button" className={`recorded-lesson-item ${selected===item.id?"active":""} ${item.progress?.completed?"slr-done":""}`} aria-current={selected===item.id?"true":undefined} disabled={Boolean(group.state?.locked)} onClick={()=>chooseLesson(item.id)}>
                                <span className="recorded-lesson-number">{item.progress?.completed?"✓":index+1}</span>
                                <span className="recorded-lesson-copy"><strong>{item.title}</strong><span>{item.video_provider==="drive"?(item.progress?.completed?"Completed (self-reported)":"Manual confirmation"):item.progress?.completed?"Completed":`${item.progress?.watched_percent||0}% watched`}</span></span>
                                <span className="recorded-lesson-arrow">{group.state?.locked?<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>:<StudentIcon name={item.progress?.completed?"attendance":"arrow"} size={15}/>}</span>
                              </button>)}
                            </div>
                          </section>;
                        })
                      )}
                    </div>
                  </aside>
                  <div className="slr-resources">
                    <div className="slr-resources-title"><StudentIcon name="documents" size={20}/><div><h2>Learning Resources &amp; Assessments</h2><p>Study materials, module quizzes and the final examination.</p></div></div>
                                      {currentGroup && currentGroup.id !== 0 && !currentGroup.state?.locked && <ModuleMaterials key={`materials-${courseId}-${currentGroup.id}`} courseId={courseId} studentModuleId={currentGroup.id}/>}
                  {currentGroup && currentGroup.id !== 0 && !currentGroup.state?.locked && <StudentModuleQuiz key={`${courseId}-${currentGroup.id}`} courseId={courseId} moduleId={currentGroup.id} completedLessons={currentGroup.lessons.filter(item => item.progress?.completed).length} onModuleStates={updateModuleStates}/>}
                  <StudentModuleQuiz key={`final-exam-${courseId}`} courseId={courseId} completedLessons={completedLessons} completionKey={(course.module_states || []).map(state => `${state.module_id}:${state.status}:${state.quiz_passed}`).join("|")} onModuleStates={updateModuleStates} finalExam/>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
