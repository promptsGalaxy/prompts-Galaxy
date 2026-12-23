import {Fragment,useEffect,useRef,useState} from "react";
import {Helmet} from "react-helmet-async";
import {Link} from "react-router-dom";
import AdCard from "../components/AdCard";
import FeedStatus from "../components/FeedStatus";

import Footer from "../components/Footer";
import usePromptFeed from "../hooks/usePromptFeed";
import useAds from "../hooks/useAds";
import "../styles/Reels.css";
import "../styles/Feed.css";

function VideoReel({item,muted,onMute}){
  const videoRef=useRef(null),container=useRef(null);
  useEffect(()=>{
    const video=videoRef.current;
    if(!video||!container.current||typeof IntersectionObserver==="undefined")return;
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting)video.play().catch(()=>{});
      else video.pause();
    },{threshold:0.7});
    observer.observe(container.current);
    return()=>{observer.disconnect();video.pause();};
  },[]);
  const embed=typeof item.mediaUrl==="string"&&item.mediaUrl.startsWith("https://player.cloudinary.com/embed");
  return <article className="reel-item" ref={container}><div className="reel-content">
    {embed?<iframe src={item.mediaUrl} title={item.Prompt?.slice(0,100)||"Video prompt"} loading="lazy" className="reel-video" allow="fullscreen; encrypted-media; picture-in-picture" allowFullScreen style={{border:0}}/>:<video ref={videoRef} src={item.mediaUrl} className="reel-video" controls playsInline muted={muted} preload="none"/>}
    <div className="reel-bottom"><div className="reel-info"><strong>{item.description||item.promptItems?.[0]?.title||"AI video prompt"}</strong><span>{Array.isArray(item.Category)?item.Category.join(" · "):item.Category}</span></div>{!embed&&<button className="mute-btn" onClick={onMute}>{muted?"Unmute":"Mute"}</button>}<Link className="prompt-btn" to={`/prompt/${item.slug||item._id}`}>View prompt</Link></div>
  </div></article>;
}
export default function VideosPage(){
  const feed=usePromptFeed("/api/feed","mediaType","video");
  const ads=useAds();
  const [muted,setMuted]=useState(true);
  return <>
    <Helmet><title>AI Video Prompts | MVR Prompts</title><meta name="description" content="Explore AI video prompts and cinematic inspiration."/><link rel="canonical" href="https://mvrprompts.com/videos"/></Helmet>
    <main className="reels-container" aria-label="Video prompts">
      <header className="reels-heading"><h1>Explore video prompts</h1><p>Watch cinematic ideas and open a prompt to recreate them.</p></header>
      {feed.items.map((item,index)=><Fragment key={item._id}><VideoReel item={item} muted={muted} onMute={()=>setMuted(m=>!m)}/>{ads.length>0&&(index+1)%6===0&&<div className="reel-item"><div className="ad-reel"><AdCard ad={ads[Math.floor(index/6)%ads.length]}/></div></div>}</Fragment>)}
      <div className="reels-status"><FeedStatus feed={feed} empty="No video prompts available yet."/></div>
      <Footer/>
    </main>
  </>;
}
