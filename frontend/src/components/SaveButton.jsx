import {useEffect,useState} from "react";
import {useLocation,useNavigate} from "react-router-dom";
import API from "../api";
import {getSessionToken} from "../session";
import {useAuth} from "../auth";
import {Bookmark} from "lucide-react";
export default function SaveButton({id}){
  const {user,loading}=useAuth(),location=useLocation(),navigate=useNavigate();
  const [saved,setSaved]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Reset request state when the resource changes.
  useEffect(()=>{let active=true;setSaved(false);if(user&&id)API.get("/api/saved/"+id).then(r=>{if(active)setSaved(r.data.saved);}).catch(()=>{});return()=>{active=false;};},[user,id]);
  async function toggle(){
    if(!user){navigate("/login",{state:{from:location.pathname+location.search}});return;}
    setBusy(true);setError("");
    try{if(saved)await API.delete("/api/saved/"+id);else await API.put("/api/saved/"+id);setSaved(!saved);}
    catch(e){if(e.response?.status===401&&!getSessionToken()){navigate("/login",{state:{from:location.pathname+location.search}});}else setError("Could not save prompt.");}finally{setBusy(false);}
  }
  return <span><button className={"mvr-save"+(saved?" is-saved":"")} aria-pressed={saved} type="button" disabled={loading||busy} onClick={toggle}><Bookmark size={18} fill={saved?"currentColor":"none"}/>{saved?"Saved":"Save Prompt"}</button>{error&&<small role="alert">{error}</small>}</span>;
}
