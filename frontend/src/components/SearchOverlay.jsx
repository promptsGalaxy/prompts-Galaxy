import {useEffect,useRef,useState} from "react";
import {Link,useNavigate} from "react-router-dom";
import {getPublicWithRetry} from "../api";
import AdaptiveImage from "./AdaptiveImage";
import "../styles/SearchOverlay.css";

export default function SearchOverlay({close}){
  const navigate=useNavigate();
  const [search,setSearch]=useState("");
  const [posts,setPosts]=useState([]);
  const [status,setStatus]=useState("");
  const inputRef=useRef(null);
  const dialogRef=useRef(null);
  const query=search.trim();
  useEffect(()=>{
    const oldFocus=document.activeElement;
    const previousOverflow=document.body.style.overflow;
    document.body.style.overflow="hidden";
    inputRef.current?.focus();
    return()=>{document.body.style.overflow=previousOverflow;oldFocus?.focus?.();};
  },[]);
  useEffect(()=>{
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Reset request state when the resource changes.
    setPosts([]);
    if(!query){setStatus("");return;}
    setStatus("Searching…");
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const {data}=await getPublicWithRetry("/api/search",{params:{q:query,limit:12},signal:controller.signal});
        if(!controller.signal.aborted){setPosts(data);setStatus(data.length?"":"No results found.");}
      }catch{if(!controller.signal.aborted)setStatus("Search unavailable. Try again.");}
    },350);
    return()=>{clearTimeout(timer);controller.abort();};
  },[query]);
  function submit(event){event.preventDefault();if(!query)return;close();navigate("/search?q="+encodeURIComponent(query));}
  function keyDown(event){
    if(event.key==="Escape"){close();return;}
    if(event.key!=="Tab")return;
    const focusable=[...dialogRef.current.querySelectorAll("input, button:not([disabled]), a[href]")];
    if(event.shiftKey&&document.activeElement===focusable[0]){event.preventDefault();focusable.at(-1)?.focus();}
    else if(!event.shiftKey&&document.activeElement===focusable.at(-1)){event.preventDefault();focusable[0]?.focus();}
  }
  return <div ref={dialogRef} className="search-overlay" role="dialog" aria-modal="true" aria-label="Search prompts" onKeyDown={keyDown}>
    <form className="search-header" onSubmit={submit}>
      <input ref={inputRef} type="search" aria-label="Search prompts" placeholder="Search by keyword, style or category" maxLength={120} value={search} onChange={e=>setSearch(e.target.value)} enterKeyHint="search"/>
      <button type="submit" disabled={!query}>Search</button><button type="button" aria-label="Close search" onClick={close}>✕</button>
    </form>
    <p role="status">{status||(!query?"Search across all image and video prompts.":"")}</p>
    <div className="search-grid">{posts.map(item=><Link key={item._id} className="search-card" to={`/prompt/${item.slug||item._id}`} aria-label={item.Prompt?.slice(0,100)||"View prompt"} onClick={close}>{item.mediaType==="image"?<AdaptiveImage item={item} loading="lazy" decoding="async" alt={item.Prompt?.slice(0,100)||"Image prompt"}/>:<video src={item.mediaUrl} muted preload="metadata"/>}</Link>)}</div>
  </div>;
}
