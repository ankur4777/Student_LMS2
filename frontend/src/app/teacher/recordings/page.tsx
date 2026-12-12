"use client";
import VideoSourceInput from "@/components/recorded/VideoSourceInput";

import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";
import Link from "next/link";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import TeacherSidebar from "@/components/teacher/TeacherSidebar";
import TeacherTopbar from "@/components/teacher/TeacherTopbar";
import "../dashboard/dashboard.css";
import "./recordings-refresh.css";

interface EligibleClass {
  id: number;
  title: string;
  class_date: string;
  subject_name: string;
  section_name: string;
}

interface Recording {
  video_source?:"file"|"link";
  id: number;
  public_id: string;
  title: string;
  live_class: string;
  subject: string;
  section: string;
  class_date: string;
  is_available: boolean;
  uploaded_at: string;
}

interface TeacherUser {
  username?: string;
  name?: string;
  organization?: string;
}

export default function TeacherRecordingsPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();

  const [teacher, setTeacher] = useState<TeacherUser>({});
  const [eligibleClasses, setEligibleClasses] = useState<EligibleClass[]>([]);
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [recordingSearch, setRecordingSearch] = useState("");

  const [selectedClass, setSelectedClass] = useState("");
  const [title, setTitle] = useState("");
  const [video, setVideo] = useState<File | null>(null);
  const [videoUrl,setVideoUrl]=useState("");
  const [videoInputKey,setVideoInputKey]=useState(0);

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [replaceVideo, setReplaceVideo] = useState<File | null>(null);
  const [replaceVideoUrl,setReplaceVideoUrl]=useState("");

  const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

  useEffect(() => {
    const token = localStorage.getItem("teacher_access_token");
    const savedTeacher = localStorage.getItem("teacher_user");

    if (!token) {
      router.replace("/teacher/login");
      return;
    }

    if (savedTeacher) {
      try {
        setTeacher(JSON.parse(savedTeacher));
      } catch {
        // Ignore invalid stored data
      }
    }

    loadData(token);
  }, [router]);

  const loadData = async (token: string) => {
    try {
      setLoading(true);
      setError("");

      const [eligibleResponse, recordingsResponse] = await Promise.all([
        feedbackFetch(
          `${API_BASE}/api/live-classes/teacher/recordings/eligible-classes/`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }, feedbackFormRef.current
        ),

        feedbackFetch(
          `${API_BASE}/api/live-classes/teacher/recordings/`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }, feedbackFormRef.current
        ),
      ]);

      if (
        eligibleResponse.status === 401 ||
        recordingsResponse.status === 401
      ) {
        localStorage.removeItem("teacher_access_token");
        localStorage.removeItem("teacher_refresh_token");
        localStorage.removeItem("teacher_user");

        router.replace("/teacher/login");
        return;
      }

      const eligibleData = await eligibleResponse.json();
      const recordingsData = await recordingsResponse.json();

      if (!eligibleResponse.ok) {
        throw new Error(
          eligibleData.detail || "Unable to load eligible classes."
        );
      }

      if (!recordingsResponse.ok) {
        throw new Error(
          recordingsData.detail || "Unable to load recordings."
        );
      }

      setEligibleClasses(eligibleData);
      setRecordings(recordingsData);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load recording data."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();

    const token = localStorage.getItem("teacher_access_token");

    if (!token) {
      router.replace("/teacher/login");
      return;
    }

    if (!selectedClass || !title.trim() || (!video && !videoUrl.trim())) {
      setError(
        "Please select a class, enter a title, and upload a video or enter its link."
      );
      return;
    }

    if (video && video.size > 500 * 1024 * 1024) { setError("Video must be 500 MB or smaller."); return; }
    try {
      setUploading(true);
      setError("");
      setMessage("");

      const formData = new FormData();

      formData.append("live_class", selectedClass);
      formData.append("title", title.trim());
      if (video) formData.append("video", video);
      else formData.append("video_url",videoUrl.trim());

      const response = await feedbackFetch(
        `${API_BASE}/api/live-classes/teacher/recordings/upload/`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        }, feedbackFormRef.current
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.detail ||
            result.video?.[0] || result.video_url?.[0] ||
            result.live_class?.[0] ||
            "Recording upload failed."
        );
      }

      setMessage("Recording uploaded successfully.");

      setSelectedClass("");
      setTitle("");
      setVideo(null);setVideoUrl("");setVideoInputKey(value=>value+1);

      const input = document.getElementById(
        "recording-video"
      ) as HTMLInputElement | null;

      if (input) {
        input.value = "";
      }

      await loadData(token);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Recording upload failed."
      );
    } finally {
      setUploading(false);
    }
  };

  const startEditing = (recording: Recording) => {
    setEditingId(recording.public_id);
    setEditTitle(recording.title);
    setReplaceVideo(null);
    setReplaceVideoUrl("");
    setMessage("");
    setError("");
  };

  const cancelEditing = () => {
  setEditingId(null);
  setEditTitle("");
  setReplaceVideo(null);setReplaceVideoUrl("");
};

  const updateRecording = async (
    publicId: string,
    payload: {
      title?: string;
      is_available?: boolean;
    }
  ) => {
    const token = localStorage.getItem("teacher_access_token");

    if (!token) {
      router.replace("/teacher/login");
      return;
    }

    try {
      setSavingId(publicId);
      setMessage("");
      setError("");

      const response = await feedbackFetch(
        `${API_BASE}/api/live-classes/teacher/recordings/${publicId}/`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }, feedbackFormRef.current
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
          result.detail ||
            result.title?.[0] ||
            "Unable to update recording."
        );
      }

      setMessage("Recording updated successfully.");

      setEditingId(null);
      setEditTitle("");

      await loadData(token);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update recording."
      );
    } finally {
      setSavingId(null);
    }
  };

  const saveRecordingChanges = async (publicId: string) => {
  const token = localStorage.getItem("teacher_access_token");

  if (!token) {
    router.replace("/teacher/login");
    return;
  }

  if (!editTitle.trim()) {
    setError("Recording title is required.");
    return;
  }

  if (replaceVideo && replaceVideo.size > 500 * 1024 * 1024) { setError("Video must be 500 MB or smaller."); return; }
  try {
    setSavingId(publicId);
    setMessage("");
    setError("");

    const formData = new FormData();

    formData.append("title", editTitle.trim());

    if (replaceVideo) {
      formData.append("video", replaceVideo);
    } else if (replaceVideoUrl.trim()) formData.append("video_url",replaceVideoUrl.trim());

    const response = await feedbackFetch(
      `${API_BASE}/api/live-classes/teacher/recordings/${publicId}/`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      }, feedbackFormRef.current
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
        result.detail ||
          result.title?.[0] ||
          result.video?.[0] || result.video_url?.[0] ||
          "Unable to update recording."
      );
    }

    setMessage(
      (replaceVideo || replaceVideoUrl.trim())
        ? "Recording and video updated successfully."
        : "Recording updated successfully."
    );

    setEditingId(null);
    setEditTitle("");
    setReplaceVideo(null);setReplaceVideoUrl("");

    await loadData(token);
  } catch (err) {
    setError(
      err instanceof Error
        ? err.message
        : "Unable to update recording."
    );
  } finally {
    setSavingId(null);
  }
};

  const deleteRecording = async (recording: Recording) => {
    if (deletingId || savingId || !window.confirm(`Delete "${recording.title}"? This cannot be undone. Recordings with purchase or student access history cannot be deleted.`)) return;
    const token = localStorage.getItem("teacher_access_token");
    if (!token) { router.replace("/teacher/login"); return; }
    setDeletingId(recording.public_id); setMessage(""); setError("");
    try {
      const response = await feedbackFetch(`${API_BASE}/api/live-classes/teacher/recordings/${recording.public_id}/`, {method:"DELETE",headers:{Authorization:`Bearer ${token}`}});
      if (response.status===401) { router.replace("/teacher/login"); return; }
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || "Unable to delete recording.");
      if (editingId===recording.public_id) cancelEditing();
      setMessage("Recording deleted successfully.");
      await loadData(token);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to delete recording."); }
    finally { setDeletingId(null); }
  };

  const query = recordingSearch.trim().toLowerCase();
  const visibleRecordings = recordings.filter(recording =>
    [recording.title, recording.live_class, recording.subject, recording.section, recording.class_date]
      .some(value => (value || "").toLowerCase().includes(query))
  );

  return (
    <div className="teacher-dashboard">
      <TeacherSidebar />

      <main className="teacher-dashboard-main">
        <TeacherTopbar
          name={teacher.name || teacher.username || "Teacher"}
          organization={teacher.organization || ""}
        />

        <div className="teacher-dashboard-content">
          <div className="container-fluid">

            <div className="mb-4">
              <h2 className="fw-bold mb-1">
                Recordings
              </h2>

              <p className="text-muted mb-0">
                Upload and manage completed class recordings.
              </p>
            </div>

            {message && (
              <div className="alert alert-success">
                {message}
              </div>
            )}

            {error && (
              <div className="alert alert-danger">
                {error}
              </div>
            )}

            {/* UPLOAD RECORDING */}
            <div className="card border-0 shadow-sm mb-4">
              <div className="card-body p-4">

                <h5 className="fw-bold mb-4">
                  Upload Recording
                </h5>

                {!loading && eligibleClasses.length === 0 && <div className="alert alert-info">No completed classes are eligible for upload. Complete an assigned live class first. <Link href="/teacher/classes">My Classes</Link></div>}
                <form ref={feedbackFormRef} onSubmit={handleUpload}>
                  <fieldset disabled={loading || uploading || eligibleClasses.length === 0}>
                  <div className="row g-3">

                    <div className="col-lg-4">
                      <label className="form-label">
                        Completed Class *
                      </label>

                      <select
                        className="form-select"
                        value={selectedClass}
                        required
                        onChange={(e) =>
                          setSelectedClass(e.target.value)
                        }
                      >
                        <option value="">
                          Select Class
                        </option>

                        {eligibleClasses.map((liveClass) => (
                          <option
                            key={liveClass.id}
                            value={liveClass.id}
                          >
                            {liveClass.title} -{" "}
                            {liveClass.class_date}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-lg-4">
                      <label className="form-label">
                        Recording Title *
                      </label>

                      <input
                        type="text"
                        className="form-control"
                        value={title}
                        required
                        placeholder="Enter recording title"
                        onChange={(e) =>
                          setTitle(e.target.value)
                        }
                      />
                    </div>

                    <div className="col-12"><VideoSourceInput key={videoInputKey} id="recording-video-source" file={video} url={videoUrl} onChange={(file,url)=>{setVideo(file);setVideoUrl(url);}} required disabled={uploading} maxFileSize="500 MB"/>
                    </div>

                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary mt-4"
                    disabled={uploading || loading || eligibleClasses.length === 0}
                    title={eligibleClasses.length === 0 ? "Complete an assigned class before uploading a recording." : uploading ? "Upload in progress" : undefined}
                  >
                    {uploading
                      ? "Uploading..."
                      : "Upload Recording"}
                  </button>
                  </fieldset>
                </form>

              </div>
            </div>

            {/* MY RECORDINGS */}
            <section className="tr-recordings-panel" aria-labelledby="tr-recordings-heading">
              <div className="tr-recordings-header">
                <div className="tr-heading-group">
                  <span className="tr-heading-icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="13" height="14" rx="2"/><path d="m16 10 5-3v10l-5-3"/></svg>
                  </span>
                  <div>
                    <div className="tr-title-row"><h5 id="tr-recordings-heading">My Recordings</h5><span className="tr-count">{recordings.length} total</span></div>
                    <p>Manage your uploaded class videos and links.</p>
                  </div>
                </div>
                <div className="tr-search">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>
                  <input id="tr-recording-search" type="search" className="form-control" aria-label="Search recordings" placeholder="Search recordings..." value={recordingSearch} disabled={loading || editingId !== null || savingId !== null} onChange={e=>setRecordingSearch(e.target.value)}/>
                </div>
              </div>
              {loading ? (
                <div className="tr-empty" role="status">Loading recordings...</div>
              ) : recordings.length === 0 ? (
                <div className="tr-empty">
                  <span className="tr-empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/></svg></span>
                  <h6>No recordings uploaded yet</h6><p>Upload a completed class recording to get started.</p>
                </div>
              ) : visibleRecordings.length === 0 ? (
                <div className="tr-empty"><h6>No matching recordings</h6><p>Try another title, subject, section or date.</p><button type="button" className="btn btn-outline-primary btn-sm" onClick={()=>setRecordingSearch("")}>Clear search</button></div>
              ) : (
                <div className="tr-recording-list">
                  <div className="tr-list-head tr-recording-grid" aria-hidden="true"><span>Recording</span><span>Subject / Section</span><span>Class Date</span><span>Status</span><span>Action</span></div>
                  {visibleRecordings.map(recording=>(
                    <article key={recording.public_id} className={"tr-recording-item"+(editingId===recording.public_id?" is-editing":"")}>
                      <div className="tr-recording-grid tr-recording-row">
                        <div className="tr-recording-name">
                          <span className="tr-video-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3z"/></svg></span>
                          <div className="tr-name-text"><h6>{recording.title}</h6><p>{recording.live_class}</p>{recording.video_source&&<span className="tr-source">{recording.video_source==="link"?"Video link":"Uploaded file"}</span>}</div>
                        </div>
                        <div className="tr-recording-detail"><span className="tr-mobile-label">Subject / Section</span><strong>{recording.subject || "—"}</strong><small>{recording.section ? "Section "+recording.section : "—"}</small></div>
                        <div className="tr-recording-detail"><span className="tr-mobile-label">Class date</span><strong>{recording.class_date || "—"}</strong></div>
                        <div className="tr-recording-detail"><span className="tr-mobile-label">Status</span><span className={"tr-status "+(recording.is_available?"is-available":"is-unavailable")}><span aria-hidden="true"/>{recording.is_available?"Available":"Unavailable"}</span></div>
                        <div className="tr-recording-action">
                          <button type="button" className="btn btn-outline-primary btn-sm tr-edit-button" disabled={savingId!==null||deletingId!==null} aria-expanded={editingId===recording.public_id} onClick={()=>editingId===recording.public_id?cancelEditing():startEditing(recording)}>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5 4 4M4 20l4-.8L20 7l-4-4L4.8 15z"/></svg>
                            {editingId===recording.public_id?"Close":"Edit"}
                          </button>
                          <button type="button" className="btn btn-outline-danger btn-sm tr-delete-button" disabled={savingId!==null||deletingId!==null} onClick={()=>void deleteRecording(recording)} aria-label={`Delete ${recording.title}`}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V3h8v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>{deletingId===recording.public_id?"Deleting...":"Delete"}</button>
                        </div>
                      </div>
                      {editingId===recording.public_id&&(
                        <div className="tr-edit-panel">
                          <div className="tr-edit-heading"><h6>Edit recording</h6><p>Update the title or replace the video. Leave the video source empty to keep the current video.</p></div>
                          {error&&<div className="alert alert-danger" role="alert">{error}</div>}
                          <fieldset disabled={savingId!==null||deletingId!==null}>
                            <div className="tr-edit-fields">
                              <div><label htmlFor="tr-edit-title" className="form-label">Recording title *</label><input id="tr-edit-title" type="text" className="form-control" value={editTitle} onChange={e=>setEditTitle(e.target.value)} required/></div>
                              <VideoSourceInput key={editingId} id="replace-recording-video" file={replaceVideo} url={replaceVideoUrl} onChange={(file,url)=>{setReplaceVideo(file);setReplaceVideoUrl(url);}} maxFileSize="500 MB" disabled={savingId!==null}/>
                            </div>
                            <div className="tr-edit-actions">
                              <button type="button" className="btn btn-outline-secondary btn-sm" onClick={cancelEditing}>Cancel</button>
                              <button type="button" className="btn btn-primary btn-sm" disabled={savingId!==null||!editTitle.trim()} onClick={()=>saveRecordingChanges(recording.public_id)}>{savingId===recording.public_id?"Saving...":"Save Changes"}</button>
                            </div>
                          </fieldset>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>

          </div>
        </div>
      </main>
    </div>
  );
}