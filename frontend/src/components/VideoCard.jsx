import {Link} from "react-router-dom";
import {Play} from "lucide-react";
export default function VideoCard({item}){
  return <Link className="feed-card" to={`/prompt/${item.slug||item._id}`} aria-label={item.Prompt?.slice(0,100)||"View video prompt"}>
    {item.mediaUrl?.startsWith("https://player.cloudinary.com/embed")?<div className="video-preview-placeholder"><Play size={40}/></div>:<video src={item.mediaUrl} preload="metadata" muted playsInline/>}
    <div className="video-badge"><Play size={16} fill="white"/></div>
    <div className="feed-card-btn"><span className="view-btn">View prompt</span></div>
  </Link>;
}
