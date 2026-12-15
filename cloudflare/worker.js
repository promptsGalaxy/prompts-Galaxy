// Deploy this ES module to the mvr-media-upload Worker.
// Bind MEDIA_BUCKET and set WORKER_UPLOAD_SECRET as a Cloudflare secret.
const ORIGINS = new Set(["https://mvrprompts.com","https://www.mvrprompts.com","http://localhost:5173"]);
const MAX_BYTES = 90_000_000;
const MIME = {
  images: {"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif","image/avif":"avif"},
  videos: {"video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov"},
  audio: {"audio/mpeg":"mp3","audio/mp4":"m4a","audio/wav":"wav","audio/x-wav":"wav","audio/ogg":"ogg","audio/webm":"webm","audio/aac":"aac","audio/flac":"flac"}
};
const encoder=new TextEncoder();
export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    const origin=request.headers.get("Origin");
    const headers={"Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"};
    if(ORIGINS.has(origin))headers["Access-Control-Allow-Origin"]=origin;
    const reply=(data,status=200)=>Response.json(data,{status,headers});
    const ready=typeof env.WORKER_UPLOAD_SECRET==="string"&&/^[a-f0-9]{64}$/i.test(env.WORKER_UPLOAD_SECRET)&&Boolean(env.MEDIA_BUCKET);
    if(request.method==="GET"&&url.pathname==="/health")return reply({service:"mvr-media-upload",ready},ready?200:503);
    if(!ORIGINS.has(origin))return reply({message:"Origin not allowed"},403);
    if(request.method==="OPTIONS"){
      if(!url.pathname.startsWith("/upload/"))return reply({message:"Not found"},404);
      return new Response(null,{status:204,headers:{...headers,"Access-Control-Allow-Methods":"PUT, OPTIONS","Access-Control-Allow-Headers":"Content-Type, X-Upload-Token","Access-Control-Max-Age":"600"}});
    }
    if(request.method!=="PUT")return reply({message:"Method not allowed"},405);
    if(!ready)return reply({message:"Worker secret or R2 binding missing"},503);
    const match=/^\/upload\/((images|videos|audio)\/[0-9]{13}-[a-f0-9-]{36}\.([a-z0-9]{2,5}))$/.exec(url.pathname);
    if(!match)return reply({message:"Invalid object key"},400);
    const [,key,folder,ext]=match;
    const mime=(request.headers.get("Content-Type")||"").trim().toLowerCase();
    if(!Object.hasOwn(MIME[folder],mime)||MIME[folder][mime]!==ext)return reply({message:"Unsupported content type"},415);
    const token=/^(\d{10})\.(\d{1,8})\.([a-f0-9]{64})$/.exec(request.headers.get("X-Upload-Token")||"");
    if(!token)return reply({message:"Upload token required"},401);
    const expires=Number(token[1]),size=Number(token[2]),now=Math.floor(Date.now()/1000);
    if(expires<now||expires>now+900||size<1||size>MAX_BYTES)return reply({message:"Invalid or expired upload token"},401);
    const signingKey=await crypto.subtle.importKey("raw",encoder.encode(env.WORKER_UPLOAD_SECRET),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
    const signature=Uint8Array.from(token[3].match(/../g),v=>parseInt(v,16));
    if(!await crypto.subtle.verify("HMAC",signingKey,signature,encoder.encode(JSON.stringify([key,mime,size,expires]))))return reply({message:"Invalid upload token"},401);
    if(request.headers.get("Content-Encoding")||!request.body||request.headers.get("Content-Length")!==String(size))return reply({message:"File size mismatch or missing Content-Length"},400);
    try {
      const object=await env.MEDIA_BUCKET.put(key,request.body,{
        onlyIf:new Headers({"If-None-Match":"*"}),
        httpMetadata:{contentType:mime,cacheControl:"public, max-age=31536000, immutable"}
      });
      if(!object)return reply({message:"Upload token already used"},409);
      if(object.size!==size)return reply({message:"Uploaded size mismatch"},502);
      return reply({key,size:object.size},201);
    } catch {
      console.error("R2 binding upload failed");
      return reply({message:"R2 binding upload failed"},502);
    }
  }
};
