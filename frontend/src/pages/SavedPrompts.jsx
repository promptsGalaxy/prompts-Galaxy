import {useEffect,useState} from "react";
import {Link} from "react-router-dom";
import API from "../api";
import {requestSavedPage} from "../utils/savedPage";
import AdaptiveImage from "../components/AdaptiveImage";
import {useAuth,LogoutButton} from "../auth";
import {Bookmark, User, Image as ImageIcon, Play, ArrowRight, Trash2} from "lucide-react";
export default function SavedPrompts(){
  const {user}=useAuth();
  const [posts,setPosts]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[removing,setRemoving]=useState(null),[revision,setRevision]=useState(0);
  const [page,setPage]=useState(1),[totalPages,setTotalPages]=useState(1),[total,setTotal]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    let redirected=false;
    requestSavedPage((path,options)=>API.get(path,options),{page,limit:24,signal:controller.signal}).then(data=>{
      if(controller.signal.aborted)return;
      setPosts(Array.isArray(data.prompts)?data.prompts:[]);
      setTotal(data.total);
      setTotalPages(data.totalPages);
      if(page>data.totalPages){redirected=true;setPage(data.totalPages);}
    }).catch(()=>{if(!controller.signal.aborted)setError("Could not load saved prompts.");}).finally(()=>{if(!controller.signal.aborted&&!redirected)setLoading(false);});
    return()=>controller.abort();
  },[page,revision]);
  async function remove(id){
    setRemoving(id);setError("");
    try{await API.delete("/api/saved/"+id);retry();}
    catch{setError("Could not remove prompt. Try again.");}
    finally{setRemoving(null);}
  }
  function retry(){setError("");setLoading(true);setRevision(v=>v+1);}
  function changePage(next){setLoading(true);setError("");setPage(next);}
  return (
    <main className="mvr-profile">
      <header className="mvr-profile-heading"><span className="mvr-eyebrow">MVR PROMPTS</span><h1>My account</h1><p>Your personal space for inspiration.</p></header>
      <section className="mvr-profile-card">
        <div className="mvr-avatar" aria-hidden="true"><User size={28}/></div>
        <div className="mvr-profile-identity"><span className="mvr-eyebrow">{user?.role==="admin"?"Administrator":"Member"}</span><h2>{user?.email}</h2><p>Signed in to MVR Prompts</p></div>
        <LogoutButton/>
      </section>
      <section className="mvr-library">
        <div className="mvr-library-heading"><div><h2><Bookmark size={23}/> Saved prompts</h2><p>All your favorite prompts in one place.</p></div>{!loading&&<span className="mvr-count">{posts.length} shown</span>}</div>
        {loading&&<div className="mvr-empty" role="status"><span className="mvr-loading-spinner"/>Loading your saved prompts…</div>}
        {error&&<div className="mvr-error" role="alert">{error} <button className="mvr-retry" type="button" onClick={retry}>Try again</button></div>}
        {!loading&&!error&&!posts.length&&total===0&&<div className="mvr-empty"><div className="mvr-empty-icon"><Bookmark size={30}/></div><h3>Start your collection</h3><p>Save prompts you love while exploring images and videos.</p><Link className="mvr-primary" to="/">Explore prompts <ArrowRight size={17}/></Link></div>}
        {!loading&&!error&&!posts.length&&total>0&&<div className="mvr-empty">No available prompts on this page.</div>}
        <div className="mvr-library-grid">{!loading&&posts.map(p=>(
          <article className="mvr-library-card" key={p._id}>
            <Link className="mvr-library-media" to={"/prompt/"+(p.slug||p._id)} aria-label="Open saved prompt">
              {p.mediaType==="image"&&p.mediaUrl?<AdaptiveImage loading="lazy" decoding="async" item={p} alt="Saved prompt preview"/>:<div className="mvr-video-placeholder">{p.mediaType==="video"?<Play size={36}/>:<ImageIcon size={36}/>}</div>}
              <span className="mvr-media-tag">{p.mediaType==="video"?"Video":"Image"}</span>
            </Link>
            <div className="mvr-library-content"><p className="mvr-library-category">{Array.isArray(p.Category)?p.Category.join(" · "):p.Category||"AI Prompt"}</p><h3>{p.description||p.promptItems?.[0]?.title||p.Prompt||"AI Prompt"}</h3>
              <div className="mvr-library-actions"><Link to={"/prompt/"+(p.slug||p._id)}>View prompt <ArrowRight size={15}/></Link><button type="button" aria-label="Remove saved prompt" title="Remove saved prompt" disabled={removing!==null} onClick={()=>remove(p._id)}><Trash2 size={17}/>{removing===p._id?"Removing…":"Remove"}</button></div>
            </div>
          </article>
        ))}</div>
        {totalPages>1&&<nav className="mvr-library-pagination" aria-label="Saved prompt pages">
          <button type="button" disabled={loading||removing!==null||page<=1} onClick={()=>changePage(page-1)}>Previous</button>
          <span>Page {page} of {totalPages}</span>
          <button type="button" disabled={loading||removing!==null||page>=totalPages} onClick={()=>changePage(page+1)}>Next</button>
        </nav>}
      </section>
    </main>
  );
}
