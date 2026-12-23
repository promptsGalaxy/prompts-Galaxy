import {useState} from "react";
import {Link,useNavigate} from "react-router-dom";
import {Search,Images,Clapperboard} from "lucide-react";
import AdaptiveImage from "./AdaptiveImage";
export default function ExploreHero({items=[]}){
  const [query,setQuery]=useState("");
  const navigate=useNavigate();
  const images=items.filter(item=>item.mediaType==="image"&&item.mediaUrl).slice(0,3);
  return <section className={"explore-hero "+(images.length?"with-gallery":"")}>
    <div className="explore-copy"><h1>Find inspiration.<br/>Create something new.</h1><p>Discover ready-to-use AI image and video prompts, copy your favorites, and bring your ideas to life.</p>
      <form className="explore-search" onSubmit={e=>{e.preventDefault();if(query.trim())navigate("/search?q="+encodeURIComponent(query.trim()));}}><Search size={22}/><input type="search" aria-label="Search AI prompts" placeholder="Search styles, subjects, and ideas" value={query} onChange={e=>setQuery(e.target.value)} maxLength={120} required/><button type="submit">Search</button></form>
      <div className="explore-hero-links"><Link to="/categories"><Images size={17}/> Browse categories</Link><Link to="/videos"><Clapperboard size={17}/> Explore videos</Link></div>
    </div>
    {images.length>0&&<div className="explore-gallery" aria-label="Featured prompt previews">{images.map((item,i)=><Link key={item._id} className={"explore-preview preview-"+i} to={"/prompt/"+(item.slug||item._id)} aria-label={"Explore "+(item.description?.slice(0,70)||"featured prompt")}><AdaptiveImage item={item} alt={item.description?.slice(0,90)||"AI image prompt preview"} decoding="async"/></Link>)}</div>}
  </section>;
}
