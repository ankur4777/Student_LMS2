export type VideoProvider = "file" | "direct" | "youtube" | "drive";
export type VideoPlayback = {url:string;objectUrl:string|null;provider:VideoProvider;videoId?:string};

/** Authenticated playback returns a private file, direct media or a known provider embed. */
export async function resolveVideoPlayback(response:Response):Promise<VideoPlayback> {
  if((response.headers.get("content-type")||"").includes("application/json")){
    const payload=await response.json();
    const url=new URL(payload.video_url);
    if(url.protocol!=="https:"||url.username||url.password)throw new Error("Invalid video link.");
    if(payload.provider==="youtube"){
      if(url.origin!=="https://www.youtube.com"||!/^\/embed\/[A-Za-z0-9_-]{11}$/.test(url.pathname))throw new Error("Invalid YouTube video.");
      return {url:url.href,objectUrl:null,provider:"youtube",videoId:url.pathname.split("/").pop()};
    }
    if(payload.provider==="drive"){
      if(url.origin!=="https://drive.google.com"||!/^\/file\/d\/[A-Za-z0-9_-]{10,200}\/preview$/.test(url.pathname))throw new Error("Invalid Google Drive video.");
      return {url:url.href,objectUrl:null,provider:"drive"};
    }
    if(payload.provider && payload.provider!=="direct")throw new Error("Unsupported video provider.");
    return {url:url.href,objectUrl:null,provider:"direct"};
  }
  const blob=await response.blob();
  const url=URL.createObjectURL(blob);
  return {url,objectUrl:url,provider:"file"};
}
