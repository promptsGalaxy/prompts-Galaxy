import {RefreshCw,Search,AlertCircle,Inbox} from "lucide-react";
export function SectionHeading({title,description,children}){
  return <div className="admin-section-heading"><div><h1>{title}</h1><p>{description}</p></div>{children&&<div className="admin-actions">{children}</div>}</div>;
}
export function Feedback({error,notice,retry}){
  return <>{error&&<div className="admin-feedback error" role="alert"><AlertCircle size={19}/><span>{error}</span>{retry&&<button onClick={retry} type="button">Retry</button>}</div>}{notice&&<div className="admin-feedback success" role="status">{notice}</div>}</>;
}
export function Loading(){return <div className="admin-empty" role="status"><RefreshCw className="admin-spin" size={24}/> Loading…</div>;}
export function Empty({children}){return <div className="admin-empty"><Inbox size={30}/><p>{children}</p></div>;}
export function Pagination({page,totalPages,onPage}){
  return <div className="admin-pagination"><span>Page {page} of {totalPages}</span><div className="admin-actions"><button disabled={page<=1} onClick={()=>onPage(page-1)}>Previous</button><button disabled={page>=totalPages} onClick={()=>onPage(page+1)}>Next</button></div></div>;
}
export function SearchForm({onSearch,placeholder,maxLength=120}){
  return <form className="admin-search" onSubmit={e=>{e.preventDefault();onSearch(new FormData(e.currentTarget).get("q").trim());}}><Search size={18}/><input name="q" type="search" aria-label={placeholder} placeholder={placeholder} maxLength={maxLength} onChange={e=>{if(!e.target.value)onSearch("");}}/><button type="submit">Search</button></form>;
}
