/** Authenticated playback returns a private video file or an authorized external URL. */
export async function resolveVideoPlayback(response:Response):Promise<{url:string;objectUrl:string|null}> {
  if((response.headers.get("content-type")||"").includes("application/json")){
    const payload=await response.json();
    const url=new URL(payload.video_url);
    if(url.protocol!=="https:"||url.username||url.password)throw new Error("Invalid video link.");
    return {url:url.href,objectUrl:null};
  }
  const blob=await response.blob();
  const url=URL.createObjectURL(blob);
  return {url,objectUrl:url};
}
