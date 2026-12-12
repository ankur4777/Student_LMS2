"use client";
import {useState} from "react";
export default function VideoSourceInput({id,file,url,onChange,required=false,disabled=false,maxFileSize}:{id:string;file:File|null;url:string;onChange:(file:File|null,url:string)=>void;required?:boolean;disabled?:boolean;maxFileSize?:string}) {
  const [mode,setMode]=useState<"file"|"link">(url?"link":"file");
  return <fieldset className="border rounded-3 p-3" disabled={disabled}>
    <legend className="form-label float-none w-auto px-1 mb-2">Video Source {required?"*":""}</legend>
    <div className="d-flex flex-wrap gap-2 mb-3" aria-label="Video source">
      <button type="button" className={`btn btn-sm ${mode==="file"?"btn-primary":"btn-outline-primary"}`} aria-pressed={mode==="file"} onClick={()=>{if(mode!=="file"){setMode("file");onChange(null,"");}}}>Upload Video File</button>
      <button type="button" className={`btn btn-sm ${mode==="link"?"btn-primary":"btn-outline-primary"}`} aria-pressed={mode==="link"} onClick={()=>{if(mode!=="link"){setMode("link");onChange(null,"");}}}>Add Video Link</button>
    </div>
    {mode==="file" ? <><label className="form-label" htmlFor={id+"-file"}>Video File</label><input id={id+"-file"} name="video" type="file" accept=".mp4,.webm,.mov" className="form-control" required={required} onChange={e=>onChange(e.target.files?.[0]||null,"")}/><small className="form-text">MP4, WEBM or MOV.{maxFileSize?" Maximum "+maxFileSize+".":""}{file?" Selected: "+file.name:""}</small></> : <><label className="form-label" htmlFor={id+"-url"}>Video Link (HTTPS)</label><input id={id+"-url"} name="video_url" type="url" maxLength={2000} className="form-control" placeholder="Paste YouTube, Google Drive or direct video URL" value={url} required={required} onChange={e=>onChange(null,e.target.value)}/><small className="form-text">Supports YouTube videos (public or unlisted, embedding enabled), Google Drive video file links (viewer access required), and direct MP4, WEBM or MOV links. External links can be copied by viewers. Google Drive course lessons use manual watch confirmation.</small></>}
    {!required&&<small className="form-text d-block">Leave empty to retain the current video.</small>}
  </fieldset>;
}
