import {useState} from "react";
import {Users,Images,Clapperboard,Megaphone,Eye,MousePointer2,Plus,CheckCircle,RefreshCw} from "lucide-react";
import useAdminData from "../../hooks/useAdminData";
import {Feedback,Loading,SectionHeading} from "./AdminShared";
const number=value=>new Intl.NumberFormat().format(value);
export default function AdminOverview({onNavigate}){
  const [revision,setRevision]=useState(0),{data,error,loading}=useAdminData("/api/admin/overview",revision);
  const refresh=()=>setRevision(r=>r+1);
  return <><SectionHeading title="Dashboard" description="Your prompt library, audience and advertising at a glance."><button onClick={refresh} className="admin-secondary"><RefreshCw size={17}/> Refresh</button><button className="admin-primary" onClick={()=>onNavigate("create")}><Plus size={18}/> Create prompt</button></SectionHeading>
    <Feedback error={error} retry={refresh}/>
    {loading?<Loading/>:data&&<>
    <div className="admin-metrics">{[
      ["Registered users",data.users,Users,`${number(data.verified)} verified · ${number(data.pending)} pending`,"users","purple"],
      ["Published prompts",data.posts,Images,`${number(data.images)} images · ${number(data.videos)} videos`,"prompts","teal"],
      ["Live ads",data.liveAds,Megaphone,`${number(data.ads)} total campaigns`,"ads","amber"],
      ["Prompt views",data.promptViews,Eye,"All-time recorded views","prompts","blue"]
    ].map(([label,value,Icon,detail,section,color])=><button key={label} className="admin-metric" onClick={()=>onNavigate(section)}><span className={"admin-metric-icon "+color}><Icon size={22}/></span><span className="admin-metric-label">{label}</span><strong>{number(value)}</strong><small>{detail}</small></button>)}</div>
    <div className="admin-overview-grid"><section className="admin-card"><h2>Content breakdown</h2><p className="admin-muted">Published image and video prompts</p>{[[Images,"Images",data.images],[Clapperboard,"Videos",data.videos]].map(([Icon,label,count])=><div className="admin-bar-row" key={label}><div><span><Icon size={18}/>{label}</span><strong>{number(count)}</strong></div><div className="admin-bar"><span style={{width:(data.posts?count/data.posts*100:0)+"%"}}/></div></div>)}<button onClick={()=>onNavigate("prompts")}>Manage prompts</button></section>
    <section className="admin-card"><h2>Advertising performance</h2><p className="admin-muted">Recorded across all campaigns</p><div className="admin-mini-stats"><div><Eye size={19}/><strong>{number(data.adViews)}</strong><span>Impressions</span></div><div><MousePointer2 size={19}/><strong>{number(data.adClicks)}</strong><span>Clicks</span></div><div><CheckCircle size={19}/><strong>{data.adViews?(data.adClicks/data.adViews*100).toFixed(1)+"%":"—"}</strong><span>Click rate</span></div></div><button onClick={()=>onNavigate("ads")}>Manage ads</button></section></div>
    </>}
  </>;
}
