import {Link} from "react-router-dom";
import {Play,Eye} from "lucide-react";
export default function VideoCard({item}){
  const title=item.description?.trim()||item.Prompt?.trim()||"AI video prompt";
  return <Link className="feed-card" to={`/prompt/${item.slug||item._id}`} aria-label={title.slice(0,100)}>
    <div className="feed-media">{item.mediaUrl?.startsWith("https://player.cloudinary.com/embed")?<div className="video-preview-placeholder"><Play size={40}/></div>:<video src={item.mediaUrl} preload="metadata" muted playsInline/>}<span className="feed-media-type"><Play size={14}/> Video</span></div>
    <div className="feed-card-content"><div className="feed-card-categories">{Array.isArray(item.Category)?item.Category.join(" · "):item.Category}</div><h3>{title}</h3>
    <div className="feed-card-btn"><span className="view-btn">View prompt</span>{typeof item.views==="number"&&<span className="feed-views"><Eye size={15}/>{item.views.toLocaleString()}</span>}</div></div>
  </Link>;
}
