"use client";
import { useEffect, useState } from "react";
const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL;

export function courseThumbnailSrc(value?: string | null) {
  if (!value) return "";
  if (value.startsWith("https://")) return value;
  if (!value.startsWith("/media/")) return "";
  try { return API_BASE && /^https?:\/\//.test(API_BASE) ? new URL(value, API_BASE).href : value; }
  catch { return value; }
}

export default function CourseThumbnailUpload({file, onChange, currentUrl, disabled=false}: {file:File|null; onChange:(file:File|null)=>void; currentUrl?:string; disabled?:boolean}) {
  const [preview,setPreview]=useState("");
  const [issue,setIssue]=useState("");
  useEffect(()=>{
    if(!file){setPreview("");return;}
    const url=URL.createObjectURL(file);setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  const src=preview||courseThumbnailSrc(currentUrl);
  return <div className="course-thumbnail-upload">
    <label htmlFor="course-thumbnail-image" className="form-label">Course Thumbnail</label>
    <div className="course-thumbnail-box">
      {src?<img key={src} src={src} alt="Course thumbnail preview" referrerPolicy="no-referrer" onError={event=>{event.currentTarget.style.display="none";}}/>:<div className="course-thumbnail-placeholder" aria-hidden="true">Image preview</div>}
      <div className="course-thumbnail-controls">
        <input id="course-thumbnail-image" name="thumbnail_image" type="file" className="form-control" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" disabled={disabled} aria-describedby="course-thumbnail-help" onChange={event=>{
          const next=event.target.files?.[0]||null;setIssue("");
          if(next && (next.size>5*1024*1024 || !/\.(jpe?g|png|webp)$/i.test(next.name))){event.target.value="";onChange(null);setIssue("Choose a JPG, PNG or WebP image up to 5 MB.");return;}
          onChange(next);
        }}/>
        <small id="course-thumbnail-help" className="text-muted">JPG, PNG or WebP · up to 5 MB. Recommended 16:9.</small>
        {issue&&<div className="text-danger small" role="alert">{issue}</div>}
      </div>
    </div>
  </div>;
}

export function CatalogThumbnail({url, overlay=false}:{url?:string;overlay?:boolean}) {
  const src=courseThumbnailSrc(url);
  const [failed,setFailed]=useState("");
  if(!src||failed===src)return null;
  return <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(src)} style={overlay?{position:"absolute",inset:0,width:"100%",height:"100%",objectFit:"cover"}:{display:"block",width:"100%",aspectRatio:"16 / 9",objectFit:"cover",borderRadius:"12px 12px 0 0"}}/>;
}
