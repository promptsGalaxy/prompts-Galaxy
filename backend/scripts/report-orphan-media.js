// Read-only report. Never deletes objects or modifies prompt records.
require("dotenv").config();
const mongoose=require("mongoose");
const connectDB=require("../config/db");
const Prompt=require("../Prompt");
const Ad=require("../Ad");
const Click=require("../Click");
const {r2Config,r2}=require("../services/r2");
const {ListObjectsV2Command}=require("@aws-sdk/client-s3");
async function main(){
  if(!r2Config.bucket||!r2Config.publicBaseUrl||!r2Config.accountId)throw Error("R2 config required");
  await connectDB();
  const base=new URL(r2Config.publicBaseUrl);
  const keys=new Set();
  function reference(value){
    if(typeof value==="string"){
      try{const u=new URL(value);if(u.origin===base.origin)keys.add(decodeURIComponent(u.pathname.replace(/^\//,"")));}catch{/* ignore non-URLs */}
    }else if(Array.isArray(value))value.forEach(reference);
    else if(value&&typeof value==="object")Object.values(value).forEach(reference);
  }
  for(const [model,fields] of [[Prompt,"mediaUrl imageVariants audioUrls videoUrls"],[Ad,"imageUrl"],[Click,"mediaUrl"]]){
    for await(const row of model.find({},fields).lean().cursor())reference(row);
  }
  // Recent files may be part of an unfinished upload or edit.
  const cutoff=Date.now()-7*86400000;
  let token, candidates=0;
  for(const prefix of ["images/","videos/","audio/"]){
    token=undefined;
    do{
      const page=await r2.send(new ListObjectsV2Command({Bucket:r2Config.bucket,Prefix:prefix,ContinuationToken:token}));
      for(const item of page.Contents||[])if(!keys.has(item.Key)&&item.LastModified?.getTime()<cutoff){
        console.log(JSON.stringify({candidate:item.Key,bytes:item.Size,lastModified:item.LastModified}));candidates++;
      }
      token=page.IsTruncated?page.NextContinuationToken:undefined;
    }while(token);
  }
  console.log(JSON.stringify({candidateCount:candidates,note:"Read-only. Check backups, external links, and in-flight edits before any manual deletion."}));
}
main().catch(error=>{console.error("Report failed:",error.name);process.exitCode=1;}).finally(()=>mongoose.disconnect());
