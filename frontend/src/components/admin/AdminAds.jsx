import {useState} from "react";
import {Megaphone,Plus,Pencil,Pause,Play,Trash2,Upload,Save} from "lucide-react";
import API from "../../api";
import useAdminData from "../../hooks/useAdminData";
import {uploadMedia} from "../../utils/mediaUpload";
import {SectionHeading,Feedback,Loading,Empty,Pagination} from "./AdminShared";
const blank=()=>({title:"",advertiser:"",imageUrl:"",redirectUrl:"",btn:"Learn more",priority:1,active:true,startDate:"",endDate:""});
function localDate(value){
  if(!value)return "";
  const date=new Date(value);
  return Number.isFinite(date.getTime())?new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16):"";
}
function state(ad){
  if(!ad.active)return ["Paused","muted"];
  const now=Date.now();
  if(ad.startDate&&new Date(ad.startDate)>now)return ["Scheduled","pending"];
  if(ad.endDate&&new Date(ad.endDate)<now)return ["Ended","muted"];
  return ["Live","live"];
}
export default function AdminAds({onChange,onBusy}){
  const [page,setPage]=useState(1),[revision,setRevision]=useState(0),[form,setForm]=useState(null),[file,setFile]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[progress,setProgress]=useState("");
  const result=useAdminData("/api/admin/ads?page="+page,revision);
  const change=(key,value)=>setForm(f=>({...f,[key]:value}));
  const start=ad=>{setForm(ad?{...blank(),...ad,startDate:localDate(ad.startDate),endDate:localDate(ad.endDate),active:!!ad.active,priority:ad.priority||1}:blank());setFile(null);setError("");setNotice("");window.scrollTo({top:0,behavior:"smooth"});};
  const refresh=()=>{setRevision(r=>r+1);onChange();};
  async function save(e){
    e.preventDefault();setError("");setNotice("");
    if(!file&&!(form.imageUrl||"").trim()){setError("Choose a campaign image or enter its URL.");return;}
    if(form.startDate&&form.endDate&&form.endDate<=form.startDate){setError("End date must be after the start date.");return;}
    setBusy(true);onBusy(true);
    try{
      const payload={...form,imageUrl:file?await uploadMedia(file,"images",setProgress):form.imageUrl,priority:Number(form.priority),startDate:form.startDate?new Date(form.startDate).toISOString():null,endDate:form.endDate?new Date(form.endDate).toISOString():null};
      setProgress("Saving campaign…");
      if(form._id)await API.put("/api/admin/ads/"+form._id,payload);else await API.post("/api/admin/ads",payload);
      setForm(null);setFile(null);setPage(1);refresh();setNotice("Campaign saved.");
    }catch(e){setError(e.response?.data?.message||e.message||"Could not save campaign.");}
    finally{setBusy(false);onBusy(false);setProgress("");}
  }
  async function perform(ad,remove=false){
    if(remove&&!window.confirm("Delete this advertising campaign? Its view and click history will also be removed."))return;
    setBusy(true);onBusy(true);setError("");setNotice("");
    try{
      if(remove){await API.delete("/api/admin/ads/"+ad._id);if(result.data?.ads.length===1&&page>1)setPage(p=>p-1);}
      else await API.put("/api/admin/ads/"+ad._id+"/status",{active:!ad.active});
      refresh();setNotice(remove?"Campaign deleted.":ad.active?"Campaign paused.":"Campaign enabled. Its schedule still applies.");
    }catch(e){setError(e.response?.data?.message||"Could not update campaign.");}
    finally{setBusy(false);onBusy(false);}
  }
  return <><SectionHeading title="Ad control" description="Manage sponsored placements, display schedules and campaign performance."><button disabled={busy||!!form} className="admin-primary" onClick={()=>start()}><Plus size={18}/> New campaign</button></SectionHeading><Feedback error={error||result.error} notice={notice} retry={result.error?refresh:undefined}/>
  {form&&<form className="admin-card admin-ad-form" onSubmit={save}><fieldset disabled={busy}><h2>{form._id?"Edit campaign":"Create campaign"}</h2><div className="admin-fields two">
    <label>Campaign title<input value={form.title||""} maxLength={160} required onChange={e=>change("title",e.target.value)}/></label><label>Advertiser<input value={form.advertiser||""} maxLength={160} onChange={e=>change("advertiser",e.target.value)}/></label>
    <label>Image URL<input type="url" value={form.imageUrl||""} onChange={e=>change("imageUrl",e.target.value)} placeholder="https://…"/></label><label>Destination URL<input type="url" value={form.redirectUrl||""} required onChange={e=>change("redirectUrl",e.target.value)} placeholder="https://…"/></label>
    <label>Call-to-action text<input value={form.btn||""} maxLength={60} onChange={e=>change("btn",e.target.value)}/></label><label>Display priority (1–10)<input type="number" min="1" max="10" required value={form.priority} onChange={e=>change("priority",e.target.value)}/></label>
    <label>Start date (local time)<input type="datetime-local" value={form.startDate} onChange={e=>change("startDate",e.target.value)}/></label><label>End date (local time)<input type="datetime-local" value={form.endDate} onChange={e=>change("endDate",e.target.value)}/></label></div>
    <label className="admin-upload"><Upload size={24}/><strong>{file?.name||"Upload campaign image (optional)"}</strong><input type="file" accept="image/*" onChange={e=>setFile(e.target.files[0]||null)}/></label>
    <label className="admin-check"><input type="checkbox" checked={form.active} onChange={e=>change("active",e.target.checked)}/> Enable campaign during its display schedule</label><div className="admin-savebar"><span role="status">{progress||"Empty dates mean no start or end limit."}</span><button type="button" onClick={()=>{setForm(null);setError("");}}>Cancel</button><button type="submit" className="admin-primary"><Save size={17}/>{busy?"Saving…":"Save campaign"}</button></div></fieldset></form>}
  <section className="admin-card"><h2><Megaphone size={21}/> Campaigns {result.data&&"("+result.data.total+")"}</h2>{result.loading?<Loading/>:result.data&&<><div className="admin-table-scroll"><table className="admin-table admin-ad-table"><thead><tr><th>Campaign</th><th>Status</th><th>Priority</th><th>Views</th><th>Clicks</th><th>Click rate</th><th>Actions</th></tr></thead><tbody>{result.data.ads.map(ad=>{const [label,style]=state(ad);return <tr key={ad._id}><td data-label="Campaign"><div className="admin-campaign"><img src={ad.imageUrl} alt="" loading="lazy"/><div><strong>{ad.title||"Untitled advertisement"}</strong><small>{ad.advertiser||"—"}</small>{(ad.startDate||ad.endDate)&&<small>{ad.startDate?new Date(ad.startDate).toLocaleString():"Any start"} – {ad.endDate?new Date(ad.endDate).toLocaleString():"No end"}</small>}</div></div></td><td data-label="Status"><span className={"admin-status "+style}>{label}</span></td><td data-label="Priority">{ad.priority||1}</td><td data-label="Views">{(ad.views||0).toLocaleString()}</td><td data-label="Clicks">{(ad.clicks||0).toLocaleString()}</td><td data-label="Click rate">{ad.views?((ad.clicks||0)/ad.views*100).toFixed(1)+"%":"—"}</td><td data-label="Actions"><div className="admin-actions"><button disabled={busy||!!form} onClick={()=>start(ad)} aria-label="Edit campaign"><Pencil size={16}/></button><button disabled={busy||!!form} onClick={()=>perform(ad)}>{ad.active?<Pause size={15}/>:<Play size={15}/>} {ad.active?"Pause":"Enable"}</button><button disabled={busy||!!form} className="danger" aria-label="Delete campaign" onClick={()=>perform(ad,true)}><Trash2 size={16}/></button></div></td></tr>;})}</tbody></table></div>{!result.data.ads.length&&<Empty>No advertising campaigns yet. Create one to get started.</Empty>}<Pagination page={page} totalPages={result.data.totalPages} onPage={setPage}/></>}</section></>;
}
