const express = require("express");
const { requireAdmin } = require("../auth");
const {r2Config,r2,PutObjectCommand,getSignedUrl}=require("../services/r2");
const router=express.Router();
router.post("/api/media/presign", requireAdmin, async (req, res) => {
  try {
    if (!r2Config.accountId || !r2Config.bucket || !r2Config.publicBaseUrl || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
      return res.status(503).json({ message: "Cloudflare R2 is not configured on the backend" });
    }
    const { fileName, contentType, size, folder } = req.body || {};
    const allowedFolders = ["images", "videos", "audio"];
    if (!allowedFolders.includes(folder)) return res.status(400).json({ message: "Invalid media folder" });
    if (typeof fileName !== "string" || !fileName.trim() || typeof contentType !== "string") {
      return res.status(400).json({ message: "File name and content type are required" });
    }
    const allowedType = Object.hasOwn(fallbackTypes[folder], contentType);
    if (!allowedType) return res.status(415).json({ message: "File type does not match the selected media category" });
    if (!Number.isSafeInteger(Number(size)) || Number(size) <= 0 || Number(size) > 500 * 1024 * 1024) {
      return res.status(413).json({ message: "File size must be between 1 byte and 500 MB" });
    }
    const extension = fallbackTypes[folder][contentType];
    const key = `${folder}/${Date.now()}-${require("crypto").randomUUID()}${extension ? "." + extension : ""}`;
    const command = new PutObjectCommand({ Bucket: r2Config.bucket, Key: key, ContentType: contentType, ContentLength: Number(size) });
    const uploadUrl = await getSignedUrl(r2, command, { expiresIn: 900, signableHeaders: new Set(["content-type", "content-length"]) });
    return res.json({ uploadUrl, publicUrl: `${r2Config.publicBaseUrl}/${key}`, key });
  } catch (err) {
    console.error("R2 presign failed", err.name);
    return res.status(500).json({ message: "Could not prepare media upload" });
  }
});

// Authenticated, bounded fallback when the browser cannot reach the R2 S3 endpoint.
// Keep large media on direct uploads to avoid exhausting the Render service.
const FALLBACK_LIMIT = 20 * 1024 * 1024;
const fallbackTypes = {
  images: {"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif","image/avif":"avif"},
  videos: {"video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov"},
  audio: {"audio/mpeg":"mp3","audio/mp4":"m4a","audio/wav":"wav","audio/x-wav":"wav","audio/ogg":"ogg","audio/webm":"webm","audio/aac":"aac","audio/flac":"flac"},
};
// Worker upload tickets: the browser never receives the permanent shared secret.
router.post("/api/media/worker-ticket", requireAdmin, (req,res)=>{
  res.set("Cache-Control","no-store");
  const secret=process.env.WORKER_UPLOAD_SECRET||"";
  let worker,publicBase;
  try {
    worker=new URL(process.env.WORKER_UPLOAD_URL||"");
    publicBase=new URL(r2Config.publicBaseUrl);
    if(!/^[a-f0-9]{64}$/i.test(secret)||[worker,publicBase].some(u=>u.protocol!=="https:"||u.username||u.password||u.search||u.hash||u.pathname!=="/"))throw Error("Invalid configuration");
  } catch {return res.status(503).json({message:"Configure Worker URL, shared secret and public media URL on Render"});}
  const {folder,contentType,size}=req.body||{};
  const mime=typeof contentType==="string"?contentType.trim().toLowerCase():"";
  if(typeof folder!=="string"||!Object.hasOwn(fallbackTypes,folder)||!Object.hasOwn(fallbackTypes[folder],mime))return res.status(415).json({message:"Unsupported media type"});
  if(!Number.isSafeInteger(size)||size<1||size>90000000)return res.status(413).json({message:"Worker upload supports files up to 90 MB"});
  const crypto=require("node:crypto");
  const key=folder+"/"+Date.now()+"-"+crypto.randomUUID()+"."+fallbackTypes[folder][mime];
  const expires=Math.floor(Date.now()/1000)+600;
  const signature=crypto.createHmac("sha256",secret).update(JSON.stringify([key,mime,size,expires])).digest("hex");
  return res.json({uploadUrl:worker.origin+"/upload/"+key,publicUrl:publicBase.origin+"/"+key,key,uploadToken:expires+"."+size+"."+signature,contentType:mime});
});

let fallbackActive = 0;
router.post("/api/media/upload-fallback", requireAdmin,
  (req, res, next) => {
    if (!r2Config.accountId || !r2Config.bucket || !r2Config.publicBaseUrl ||
      !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
      return res.status(503).json({message:"Cloudflare R2 is not configured on the backend"});
    }
    const folder = req.query.folder;
    const mime = (req.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (typeof folder !== "string" || !Object.hasOwn(fallbackTypes, folder) ||
      !Object.hasOwn(fallbackTypes[folder], mime)) {
      return res.status(415).json({message:"Unsupported media type for backend upload"});
    }
    if (Number(req.get("Content-Length")) > FALLBACK_LIMIT) {
      return res.status(413).json({message:"Backend upload limit is 20 MB"});
    }
    if (fallbackActive >= 2) return res.status(429).json({message:"Too many uploads. Try again shortly."});
    fallbackActive++;
    let released=false;
    const release=()=>{if(!released){released=true;fallbackActive--;}};
    res.once("finish",release);
    res.once("close",release);
    req.r2Fallback={folder,mime,extension:fallbackTypes[folder][mime]};
    next();
  },
  express.raw({type:()=>true,limit:FALLBACK_LIMIT,inflate:false}),
  async (req,res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) {
      return res.status(400).json({message:"Media file is empty or invalid"});
    }
    const {folder,mime,extension}=req.r2Fallback;
    const key=folder+"/"+Date.now()+"-"+require("node:crypto").randomUUID()+"."+extension;
    try {
      await r2.send(new PutObjectCommand({
        Bucket:r2Config.bucket,Key:key,Body:req.body,
        ContentType:mime,ContentLength:req.body.length,
      }), {abortSignal:AbortSignal.timeout(90000)});
      return res.status(201).json({publicUrl:r2Config.publicBaseUrl+"/"+key,key});
    } catch (error) {
      // Do not log raw SDK errors, headers, request URLs or credentials.
      const safeCode=value=>typeof value==="string"&&/^[A-Za-z0-9_-]{1,80}$/.test(value)?value:undefined;
      const chain=[error,error.cause,...(Array.isArray(error.errors)?error.errors.slice(0,4):[])].filter(Boolean);
      const codes=[...new Set(chain.flatMap(e=>[safeCode(e.name),safeCode(e.code),safeCode(e.Code),safeCode(e.errno),safeCode(e.syscall)]).filter(Boolean))];
      const status=error.$metadata?.httpStatusCode;
      // Classify message text without ever printing it, including for errors lacking a code.
      const messages=chain.map(e=>String(e.message||"")).join(" ");
      const hint=/getaddrinfo|ENOTFOUND|EAI_AGAIN/i.test(messages)?"DNS resolution":
        /certificate|TLS|SSL/i.test(messages)?"TLS connection":
        /socket hang up|ECONNRESET|network socket disconnected/i.test(messages)?"Connection reset":
        /timeout|timed out|abort/i.test(messages)?"Timeout":
        /credential|access key/i.test(messages)?"Credentials":
        /signature/i.test(messages)?"Signature":
        /access denied|forbidden/i.test(messages)?"Permissions":
        /bucket/i.test(messages)?"Bucket configuration":
        /invalid endpoint|invalid url|invalid hostname/i.test(messages)?"Endpoint configuration":"Unclassified";
      const diagnostic={codes,status:status||null,hint,attempts:error.$metadata?.attempts||null};
      console.error("R2 fallback upload failed",JSON.stringify(diagnostic));
      const detail=codes.join(", ")||"UploadError";
      return res.status(502).json({message:"Backend to R2 upload failed ("+detail+(status?", HTTP "+status:"")+"). "+hint+". Check Render logs."});
    }
  },
  (error,req,res,next)=>{
    if(error.type==="entity.too.large") return res.status(413).json({message:"Backend upload limit is 20 MB"});
    if(error.type==="encoding.unsupported") return res.status(415).json({message:"Unsupported upload encoding"});
    next(error);
  }
);
module.exports=router;
