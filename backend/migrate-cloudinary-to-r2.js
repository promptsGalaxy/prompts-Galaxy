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
const Prompt=require("./Prompt"),Ad=require("./Ad"),Click=require("./Click");
const LIMIT_BYTES=90_000_000;
const extensions={
  "image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/avif":"avif","image/gif":"gif",
  "video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov",
  "audio/mpeg":"mp3","audio/mp4":"m4a","audio/wav":"wav","audio/x-wav":"wav","audio/ogg":"ogg","audio/webm":"webm","audio/aac":"aac","audio/flac":"flac"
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
  const {WORKER_UPLOAD_URL:worker,WORKER_UPLOAD_SECRET:secret,R2_PUBLIC_BASE_URL:base,CLOUDINARY_CLOUD_NAME:cloud}=process.env;
  if(!worker||!secret||!base||!cloud||!/^[a-f0-9]{64}$/i.test(secret))throw Error("Set Worker URL, 64-character secret, R2 public URL and Cloudinary cloud name in backend/.env");
  function origin(value){
    const u=new URL(value);
    if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash||u.pathname!=="/")throw Error("Worker and R2 URLs must be HTTPS origins");
    return u.origin;
  }
  if(!/^[a-zA-Z0-9_-]+$/.test(cloud))throw Error("Invalid Cloudinary cloud name");
  return {worker:origin(worker),secret,base:origin(base),cloud,sharp:require("sharp")};
}
async function health(config){
  const response=await fetch(config.worker+"/health",{redirect:"error",signal:AbortSignal.timeout(30000)});
  const data=await response.json();
  if(!response.ok||data.service!=="mvr-media-upload"||data.ready!==true)throw Error("Worker health check failed");
}
function objectKey(kind,mime,hash){
  const hex=sha().update(mime+":"+hash).digest("hex").slice(0,32);
  const uuid=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
  return ({image:"images",video:"videos",audio:"audio"}[kind])+"/1000000000000-"+uuid+"."+extensions[mime];
}
function signTicket(key,mime,size,secret,expires=Math.floor(Date.now()/1000)+600){
  const sig=crypto.createHmac("sha256",secret).update(JSON.stringify([key,mime,size,expires])).digest("hex");
  return expires+"."+size+"."+sig;
}
async function uploadVerified(blob,kind,mime,hash,config){
  const count=blob.size,key=objectKey(kind,mime,hash);
  if(count<1||count>LIMIT_BYTES)throw Error("Media exceeds Worker size limit");
  const publicUrl=config.base+"/"+key;
  const response=await fetch(config.worker+"/upload/"+key,{
    method:"PUT",headers:{"Origin":"https://mvrprompts.com","Content-Type":mime,"X-Upload-Token":signTicket(key,mime,count,config.secret)},
    body:blob,redirect:"error",signal:AbortSignal.timeout(15*60*1000)
  });
  const result=await response.json().catch(()=>null);
  if(response.status!==409&&(response.status!==201||result?.key!==key||result?.size!==count))throw Error("Worker upload HTTP "+response.status+": "+(result?.message||"unconfirmed upload"));
  const checkResponse=await fetch(publicUrl,{redirect:"error",signal:AbortSignal.timeout(15*60*1000)});
  if(!checkResponse.ok||!checkResponse.body)throw Error("Public R2 URL HTTP "+checkResponse.status);
  if((checkResponse.headers.get("content-type")||"").split(";")[0].trim().toLowerCase()!==mime){await checkResponse.body.cancel();throw Error("Public R2 MIME mismatch");}
  let bytes=0;const digest=sha();
  for await(const chunk of Readable.fromWeb(checkResponse.body)){
    bytes+=chunk.length;if(bytes>count)throw Error("Public R2 size mismatch");digest.update(chunk);
  }
  if(bytes!==count||digest.digest("hex")!==hash)throw Error("Public R2 checksum mismatch");
  if(kind!=="image"){
    const range=await fetch(publicUrl,{headers:{Range:"bytes=0-0"},redirect:"error",signal:AbortSignal.timeout(30000)});
    const status=range.status,contentRange=range.headers.get("content-range");await range.body?.cancel();
    if(status!==206||contentRange!=="bytes 0-0/"+count)throw Error("Public R2 media range verification failed");
  }
  return publicUrl;
}
async function makeVariants(tmp,mime,count,source,config){
  if(!["image/jpeg","image/png"].includes(mime))return null;
  const sharp=config.sharp;
  // Skip PNG animation (acTL before IDAT).
  if(mime==="image/png"){
    const data=await fsp.readFile(tmp);
    for(let at=8;at+12<=data.length;){
      const length=data.readUInt32BE(at);
      if(length>data.length-at-12)break;
      const type=data.toString("ascii",at+4,at+8);
      if(type==="acTL")return null;
      if(type==="IDAT")break;
      at+=length+12;
    }
  }
  const meta=await sharp(tmp,{limitInputPixels:32_000_000,animated:true}).metadata();
  if((meta.pages||1)>1||!meta.width||!meta.height||meta.width*meta.height>32_000_000)return null;
  const result={source};let previousSize=0;
  for(const [name,max,quality] of [["low",320,50],["medium",640,72],["high",1280,85]]){
    const buffer=await sharp(tmp,{limitInputPixels:32_000_000}).rotate().resize(max,max,{fit:"inside",withoutEnlargement:true}).webp({quality}).toBuffer();
    if(buffer.length>=count||buffer.length<previousSize)continue;
    result[name]=await uploadVerified(new Blob([buffer],{type:"image/webp"}),"image","image/webp",sha().update(buffer).digest("hex"),config);
    previousSize=buffer.length;
  }
  return Object.keys(result).length>1?result:null;
}
function openJournal(filename){
  fs.mkdirSync(path.dirname(filename),{recursive:true});
  const fd=fs.openSync(filename,"ax",0o600);
  return {write(entry){fs.writeSync(fd,JSON.stringify(entry)+"\n");fs.fsyncSync(fd);},close(){fs.closeSync(fd);}};
}
async function transfer(url,kind,config,wantVariants){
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
    if(expected>LIMIT_BYTES){await response.body.cancel();throw Error("Media exceeds 90 MB Worker limit");}
    let count=0;const digest=sha();
    await pipeline(Readable.fromWeb(response.body),new Transform({transform(chunk,enc,cb){
      count+=chunk.length;if(count>LIMIT_BYTES)return cb(Error("Media exceeds 90 MB Worker limit"));
      digest.update(chunk);cb(null,chunk);
    }}),fs.createWriteStream(tmp,{flags:"wx",mode:0o600}));
    if(!count||(!response.headers.get("content-encoding")&&expected&&expected!==count))throw Error("Incomplete source download");
    const hash=digest.digest("hex");
    const publicUrl=await uploadVerified(await fs.openAsBlob(tmp,{type:mime}),kind,mime,hash,config);
    let variants=null;
    if(kind==="image"&&wantVariants){
      try{variants=await makeVariants(tmp,mime,count,publicUrl,config);}
      catch(e){console.warn("DISPLAY COPIES SKIPPED:",e.message?.split("\n")[0]);}
    }
    return {publicUrl,variants};
  }finally{await fsp.rm(dir,{recursive:true,force:true});}
}
async function migrate({apply,limit,config,journal}){
  const totals={documents:0,mediaLinks:0,updated:0,failed:0,conflicts:0};
  const cache=new Map();
  for(const {model,fields} of specs){
    const collection=model.collection;
    const cursor=collection.find({}, {projection:Object.fromEntries(["_id","mediaType",...(model===Prompt?["imageVariants"]:[]),...fields].map(f=>[f,1]))});
    try{
      for await(const doc of cursor){
        const selected=fields.filter(f=>(Array.isArray(doc[f])?doc[f]:[doc[f]]).some(cloudCandidate));
        if(!selected.length)continue;
        if(totals.documents>=limit)return totals;
        totals.documents++;
        const before={},after={},absent=[];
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
              const wantVariants=model===Prompt&&field==="mediaUrl"&&kind==="image";
              const cacheKey=kind+":"+source+":"+wantVariants;
              let target=cache.get(cacheKey);
              if(!target){target=await transfer(source,kind,config,wantVariants);cache.set(cacheKey,target);}
              migrated.push(target.publicUrl);
              if(model===Prompt&&field==="mediaUrl"){
                if(!Object.hasOwn(doc,"imageVariants"))absent.push("imageVariants");
                before.imageVariants=doc.imageVariants??null;
                after.imageVariants=target.variants;
              }
            }
            before[field]=doc[field];
            after[field]=Array.isArray(doc[field])?migrated:migrated[0];
          }
          if(!apply){console.log("PLAN",model.modelName,String(doc._id),selected.join(", "));continue;}
          // Durable backup first; then compare-and-set prevents overwriting concurrent edits.
          journal.write({collection:collection.name,id:String(doc._id),before,after,absent});
          const guard={...before};for(const f of absent)guard[f]={$exists:false};
          if(Object.hasOwn(doc,"mediaType"))guard.mediaType=doc.mediaType;
          const result=await collection.updateOne({_id:doc._id,...guard},{$set:after});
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
  const allowed=new Map(specs.map(s=>[s.model.collection.name,{...s,fields:[...s.fields,...(s.model===Prompt?["imageVariants"]:[])]}]));
  let restored=0,skipped=0;
  for(const row of lines.reverse()){
    const spec=allowed.get(row.collection);
    if(!spec||!mongoose.isValidObjectId(row.id)||!row.before||!row.after||
       Object.keys(row.before).some(f=>!spec.fields.includes(f)||!Object.hasOwn(row.after,f))||
       Object.keys(row.after).some(f=>!spec.fields.includes(f)||!Object.hasOwn(row.before,f)))throw Error("Invalid journal entry");
    const collection=spec.model.collection,filter={_id:new mongoose.Types.ObjectId(row.id),...row.after};
    if(!apply){console.log("ROLLBACK PLAN",row.collection,row.id);continue;}
    const absent=row.absent||[];
    if(!Array.isArray(absent)||absent.some(f=>f!=="imageVariants"||!Object.hasOwn(row.before,f)))throw Error("Invalid absent fields");
    const set={...row.before};for(const f of absent)delete set[f];
    const update={};if(Object.keys(set).length)update.$set=set;if(absent.length)update.$unset=Object.fromEntries(absent.map(f=>[f,""]));
    const result=await collection.updateOne(filter,update);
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
    if(apply&&!rollbackFile){config=cfg();await health(config);}
    await mongoose.connect(process.env.MONGO_URL,{serverSelectionTimeoutMS:15000,autoIndex:false});
    console.log("Database:",mongoose.connection.name,apply?"APPLY":"DRY RUN");
    if(rollbackFile){console.log(await rollback(rollbackFile,apply));return;}
    if(apply){
      const filename=path.resolve("migration-journals","r2-"+new Date().toISOString().replace(/[:.]/g,"-")+"-"+crypto.randomUUID().slice(0,8)+".jsonl");
      journal=openJournal(filename);journal.write({format:1,database:mongoose.connection.name,publicBase:config.base,createdAt:new Date().toISOString()});
      console.log("KEEP THIS BACKUP:",filename);
    }
    const totals=await migrate({apply,limit,config,journal});
    console.log("SUMMARY",JSON.stringify(totals));
    if(totals.failed||totals.conflicts)process.exitCode=1;
  }finally{journal?.close();await mongoose.disconnect();}
}
if(require.main===module)main().catch(e=>{console.error("Migration stopped:",e.message);process.exitCode=1;});
module.exports={sourceUrl,cloudCandidate,objectKey,signTicket};
