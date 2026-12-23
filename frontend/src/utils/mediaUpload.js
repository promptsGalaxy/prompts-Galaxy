import API from "../api";
export async function uploadMedia(file,folder,setProgress=()=>{}){
    if(file.size>90000000)throw new Error("Worker upload limit is 90 MB per file.");
    setProgress("Preparing secure upload: "+file.name);
    const {data}=await API.post("/api/media/worker-ticket",{contentType:file.type,size:file.size,folder});
    setProgress("Uploading to Cloudflare R2: "+file.name);
    let response;
    try {
      response=await fetch(data.uploadUrl,{method:"PUT",headers:{"Content-Type":data.contentType,"X-Upload-Token":data.uploadToken},body:file,redirect:"error",credentials:"omit",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(180000)});
    }catch{throw new Error("Could not connect to upload Worker. Check Worker deployment and browser network.");}
    const result=await response.json().catch(()=>null);
    if(response.status!==201||result?.key!==data.key||result?.size!==file.size){
      throw new Error(result?.message||"Worker upload not confirmed (HTTP "+response.status+"). Check Worker code and bindings.");
    }
    return data.publicUrl;
  }
