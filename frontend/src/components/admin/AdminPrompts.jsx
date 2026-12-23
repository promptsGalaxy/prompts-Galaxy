import {useState} from "react";
import {Link} from "react-router-dom";
import {Plus,Play,Pencil,Trash2,Eye} from "lucide-react";
import API from "../../api";
import AdaptiveImage from "../AdaptiveImage";
import useAdminData from "../../hooks/useAdminData";
import {SectionHeading,Feedback,Loading,Empty,Pagination,SearchForm} from "./AdminShared";
export default function AdminPrompts({revision,onEdit,onCreate,onChange}){
  const [page,setPage]=useState(1),[q,setQ]=useState(""),[mediaType,setMediaType]=useState("all"),[refresh,setRefresh]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const result=useAdminData("/api/admin/prompts?"+new URLSearchParams({page,q,mediaType}),revision+refresh);
  async function remove(post){
    if(!window.confirm("Delete this prompt? Media files will remain in R2."))return;
    setBusy(true);setError("");setNotice("");
    try{await API.delete("/api/prompts/"+post._id);if(result.data?.prompts.length===1&&page>1)setPage(p=>p-1);onChange();setNotice("Prompt deleted.");}
    catch(e){setError(e.response?.data?.message||"Delete failed.");}finally{setBusy(false);}
  }
  return <><SectionHeading title="Prompt library" description="Find, edit and manage your published prompts."><button className="admin-primary" onClick={onCreate}><Plus size={18}/> Create prompt</button></SectionHeading><Feedback error={error||result.error} notice={notice} retry={result.error?()=>setRefresh(r=>r+1):undefined}/>
    <section className="admin-card"><div className="admin-toolbar"><SearchForm placeholder="Search prompts or categories" onSearch={value=>{setQ(value);setPage(1);}}/><label className="admin-filter">Media type<select value={mediaType} onChange={e=>{setMediaType(e.target.value);setPage(1);}}><option value="all">All media</option><option value="image">Images</option><option value="video">Videos</option></select></label></div>
    {result.loading?<Loading/>:result.data&&<><p className="admin-muted">{result.data.total.toLocaleString()} matching prompts</p><div className="admin-posts">{result.data.prompts.map(p=><article className="admin-post" key={p._id}><div className="admin-post-media">{p.mediaType==="image"?<AdaptiveImage item={p} alt="Prompt preview" loading="lazy"/>:<Play size={36}/>}<span>{p.mediaType}</span></div><div className="admin-post-body"><span className="admin-category-text">{p.Category?.join(" · ")}</span><h3>{p.description||p.promptItems?.[0]?.title||p.Prompt||"Untitled prompt"}</h3><p className="admin-muted"><Eye size={15}/> {(p.views||0).toLocaleString()} views</p><div className="admin-actions"><button disabled={busy} onClick={()=>onEdit(p)}><Pencil size={15}/> Edit</button><Link to={"/prompt/"+(p.slug||p._id)} target="_blank" rel="noreferrer">View</Link><button className="danger" disabled={busy} aria-label="Delete prompt" onClick={()=>remove(p)}><Trash2 size={16}/></button></div></div></article>)}</div>{!result.data.prompts.length&&<Empty>No prompts match your filters.</Empty>}<Pagination page={page} totalPages={result.data.totalPages} onPage={setPage}/></>}
    </section></>;
}
