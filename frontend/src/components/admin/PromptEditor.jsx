import {useState} from "react";
import {Plus,Trash2,Upload,Save} from "lucide-react";
import API from "../../api";
import {createImageVariants} from "../../utils/imageVariants";
import {categories,blank,normalize} from "../../utils/adminPromptForm";
import {uploadMedia} from "../../utils/mediaUpload";
import {SectionHeading,Feedback} from "./AdminShared";

export default function PromptEditor({initial,onSaved,onCancel,onBusy}){
  const [form,setForm]=useState(()=>initial?normalize(initial):blank());
  const [files,setFiles]=useState({main:null,audio:[],video:[]}),[busy,setBusy]=useState(false),[progress,setProgress]=useState(""),[error,setError]=useState(""),[categorySearch,setCategorySearch]=useState("");
  const set=(key,value)=>setForm(f=>({...f,[key]:value}));
  const upload=(file,folder)=>uploadMedia(file,folder,setProgress);
  async function submit(e){
    e.preventDefault();setError("");
    if(!form.Category.length||(!form.mediaUrl&&!files.main)){setError("Select categories and a main media file.");return;}
    if(files.main&&!files.main.type.startsWith(form.mediaType+"/")){setError("Main file must match media type.");return;}
    setBusy(true);onBusy(true);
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
      onSaved(optimizationWarning?"Post saved. Original file preserved. "+optimizationWarning:"Post saved successfully.");
    }catch(e){setError(e.response?.data?.message||e.message||"Save failed");}finally{setBusy(false);onBusy(false);setProgress("");}
  }
  return <><SectionHeading title={form._id?"Edit prompt":"Create prompt"} description="Add media, choose categories and write the prompts users can copy."><button disabled={busy} onClick={onCancel}>Back to library</button></SectionHeading>
    <Feedback error={error}/>
    <form onSubmit={submit} className="admin-editor"><fieldset disabled={busy}>
      <section className="admin-card"><h2>Media & description</h2><div className="admin-fields two"><label>Media type<select value={form.mediaType} onChange={e=>{setForm(f=>({...f,mediaType:e.target.value,mediaUrl:"",imageVariants:null}));setFiles(f=>({...f,main:null}));}}><option value="image">Image</option><option value="video">Video</option></select></label><label>Existing media URL (optional)<input type="url" value={form.mediaUrl} onChange={e=>setForm(f=>({...f,mediaUrl:e.target.value,imageVariants:null}))} placeholder="https://…"/></label></div>
        <label className="admin-upload"><Upload size={26}/><strong>{files.main?.name||"Choose main media file"}</strong><span>Upload {form.mediaType==="image"?"an image":"a video"} to R2, or use the URL above.</span><input key={form.mediaType} type="file" accept={form.mediaType+"/*"} onChange={e=>setFiles(f=>({...f,main:e.target.files[0]||null}))}/></label>
        <label>Description<textarea rows={4} value={form.description||""} onChange={e=>set("description",e.target.value)} placeholder="Describe the visual or creative idea."/></label>
      </section>
      <section className="admin-card"><h2>Categories <span className="admin-muted">({form.Category.length} selected)</span></h2><input type="search" aria-label="Filter categories" placeholder="Find a category" value={categorySearch} onChange={e=>setCategorySearch(e.target.value)}/><div className="admin-categories">{[...new Set([...categories,...form.Category])].filter(c=>c.toLowerCase().includes(categorySearch.toLowerCase())||form.Category.includes(c)).map(c=><label key={c} className={form.Category.includes(c)?"selected":""}><input type="checkbox" checked={form.Category.includes(c)} onChange={()=>set("Category",form.Category.includes(c)?form.Category.filter(x=>x!==c):[...form.Category,c])}/>{c}</label>)}</div></section>
      <section className="admin-card"><h2>Prompt content</h2>{form.promptItems.map((p,i)=><div className="admin-prompt-item" key={i}><div className="admin-item-heading"><strong>Prompt {i+1}</strong><button type="button" className="danger" onClick={()=>set("promptItems",form.promptItems.filter((_,j)=>j!==i))}><Trash2 size={16}/> Remove</button></div><label>Title<input value={p.title} maxLength={200} onChange={e=>set("promptItems",form.promptItems.map((x,j)=>j===i?{...x,title:e.target.value}:x))}/></label><label>Prompt text<textarea rows={5} aria-label={"Prompt "+(i+1)} value={p.text} maxLength={50000} onChange={e=>set("promptItems",form.promptItems.map((x,j)=>j===i?{...x,text:e.target.value}:x))}/></label></div>)}<button type="button" disabled={form.promptItems.length>=30} onClick={()=>set("promptItems",[...form.promptItems,{title:"",text:""}])}><Plus size={18}/> Add prompt</button></section>
      <section className="admin-card"><h2>Additional media</h2>{["audio","video"].map(kind=><div key={kind} className="admin-extra-media"><h3>{kind==="audio"?"Audio":"Video"} files</h3>{(form[kind+"Urls"]||[]).map((url,i)=><div className="admin-item-heading" key={i}><a href={url} target="_blank" rel="noreferrer">{kind} {i+1}</a><button type="button" className="danger" onClick={()=>set(kind+"Urls",form[kind+"Urls"].filter((_,j)=>j!==i))}>Remove</button></div>)}<label>Upload {kind}<input type="file" accept={kind+"/*"} multiple onChange={e=>setFiles(f=>({...f,[kind]:Array.from(e.target.files)}))}/></label></div>)}</section>
      <div className="admin-savebar"><p role="status">{progress||"Save when you are ready to publish."}</p><button type="button" onClick={onCancel}>Cancel</button><button className="admin-primary" type="submit"><Save size={18}/>{busy?"Saving…":form._id?"Save changes":"Publish prompt"}</button></div>
    </fieldset></form></>;
}
