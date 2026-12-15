import {useEffect,useState} from "react";
import {Link,useLocation,useNavigate} from "react-router-dom";
import API from "../api";
import AdaptiveImage from "../components/AdaptiveImage";
import {useAuth,LogoutButton} from "../auth";
import {Bookmark, User, Image as ImageIcon, Play, ArrowRight, Trash2} from "lucide-react";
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
  return <span><button className={"mvr-save"+(saved?" is-saved":"")} aria-pressed={saved} type="button" disabled={loading||busy} onClick={toggle}><Bookmark size={18} fill={saved?"currentColor":"none"}/>{saved?"Saved":"Save Prompt"}</button>{error&&<small role="alert">{error}</small>}</span>;
}
export default function SavedPrompts(){
  const {user}=useAuth();
  const [posts,setPosts]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[removing,setRemoving]=useState(null),[revision,setRevision]=useState(0);
  useEffect(()=>{
    let active=true;
    API.get("/api/saved").then(r=>{if(active)setPosts(Array.isArray(r.data)?r.data:[]);}).catch(()=>{if(active)setError("Could not load saved prompts.");}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[revision]);
  async function remove(id){
    setRemoving(id);setError("");
    try{await API.delete("/api/saved/"+id);setPosts(p=>p.filter(x=>x._id!==id));}
    catch{setError("Could not remove prompt. Try again.");}
    finally{setRemoving(null);}
  }
  function retry(){setError("");setLoading(true);setRevision(v=>v+1);}
  return (
    <main className="mvr-profile">
      <header className="mvr-profile-heading"><span className="mvr-eyebrow">MVR PROMPTS</span><h1>My account</h1><p>Your personal space for inspiration.</p></header>
      <section className="mvr-profile-card">
        <div className="mvr-avatar" aria-hidden="true"><User size={28}/></div>
        <div className="mvr-profile-identity"><span className="mvr-eyebrow">{user?.role==="admin"?"Administrator":"Member"}</span><h2>{user?.email}</h2><p>Signed in to MVR Prompts</p></div>
        <LogoutButton/>
      </section>
      <section className="mvr-library">
        <div className="mvr-library-heading"><div><h2><Bookmark size={23}/> Saved prompts</h2><p>All your favorite prompts in one place.</p></div>{!loading&&<span className="mvr-count">{posts.length} saved</span>}</div>
        {loading&&<div className="mvr-empty" role="status"><span className="mvr-loading-spinner"/>Loading your saved prompts…</div>}
        {error&&<div className="mvr-error" role="alert">{error} <button className="mvr-retry" type="button" onClick={retry}>Try again</button></div>}
        {!loading&&!error&&!posts.length&&<div className="mvr-empty"><div className="mvr-empty-icon"><Bookmark size={30}/></div><h3>Start your collection</h3><p>Save prompts you love while exploring images and videos.</p><Link className="mvr-primary" to="/">Explore prompts <ArrowRight size={17}/></Link></div>}
        <div className="mvr-library-grid">{posts.map(p=>(
          <article className="mvr-library-card" key={p._id}>
            <Link className="mvr-library-media" to={"/prompt/"+p.slug} aria-label="Open saved prompt">
              {p.mediaType==="image"&&p.mediaUrl?<AdaptiveImage loading="lazy" decoding="async" item={p} alt="Saved prompt preview"/>:<div className="mvr-video-placeholder">{p.mediaType==="video"?<Play size={36}/>:<ImageIcon size={36}/>}</div>}
              <span className="mvr-media-tag">{p.mediaType==="video"?"Video":"Image"}</span>
            </Link>
            <div className="mvr-library-content"><p className="mvr-library-category">{Array.isArray(p.Category)?p.Category.join(" · "):p.Category||"AI Prompt"}</p><h3>{p.description||p.promptItems?.[0]?.title||p.Prompt||"AI Prompt"}</h3>
              <div className="mvr-library-actions"><Link to={"/prompt/"+p.slug}>View prompt <ArrowRight size={15}/></Link><button type="button" aria-label="Remove saved prompt" title="Remove saved prompt" disabled={removing!==null} onClick={()=>remove(p._id)}><Trash2 size={17}/>{removing===p._id?"Removing…":"Remove"}</button></div>
            </div>
          </article>
        ))}</div>
      </section>
    </main>
  );
}
