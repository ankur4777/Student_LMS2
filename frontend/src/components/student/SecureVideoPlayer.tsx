"use client";
import {resolveVideoPlayback, type VideoProvider} from "@/utils/videoPlayback";
import ExternalVideoPlayer from "@/components/recorded/ExternalVideoPlayer";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

interface SecureVideoPlayerProps {
  playbackUrl: string;
  title: string;
  onClose: () => void;
}

export default function SecureVideoPlayer({
  playbackUrl,
  title,
  onClose,
}: SecureVideoPlayerProps) {
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [provider,setProvider]=useState<VideoProvider>("file");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);

    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    let objectUrl: string | null = null;
    let active=true;
    setVideoUrl(null);setError("");setLoading(true);

    async function loadVideo() {
      const token = localStorage.getItem("student_access_token");

      if (!token) {
        setError("Authentication required.");
        setLoading(false);
        return;
      }

      try {
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_API_BASE_URL}${playbackUrl}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (!response.ok) {
          setError(
            "You are not authorized to watch this recording."
          );
          return;
        }

        const playback=await resolveVideoPlayback(response);
        if(!active){if(playback.objectUrl) URL.revokeObjectURL(playback.objectUrl);return;}
        objectUrl=playback.objectUrl;
        setProvider(playback.provider);
        setVideoUrl(playback.url);
      } catch {
        setError("Unable to load recording.");
      } finally {
        setLoading(false);
      }
    }

    loadVideo();

    return () => {
      active=false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [playbackUrl]);

  if (!mounted) {
    return null;
  }

  return createPortal(
    <div
      className="video-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="video-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="video-modal-header">
          <h5>{title}</h5>

          <button
            type="button"
            className="video-modal-close"
            onClick={onClose}
            aria-label="Close video"
          >
            ×
          </button>
        </div>

        <div className="video-modal-body">

          {loading && (
            <div className="video-loading">
              <div className="spinner-border text-primary" />
              <span>Loading recording...</span>
            </div>
          )}

          {error && (
            <div className="alert alert-danger mb-0">
              {error}
            </div>
          )}

          {videoUrl && (
        (provider==="youtube"||provider==="drive") ? <ExternalVideoPlayer provider={provider} url={videoUrl} title={title}/> :             <video
              src={videoUrl}
              onError={()=>setError("Video unavailable. Check that the link is still accessible and the format is supported.")}
              controls
              autoPlay
              controlsList="nodownload"
              disablePictureInPicture
              className="secure-video"
            >
              Your browser does not support video playback.
            </video>
          )}

        </div>
      </div>
    </div>,
    document.body
  );
}