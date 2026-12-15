/* Run manually from backend. No production startup hooks. */
require("dotenv").config();
const mongoose=require("mongoose");
const fs=require("node:fs");
const fsp=require("node:fs/promises");
const path=require("node:path");
const os=require("node:os");
const crypto=require("node:crypto");
const {Readable,Transform}=require("node:stream");
const {pipeline}=require("node:stream/promises");
const {S3Client,PutObjectCommand,HeadObjectCommand}=require("@aws-sdk/client-s3");
const Prompt=require("./Prompt"),Ad=require("./Ad"),Click=require("./Click");
const LIMIT_BYTES=500*1024*1024;
const extensions={
  "image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/avif":"avif","image/gif":"gif",
  "video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov",
  "audio/mpeg":"mp3","audio/mp4":"m4a","audio/wav":"wav","audio/x-wav":"wav","audio/ogg":"ogg","audio/webm":"webm","audio/aac":"aac","audio/flac":"flac","audio/x-flac":"flac"
};
const sha=()=>crypto.createHash("sha256");
function sourceUrl(value,kind,cloudName){
  if(typeof value!=="string")return null;
  let u;try{u=new URL(value);}catch{return null;}
  if(!["res.cloudinary.com","player.cloudinary.com"].includes(u.hostname))return null;
  if(u.protocol!=="https:"||u.username||u.password||u.port)throw Error("Unsupported Cloudinary URL");
  if(u.hostname==="player.cloudinary.com"){
    if(kind!=="video"||!/^\/embed\/?$/.test(u.pathname))throw Error("Unsupported player URL");
    const cloud=u.searchParams.get("cloud_name"),id=u.searchParams.get("public_id");
    if(!cloud||!/^[a-zA-Z0-9_-]+$/.test(cloud)||!id)throw Error("Missing player cloud name/public ID");
    if(cloudName&&cloud!==cloudName)throw Error("Cloudinary account mismatch");
    const parts=id.split("/");
    if(parts.some(p=>!p||p==="."||p===".."||p.includes("\\")))throw Error("Unsupported public ID");
    // Public IDs can contain dots. Keep the ID intact, append output format.
    return "https://res.cloudinary.com/"+cloud+"/video/upload/vc_h264,ac_aac/"+parts.map(encodeURIComponent).join("/")+".mp4";
  }
  const segments=u.pathname.split("/");
  const cloud=segments[1];
  if(!cloud||!/^[a-zA-Z0-9_-]+$/.test(cloud)||!["image","video","raw"].includes(segments[2])||segments[3]!=="upload"||!segments[4])throw Error("Unsupported or private Cloudinary asset");
  if(cloudName&&cloud!==cloudName)throw Error("Cloudinary account mismatch");
  u.hash="";
  // Keep existing direct delivery transformations and query string intact.
  return u.toString();
}
function kindOf(field,doc){return field==="audioUrls"?"audio":field==="videoUrls"?"video":field==="imageUrl"?"image":doc.mediaType;}
const specs=[
  {model:Prompt,fields:["mediaUrl","audioUrls","videoUrls"]},
  {model:Ad,fields:["imageUrl"]},
  {model:Click,fields:["mediaUrl"]}
];
function cloudCandidate(v){
  if(typeof v!=="string")return false;
  try{return ["res.cloudinary.com","player.cloudinary.com"].includes(new URL(v).hostname);}catch{return false;}
}
function cfg(){
  const {CLOUDFLARE_ACCOUNT_ID:account,R2_BUCKET_NAME:bucket,R2_ACCESS_KEY_ID:accessKeyId,R2_SECRET_ACCESS_KEY:secretAccessKey,R2_PUBLIC_BASE_URL:base,CLOUDINARY_CLOUD_NAME:cloud}=process.env;
  if(!account||!bucket||!accessKeyId||!secretAccessKey||!base||!cloud)throw Error("Set R2 credentials, R2_PUBLIC_BASE_URL and CLOUDINARY_CLOUD_NAME in backend/.env");
  const u=new URL(base);
  if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash||u.pathname!=="/")throw Error("R2_PUBLIC_BASE_URL must be an HTTPS public domain without a path");
  const r2=new S3Client({region:"auto",forcePathStyle:true,endpoint:"https://"+account+".r2.cloudflarestorage.com",credentials:{accessKeyId,secretAccessKey},maxAttempts:3,requestChecksumCalculation:"WHEN_REQUIRED",responseChecksumValidation:"WHEN_REQUIRED"});
  return {r2,bucket,base:u.origin,cloud};
}
function openJournal(filename){
  fs.mkdirSync(path.dirname(filename),{recursive:true});
  const fd=fs.openSync(filename,"ax",0o600);
  return {write(entry){fs.writeSync(fd,JSON.stringify(entry)+"\n");fs.fsyncSync(fd);},close(){fs.closeSync(fd);}};
}
async function transfer(url,kind,config){
  if(!["image","video","audio"].includes(kind))throw Error("Unknown media type");
  const dir=await fsp.mkdtemp(path.join(os.tmpdir(),"mvr-r2-"));
  const tmp=path.join(dir,"media");
  try{
    const response=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(15*60*1000)});
    if(!response.ok||!response.body)throw Error("Cloudinary download HTTP "+response.status);
    const mime=(response.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
    const ext=extensions[mime];
    if(!ext||!mime.startsWith(kind+"/")){await response.body.cancel();throw Error("Unexpected or unsupported media MIME: "+mime);}
    const expected=Number(response.headers.get("content-length")||0);
    if(expected>LIMIT_BYTES){await response.body.cancel();throw Error("Media exceeds 500 MB limit");}
    let count=0;const digest=sha();
    await pipeline(Readable.fromWeb(response.body),new Transform({transform(chunk,enc,cb){
      count+=chunk.length;if(count>LIMIT_BYTES)return cb(Error("Media exceeds 500 MB limit"));
      digest.update(chunk);cb(null,chunk);
    }}),fs.createWriteStream(tmp,{flags:"wx",mode:0o600}));
    if(!count||(!response.headers.get("content-encoding")&&expected&&expected!==count))throw Error("Incomplete source download");
    const hash=digest.digest("hex");
    const key="migrated/"+kind+"/"+hash+"."+ext;
    const params={Bucket:config.bucket,Key:key};
    let head;
    try{head=await config.r2.send(new HeadObjectCommand(params));}
    catch(e){if(e.$metadata?.httpStatusCode!==404&&e.name!=="NotFound"&&e.name!=="NoSuchKey")throw e;}
    if(head&&(Number(head.ContentLength)!==count||head.Metadata?.sha256!==hash||head.ContentType!==mime))throw Error("Existing R2 key metadata mismatch; refusing overwrite");
    if(!head){
      await config.r2.send(new PutObjectCommand({...params,Body:fs.createReadStream(tmp),ContentLength:count,ContentType:mime,CacheControl:"public, max-age=31536000, immutable",Metadata:{sha256:hash},IfNoneMatch:"*"}));
      head=await config.r2.send(new HeadObjectCommand(params));
    }
    if(Number(head.ContentLength)!==count||head.Metadata?.sha256!==hash||head.ContentType!==mime)throw Error("R2 object verification failed");
    // Verify actual public bytes before MongoDB points at the object.
    const publicUrl=config.base+"/"+key;
    const publicResponse=await fetch(publicUrl,{redirect:"error",signal:AbortSignal.timeout(15*60*1000)});
    if(!publicResponse.ok||!publicResponse.body)throw Error("Public R2 URL HTTP "+publicResponse.status);
    const publicMime=(publicResponse.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
    if(publicMime!==mime){await publicResponse.body.cancel();throw Error("Public R2 content type mismatch");}
    const check=sha();let bytes=0;
    for await(const chunk of Readable.fromWeb(publicResponse.body)){
      bytes+=chunk.length;if(bytes>count)throw Error("Public R2 size mismatch");check.update(chunk);
    }
    if(bytes!==count||check.digest("hex")!==hash)throw Error("Public R2 checksum mismatch");
    if(kind==="video"||kind==="audio"){
      const range=await fetch(publicUrl,{headers:{Range:"bytes=0-0"},redirect:"error",signal:AbortSignal.timeout(30000)});
      const status=range.status,contentRange=range.headers.get("content-range");
      await range.body?.cancel();
      if(status!==206||contentRange!=="bytes 0-0/"+count)throw Error("Public R2 URL does not support media range requests");
    }
    return publicUrl;
  }finally{await fsp.rm(dir,{recursive:true,force:true});}
}
async function migrate({apply,limit,config,journal}){
  const totals={documents:0,mediaLinks:0,updated:0,failed:0,conflicts:0};
  const cache=new Map();
  for(const {model,fields} of specs){
    const collection=model.collection;
    const cursor=collection.find({}, {projection:Object.fromEntries(["_id","mediaType",...fields].map(f=>[f,1]))});
    try{
      for await(const doc of cursor){
        const selected=fields.filter(f=>(Array.isArray(doc[f])?doc[f]:[doc[f]]).some(cloudCandidate));
        if(!selected.length)continue;
        if(totals.documents>=limit)return totals;
        totals.documents++;
        const before={},after={};
        try{
          for(const field of selected){
            const values=Array.isArray(doc[field])?doc[field]:[doc[field]];
            const migrated=[];
            for(const v of values){
              if(!cloudCandidate(v)){migrated.push(v);continue;}
              totals.mediaLinks++;
              const kind=kindOf(field,doc);
              if(!["image","video","audio"].includes(kind))throw Error("Unknown media type");
              const source=sourceUrl(v,kind,config?.cloud||process.env.CLOUDINARY_CLOUD_NAME);
              if(!source)throw Error("Unsupported Cloudinary source");
              if(!apply){migrated.push(v);continue;}
              const cacheKey=kind+":"+source;
              let target=cache.get(cacheKey);
              if(!target){target=await transfer(source,kind,config);cache.set(cacheKey,target);}
              migrated.push(target);
            }
            before[field]=doc[field];
            after[field]=Array.isArray(doc[field])?migrated:migrated[0];
          }
          if(!apply){console.log("PLAN",model.modelName,String(doc._id),selected.join(", "));continue;}
          // Durable backup first; then compare-and-set prevents overwriting concurrent edits.
          journal.write({collection:collection.name,id:String(doc._id),before,after});
          const result=await collection.updateOne({_id:doc._id,...before},{$set:after});
          if(result.matchedCount!==1){totals.conflicts++;console.log("SKIP concurrent edit",model.modelName,String(doc._id));}
          else{totals.updated++;console.log("UPDATED",model.modelName,String(doc._id));}
        }catch(e){totals.failed++;console.error("SKIPPED",model.modelName,String(doc._id),e.message?.split("\n")[0]);}
      }
    }finally{await cursor.close();}
  }
  return totals;
}
async function rollback(filename,apply){
  const lines=(await fsp.readFile(filename,"utf8")).trim().split(/\r?\n/).map(s=>JSON.parse(s));
  const header=lines.shift();
  if(header?.format!==1||header.database!==mongoose.connection.name)throw Error("Journal database or format mismatch");
  const allowed=new Map(specs.map(s=>[s.model.collection.name,s]));
  let restored=0,skipped=0;
  for(const row of lines.reverse()){
    const spec=allowed.get(row.collection);
    if(!spec||!mongoose.isValidObjectId(row.id)||!row.before||!row.after||
       Object.keys(row.before).some(f=>!spec.fields.includes(f)||!Object.hasOwn(row.after,f))||
       Object.keys(row.after).some(f=>!spec.fields.includes(f)||!Object.hasOwn(row.before,f)))throw Error("Invalid journal entry");
    const collection=spec.model.collection,filter={_id:new mongoose.Types.ObjectId(row.id),...row.after};
    if(!apply){console.log("ROLLBACK PLAN",row.collection,row.id);continue;}
    const result=await collection.updateOne(filter,{$set:row.before});
    if(result.matchedCount===1)restored++;else skipped++;
  }
  return {entries:lines.length,restored,skipped};
}
async function main(){
  const args=process.argv.slice(2);
  let apply=false,limit=Infinity,rollbackFile=null;
  for(let i=0;i<args.length;i++){
    if(args[i]==="--apply")apply=true;
    else if(args[i]==="--limit"){const value=args[++i];if(!/^[1-9]\d*$/.test(value||"")||!Number.isSafeInteger(Number(value)))throw Error("Invalid --limit");limit=Number(value);}
    else if(args[i]==="--rollback"){rollbackFile=args[++i];if(!rollbackFile)throw Error("Missing journal path");}
    else throw Error("Unknown argument: "+args[i]);
  }
  if(!process.env.MONGO_URL)throw Error("MONGO_URL is required in backend/.env");
  let journal,config;
  try{
    if(apply&&!rollbackFile)config=cfg();
    await mongoose.connect(process.env.MONGO_URL,{serverSelectionTimeoutMS:15000,autoIndex:false});
    console.log("Database:",mongoose.connection.name,apply?"APPLY":"DRY RUN");
    if(rollbackFile){console.log(await rollback(rollbackFile,apply));return;}
    if(apply){
      const filename=path.resolve("migration-journals","r2-"+new Date().toISOString().replace(/[:.]/g,"-")+"-"+crypto.randomUUID().slice(0,8)+".jsonl");
      journal=openJournal(filename);journal.write({format:1,database:mongoose.connection.name,bucket:config.bucket,publicBase:config.base,createdAt:new Date().toISOString()});
      console.log("KEEP THIS BACKUP:",filename);
    }
    const totals=await migrate({apply,limit,config,journal});
    console.log("SUMMARY",JSON.stringify(totals));
    if(totals.failed||totals.conflicts)process.exitCode=1;
  }finally{journal?.close();config?.r2.destroy();await mongoose.disconnect();}
}
if(require.main===module)main().catch(e=>{console.error("Migration stopped:",e.message);process.exitCode=1;});
module.exports={sourceUrl,cloudCandidate};
