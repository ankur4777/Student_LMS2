"use client";
import {useEffect,useRef,useState} from "react";
import type {VideoProvider} from "@/utils/videoPlayback";

export type VideoSample={duration_seconds:number;position_seconds:number;watched_ranges:number[][]};
type YtPlayer={getCurrentTime:()=>number;getDuration:()=>number;getPlayerState:()=>number;getPlaybackRate:()=>number;seekTo:(seconds:number,allowSeekAhead:boolean)=>void;destroy:()=>void};
type YtApi={Player:new (node:HTMLElement,options:{videoId:string;width:string;height:string;playerVars:Record<string,string|number>;events:{onReady:(e:{target:YtPlayer})=>void;onStateChange:(e:{data:number;target:YtPlayer})=>void;onError:()=>void}})=>YtPlayer};
type YtWindow=Window&{YT?:YtApi};
let apiPromise:Promise<YtApi>|null=null;
function youtubeApi():Promise<YtApi>{
  const w=window as YtWindow;
  if(w.YT?.Player)return Promise.resolve(w.YT);
  if(apiPromise)return apiPromise;
  apiPromise=new Promise<YtApi>((resolve,reject)=>{
    let script=document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]');
    if(!script){script=document.createElement("script");script.src="https://www.youtube.com/iframe_api";script.async=true;document.head.appendChild(script);}
    const started=Date.now();
    const timer=window.setInterval(()=>{
      if(w.YT?.Player){window.clearInterval(timer);resolve(w.YT);}
      else if(Date.now()-started>15000){window.clearInterval(timer);reject(new Error("YouTube player could not load. Check your connection or browser settings."));}
    },100);
  }).catch(error=>{apiPromise=null;throw error;});
  return apiPromise;
}
function YoutubeTracked({url,title,resume,onSample}:{url:string;title:string;resume:number;onSample:(sample:VideoSample)=>void}){
  const host=useRef<HTMLDivElement>(null);
  const [error,setError]=useState("");
  const [ready,setReady]=useState(false);
  // Resume is a snapshot for this mounted lesson, not a seek on each progress save.
  const resumeRef=useRef(resume);
  const sampleRef=useRef(onSample);
  useEffect(()=>{sampleRef.current=onSample;},[onSample]);
  useEffect(()=>{
    let disposed=false,player:YtPlayer|null=null,timer:number|undefined;
    let previous:number|null=null,lastTick=0,lastFlush=Date.now(),playing=false,resumeApplied=false;
    let ranges:number[][]=[];
    const flush=()=>{
      if(!player||!ranges.length)return;
      try{
        const duration=player.getDuration(),position=player.getCurrentTime();
        if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(position))return;
        const valid=ranges.map(([a,b])=>[Math.max(0,a),Math.min(duration,b)]).filter(([a,b])=>b>a);
        if(valid.length)sampleRef.current({duration_seconds:duration,position_seconds:Math.max(0,Math.min(position,duration)),watched_ranges:valid});
        ranges=[];lastFlush=Date.now();
      }catch{/* Provider may already be closed. */}
    };
    const tick=()=>{
      if(!player||!playing)return;
      try{
        const now=performance.now(),position=player.getCurrentTime(),rate=player.getPlaybackRate()||1;
        if(!Number.isFinite(position)){previous=null;return;}
        if(previous!==null){
          const elapsed=(now-lastTick)/1000;
          const delta=position-previous;
          // Only count continuous playback, never a seek or time in a stalled/background timer.
          if(elapsed>0&&elapsed<2.5&&delta>0&&delta<=elapsed*Math.max(1,rate)+0.65){
            const last=ranges[ranges.length-1];
            if(last&&Math.abs(last[1]-previous)<0.05)last[1]=position;
            else ranges.push([previous,position]);
          }
        }
        previous=position;lastTick=now;
        if(Date.now()-lastFlush>=10000||ranges.length>=100)flush();
      }catch{previous=null;}
    };
    const hide=()=>{tick();flush();};
    window.addEventListener("pagehide",hide);
    youtubeApi().then(api=>{
      if(disposed||!host.current)return;
      const node=document.createElement("div");
      host.current.replaceChildren(node);
      player=new api.Player(node,{
        videoId:new URL(url).pathname.split("/").pop()!,
        width:"100%",height:"100%",playerVars:{playsinline:1,origin:window.location.origin,rel:0},
        events:{
          onReady:({target})=>{if(disposed)return;player=target;const duration=target.getDuration();if(resumeRef.current>0&&resumeRef.current<duration){target.seekTo(resumeRef.current,true);resumeApplied=true;}setReady(true);},
          onStateChange:({data,target})=>{if(disposed)return;player=target;if(playing){tick();flush();}playing=data===1;previous=null;if(playing){try{if(!resumeApplied&&resumeRef.current>0&&resumeRef.current<target.getDuration()){resumeApplied=true;target.seekTo(resumeRef.current,true);previous=null;}else{previous=target.getCurrentTime();lastTick=performance.now();}}catch{previous=null;}}},
          onError:()=>{if(!disposed){playing=false;flush();setError("This YouTube video is unavailable or does not allow embedding.");}},
        },
      });
      timer=window.setInterval(tick,500);
    }).catch(err=>{if(!disposed)setError(err instanceof Error?err.message:"Unable to load YouTube.");});
    return()=>{hide();disposed=true;window.removeEventListener("pagehide",hide);if(timer!==undefined)window.clearInterval(timer);try{player?.destroy();}catch{}host.current?.replaceChildren();};
  },[url]);
  return <div style={{width:"100%",aspectRatio:"16 / 9",position:"relative",background:"#000"}} aria-label={title}>
    <div ref={host} style={{width:"100%",height:"100%"}}/>
    {!ready&&!error&&<div role="status" style={{position:"absolute",inset:0,display:"grid",placeItems:"center",color:"white",pointerEvents:"none"}}>Loading YouTube player...</div>}
    {error&&<div role="alert" className="alert alert-warning" style={{position:"absolute",inset:"auto 8px 8px"}}>{error}</div>}
  </div>;
}
export default function ExternalVideoPlayer({provider,url,title,resume=0,onSample}:{provider:VideoProvider;url:string;title:string;resume?:number;onSample?:(sample:VideoSample)=>void}){
  if(provider==="youtube"&&onSample)return <YoutubeTracked key={url} url={url} title={title} resume={resume} onSample={onSample}/>;
  return <div style={{width:"100%",aspectRatio:"16 / 9",background:"#000"}}>
    <iframe src={url} title={title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" style={{display:"block",border:0,width:"100%",height:"100%"}}/>
  </div>;
}
