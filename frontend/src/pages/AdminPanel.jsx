import {useEffect,useState} from "react";
import API from "../api";
import {createImageVariants} from "../utils/imageVariants";
import {useAuth,LogoutButton} from "../auth";
const categories=["men","women","kid","couple","family","group","others","RakshaBandhan","neon","Friends","Monsoon","Birthday","Tradition","Sports","God","90's","Art","Cards","Ganesh chaturthi","Diwali","Holi","Janmashtami","Mahashivratri","Navratri","Valentine's Day","Christmas","Sad","Love","Attitude","Romantic","Cars","Bikes","Marriage","Baby Birthday","Baby Boy","Baby Girl"];
const blank=()=>({Category:[],mediaType:"image",mediaUrl:"",imageVariants:null,description:"",promptItems:[{title:"",text:""}],audioUrls:[],videoUrls:[]});
function normalize(p){
  const items=p.promptItems?.length?p.promptItems:(p.prompts?.length?p.prompts:[p.Prompt,p.Prompt2].filter(Boolean)).map(text=>({title:"",text}));
  return {...blank(),...p,Category:Array.isArray(p.Category)?p.Category:[p.Category].filter(Boolean),promptItems:items.length?items.map(x=>({title:x.title||"",text:x.text||""})):blank().promptItems};
}
export default function AdminPanel(){
  const {user}=useAuth();
  const [form,setForm]=useState(blank),[files,setFiles]=useState({main:null,audio:[],video:[]}),[posts,setPosts]=useState([]),[page,setPage]=useState(1),[pages,setPages]=useState(1),[total,setTotal]=useState(0),[busy,setBusy]=useState(false),[progress,setProgress]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[revision,setRevision]=useState(0),[formKey,setFormKey]=useState(0);
  const set=(key,value)=>setForm(f=>({...f,[key]:value}));
  useEffect(()=>{let active=true;API.get("/api/admin/prompts",{params:{page}}).then(({data})=>{if(active){setPosts(data.prompts);setPages(data.totalPages);setTotal(data.total);if(page>data.totalPages)setPage(data.totalPages);}}).catch(e=>{if(active)setError(e.response?.data?.message||"Could not load posts");});return()=>{active=false;};},[page,revision]);
  function reset(p){setForm(p?normalize(p):blank());setFiles({main:null,audio:[],video:[]});setFormKey(k=>k+1);setError("");}
  async function upload(file,folder){
    if(file.size>90000000)throw new Error("Worker upload limit is 90 MB per file.");
    setProgress("Preparing secure upload: "+file.name);
    const {data}=await API.post("/api/media/worker-ticket",{contentType:file.type,size:file.size,folder});
    setProgress("Uploading to Cloudflare R2: "+file.name);
    let response;
    try {
      response=await fetch(data.uploadUrl,{method:"PUT",headers:{"Content-Type":data.contentType,"X-Upload-Token":data.uploadToken},body:file,redirect:"error",credentials:"omit",referrerPolicy:"no-referrer"});
    }catch{throw new Error("Could not connect to upload Worker. Check Worker deployment and browser network.");}
    const result=await response.json().catch(()=>null);
    if(response.status!==201||result?.key!==data.key||result?.size!==file.size){
      throw new Error(result?.message||"Worker upload not confirmed (HTTP "+response.status+"). Check Worker code and bindings.");
    }
    return data.publicUrl;
  }
  async function submit(e){
    e.preventDefault();setError("");setNotice("");
    if(!form.Category.length||(!form.mediaUrl&&!files.main)){setError("Select categories and a main media file.");return;}
    if(files.main&&!files.main.type.startsWith(form.mediaType+"/")){setError("Main file must match media type.");return;}
    setBusy(true);
    try{
      const data={Category:form.Category,mediaType:form.mediaType,mediaUrl:form.mediaUrl,imageVariants:form.imageVariants||null,description:form.description,promptItems:form.promptItems.filter(p=>p.text.trim()),audioUrls:[...(form.audioUrls||[])],videoUrls:[...(form.videoUrls||[])]};
      let optimizationWarning="";
      if(files.main){
        // Always upload the original, unmodified File first.
        data.mediaUrl=await upload(files.main,form.mediaType==="image"?"images":"videos");
        data.imageVariants=null;
        if(form.mediaType==="image"){
          const variants={source:data.mediaUrl};
          try{
            setProgress("Preparing smaller display copies (original quality retained)...");
            const copies=await createImageVariants(files.main);
            for(const [name,copy] of Object.entries(copies)){
              try{variants[name]=await upload(copy,"images");}
              catch{optimizationWarning="Some optimized display copies could not be uploaded.";}
            }
            if(Object.keys(variants).length>1)data.imageVariants=variants;
            else optimizationWarning=optimizationWarning||"No smaller supported display copies were generated.";
          }catch{optimizationWarning="Display optimization unavailable for this image.";}
        }
      }
      for(const file of files.audio)data.audioUrls.push(await upload(file,"audio"));
      for(const file of files.video)data.videoUrls.push(await upload(file,"videos"));
      setProgress("Saving post…");
      if(form._id)await API.put("/api/prompts/"+form._id,data);else await API.post("/api/prompts",data);
      reset();setRevision(x=>x+1);
      setNotice(optimizationWarning?"Post saved. Original file preserved. "+optimizationWarning:"Post saved successfully.");
    }catch(e){setError(e.response?.data?.message||e.message||"Save failed");}finally{setBusy(false);setProgress("");}
  }
  async function remove(id){if(!window.confirm("Delete this prompt? Media files will remain in R2."))return;try{await API.delete("/api/prompts/"+id);if(form._id===id)reset();setRevision(x=>x+1);}catch(e){setError(e.response?.data?.message||"Delete failed");}}
  return <main className="mvr-account mvr-wide"><h1>MVR Prompts Admin</h1><p>{user.email} · Administrator</p><LogoutButton/><h2>{form._id?"Edit prompt":"Create prompt"}</h2>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}<form key={formKey} onSubmit={submit}><fieldset disabled={busy}><legend>Categories</legend><div className="mvr-categories">{[...new Set([...categories,...form.Category])].map(c=><label key={c}><input type="checkbox" checked={form.Category.includes(c)} onChange={()=>set("Category",form.Category.includes(c)?form.Category.filter(x=>x!==c):[...form.Category,c])}/>{c}</label>)}</div><label>Main media type<select value={form.mediaType} onChange={e=>{set("mediaType",e.target.value);set("mediaUrl","");setFiles(f=>({...f,main:null}));}}><option value="image">Image</option><option value="video">Video</option></select></label>{form.mediaUrl&&<a href={form.mediaUrl} target="_blank" rel="noreferrer">Current media</a>}<label>Main file<input key={form.mediaType} type="file" accept={form.mediaType+"/*"} onChange={e=>setFiles(f=>({...f,main:e.target.files[0]||null}))}/></label><label>Description<textarea value={form.description||""} onChange={e=>set("description",e.target.value)}/></label>{form.promptItems.map((p,i)=><div key={i}><label>Prompt {i+1} title<input value={p.title} onChange={e=>set("promptItems",form.promptItems.map((x,j)=>j===i?{...x,title:e.target.value}:x))}/></label><textarea aria-label={"Prompt "+(i+1)} value={p.text} onChange={e=>set("promptItems",form.promptItems.map((x,j)=>j===i?{...x,text:e.target.value}:x))}/><button type="button" onClick={()=>set("promptItems",form.promptItems.filter((_,j)=>j!==i))}>Remove prompt</button></div>)}<button type="button" onClick={()=>set("promptItems",[...form.promptItems,{title:"",text:""}])}>Add prompt</button>{["audio","video"].map(kind=><div key={kind}><h3>Additional {kind} files</h3>{(form[kind+"Urls"]||[]).map((url,i)=><div key={i}><a href={url} target="_blank" rel="noreferrer">{kind} {i+1}</a><button type="button" onClick={()=>set(kind+"Urls",form[kind+"Urls"].filter((_,j)=>j!==i))}>Remove</button></div>)}<input type="file" accept={kind+"/*"} multiple onChange={e=>setFiles(f=>({...f,[kind]:Array.from(e.target.files)}))}/></div>)}<button type="submit">{busy?"Saving…":"Save post"}</button><button type="button" onClick={()=>reset()}>Cancel / Reset</button></fieldset></form>{progress&&<p role="status">{progress}</p>}<h2>All posts ({total})</h2><div className="mvr-grid">{posts.map(p=><article key={p._id}>{p.mediaType==="image"&&<img src={p.mediaUrl} alt="Prompt media" loading="lazy"/>}<p>{p.Category?.join(", ")}</p><p>{p.description||p.Prompt?.slice(0,100)}</p><button disabled={busy} onClick={()=>{reset(p);window.scrollTo({top:0,behavior:"smooth"});}}>Edit</button><button disabled={busy} onClick={()=>remove(p._id)}>Delete</button></article>)}</div><button disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</button> Page {page} of {pages} <button disabled={page>=pages} onClick={()=>setPage(p=>p+1)}>Next</button></main>;
}
