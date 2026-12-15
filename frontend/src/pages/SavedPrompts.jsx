import {useEffect,useState} from "react";
import {Link,useLocation,useNavigate} from "react-router-dom";
import API from "../api";
import {useAuth} from "../auth";
export function SaveButton({id}){
  const {user,loading}=useAuth(),location=useLocation(),navigate=useNavigate();
  const [saved,setSaved]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{let active=true;setSaved(false);if(user&&id)API.get("/api/saved").then(r=>{if(active)setSaved(r.data.some(p=>p._id===id));}).catch(()=>{});return()=>{active=false;};},[user,id]);
  async function toggle(){
    if(!user){navigate("/login",{state:{from:location.pathname+location.search}});return;}
    setBusy(true);setError("");
    try{if(saved)await API.delete("/api/saved/"+id);else await API.put("/api/saved/"+id);setSaved(!saved);}
    catch(e){if(e.response?.status===401){sessionStorage.removeItem("mvr-session");window.location.assign("/login");}else setError("Could not save prompt.");}finally{setBusy(false);}
  }
  return <span><button className="mvr-save" type="button" disabled={loading||busy} onClick={toggle}>{saved?"★ Saved":"☆ Save Prompt"}</button>{error&&<small role="alert">{error}</small>}</span>;
}
export default function SavedPrompts(){
  const [posts,setPosts]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
  useEffect(()=>{API.get("/api/saved").then(r=>setPosts(r.data)).catch(()=>setError("Could not load saved prompts.")).finally(()=>setLoading(false));},[]);
  async function remove(id){try{await API.delete("/api/saved/"+id);setPosts(p=>p.filter(x=>x._id!==id));}catch{setError("Could not remove prompt.");}}
  return <main className="mvr-account mvr-wide"><h1>Saved Prompts</h1>{loading&&<p>Loading…</p>}{error&&<p role="alert">{error}</p>}{!loading&&!error&&!posts.length&&<p>No saved prompts yet. <Link to="/">Explore prompts</Link></p>}<div className="mvr-grid">{posts.map(p=><article key={p._id}>{p.mediaType==="image"&&<img loading="lazy" src={p.mediaUrl} alt="Saved prompt"/>}<p>{p.description||p.Prompt?.slice(0,100)||"AI Prompt"}</p><Link to={"/prompt/"+p.slug}>View prompt</Link><button onClick={()=>remove(p._id)}>Remove</button></article>)}</div></main>;
}
