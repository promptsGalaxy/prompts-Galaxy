import {useState} from "react";
import {Mail,Send,CheckCircle2,ShieldCheck,RefreshCw,Save} from "lucide-react";
import API from "../../api";
import useAdminData from "../../hooks/useAdminData";
import {SectionHeading,Feedback,Loading} from "./AdminShared";

function EmailProviderForm({settings,onBusy}){
  const [current,setCurrent]=useState(settings);
  const [selected,setSelected]=useState(settings.provider);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const choice=current.providers.find(provider=>provider.id===selected);
  const active=current.providers.find(provider=>provider.id===current.provider);
  async function save(event){
    event.preventDefault();
    if(busy||selected===current.provider||!choice?.configured)return;
    setBusy(true);onBusy(true);setError("");setNotice("");
    try{
      const {data}=await API.put("/api/admin/email-settings",{provider:selected});
      setCurrent(data);setSelected(data.provider);
      setNotice((data.providers.find(provider=>provider.id===data.provider)?.name||data.provider)+" is now the active email provider.");
    }catch(e){
      setError(e.response?.data?.message||"Could not save the provider. Refresh to confirm the current setting.");
    }finally{setBusy(false);onBusy(false);}
  }
  return <>
    <section className="admin-card admin-email-summary"><div className="admin-email-active-icon"><Mail size={24}/></div><div><p className="admin-muted">Active email provider</p><h2>{active?.name||current.provider}</h2><p className="admin-muted">{active?.senderEmail||"Sender email not configured"}</p></div><span className={"admin-status "+(active?.configured?"live":"pending")}>{active?.configured?"Selected":"Setup required"}</span></section>
    {!active?.configured&&<Feedback error="The selected provider is missing backend configuration. Account emails cannot be sent until it is configured or another ready provider is selected."/>}
    <Feedback error={error} notice={notice}/>
    <form className="admin-card admin-email-form" onSubmit={save}>
      <fieldset disabled={busy}>
        <legend>Email provider</legend>
        <p className="admin-muted">Choose the service for all new verification, verification resend and password reset emails.</p>
        <div className="admin-email-provider-grid">
          {current.providers.map(provider=>{
            const Icon=provider.id==="brevo"?Mail:Send;
            return <label key={provider.id} className={"admin-email-provider "+(selected===provider.id?"selected":"")+(provider.configured?"":" unavailable")}>
              <div className="admin-email-provider-top"><span className={"admin-email-provider-icon "+provider.id}><Icon size={22}/></span><input type="radio" name="emailProvider" value={provider.id} checked={selected===provider.id} disabled={!provider.configured||busy} onChange={()=>{setSelected(provider.id);setError("");setNotice("");}} aria-label={provider.name}/></div>
              <div className="admin-email-provider-heading"><strong>{provider.name}</strong>{current.provider===provider.id&&<span className="admin-status live"><CheckCircle2 size={13}/> Active</span>}</div>
              <span className={"admin-email-config "+(provider.configured?"ready":"needs-setup")}>{provider.configured?"Configuration present":"Configuration required"}</span>
              <span className="admin-muted">{provider.senderEmail||"No sender configured"}</span>
              {!!provider.missing.length&&<span className="admin-email-missing">Check backend variables: {provider.missing.join(", ")}</span>}
            </label>;
          })}
        </div>
        <div className="admin-email-savebar"><p className="admin-muted">{selected===current.provider?"No unsaved changes.":"Save to route new account emails through "+choice?.name+"."}</p><button type="submit" className="admin-primary" disabled={busy||selected===current.provider||!choice?.configured}><Save size={17}/>{busy?"Saving…":"Save provider"}</button></div>
      </fieldset>
    </form>
    <section className="admin-card admin-email-security"><ShieldCheck size={23}/><div><h2>Secure configuration</h2><p className="admin-muted">API keys are stored only in backend environment variables. Configuration status does not verify live delivery. Verify your sending domain, disable link tracking for account emails and test delivery before switching. Existing verification and reset links remain valid until their normal expiry.</p></div></section>
  </>;
}
export default function AdminEmailSettings({onBusy}){
  const [revision,setRevision]=useState(0),[saving,setSaving]=useState(false);
  const {data,loading,error}=useAdminData("/api/admin/email-settings",revision);
  const refresh=()=>setRevision(r=>r+1);
  const handleBusy=value=>{setSaving(value);onBusy(value);};
  return <>
    <SectionHeading title="Email settings" description="Switch the transactional email service used by MVR Prompts accounts."><button disabled={saving||loading} onClick={refresh}><RefreshCw size={17}/> Refresh</button></SectionHeading>
    <Feedback error={error} retry={refresh}/>
    {loading?<Loading/>:data&&<EmailProviderForm key={revision} settings={data} onBusy={handleBusy}/>}
  </>;
}
