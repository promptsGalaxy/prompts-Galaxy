import {useState} from "react";
import {Link} from "react-router-dom";
import {LayoutDashboard,Images,PlusCircle,Users,Megaphone,ShieldCheck,ExternalLink,Mail} from "lucide-react";
import {useAuth,LogoutButton} from "../auth";
import {Feedback} from "../components/admin/AdminShared";
import AdminOverview from "../components/admin/AdminOverview";
import AdminUsers from "../components/admin/AdminUsers";
import AdminPrompts from "../components/admin/AdminPrompts";
import PromptEditor from "../components/admin/PromptEditor";
import AdminAds from "../components/admin/AdminAds";
import AdminEmailSettings from "../components/admin/AdminEmailSettings";
import "../styles/Admin.css";

const navigation=[["overview","Overview",LayoutDashboard],["prompts","Prompt library",Images],["create","Create prompt",PlusCircle],["users","Registered users",Users],["ads","Ad control",Megaphone],["email","Email settings",Mail]];
export default function AdminPanel(){
  const {user}=useAuth();
  const [section,setSection]=useState("overview"),[initial,setInitial]=useState(null),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
  const onChange=()=>setRevision(r=>r+1);
  function navigate(destination){
    if(busy||destination===section)return;
    if(section==="create"&&!window.confirm("Leave the prompt editor? Unsaved changes will be discarded."))return;
    setNotice("");setInitial(null);setSection(destination);window.scrollTo({top:0,behavior:"smooth"});
  }
  function openEditor(post){setNotice("");setInitial(post||null);setSection("create");window.scrollTo({top:0,behavior:"smooth"});}
  function saved(message){onChange();setNotice(message);setInitial(null);setSection("prompts");window.scrollTo({top:0,behavior:"smooth"});}
  return <main className="admin-shell">
    <aside className="admin-sidebar"><div className="admin-sidebar-title"><span className="admin-brand-icon"><ShieldCheck size={23}/></span><div><strong>Admin workspace</strong><small>MVR Prompts</small></div></div><nav aria-label="Admin sections">{navigation.map(([id,label,Icon])=><button key={id} className={section===id?"active":""} aria-current={section===id?"page":undefined} disabled={busy} onClick={()=>navigate(id)}><Icon size={19}/><span>{id==="create"&&initial?"Edit prompt":label}</span></button>)}</nav>
      <div className="admin-sidebar-bottom"><Link to="/"><ExternalLink size={17}/> View website</Link><div className="admin-admin-identity"><span className="admin-user-avatar">{user.email[0]?.toUpperCase()}</span><div><strong>Administrator</strong><small>{user.email}</small></div></div><LogoutButton/></div>
    </aside>
    <div className="admin-content"><Feedback notice={notice}/>
      {section==="overview"&&<AdminOverview onNavigate={navigate}/>}
      {section==="prompts"&&<AdminPrompts revision={revision} onEdit={openEditor} onCreate={()=>openEditor(null)} onChange={onChange}/>}
      {section==="create"&&<PromptEditor key={initial?._id||"new"} initial={initial} onSaved={saved} onCancel={()=>navigate("prompts")} onBusy={setBusy}/>}
      {section==="users"&&<AdminUsers/>}
      {section==="ads"&&<AdminAds onChange={onChange} onBusy={setBusy}/>}
      {section==="email"&&<AdminEmailSettings onBusy={setBusy}/>}
    </div>
  </main>;
}
