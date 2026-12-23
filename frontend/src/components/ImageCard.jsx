import {Link} from "react-router-dom";
import {Image as ImageIcon,Eye} from "lucide-react";
import AdaptiveImage from "./AdaptiveImage";
export default function ImageCard({item}){
  const title=item.description?.trim()||item.Prompt?.trim()||"AI image prompt";
  return <Link className="feed-card" to={`/prompt/${item.slug||item._id}`}>
    <div className="feed-media"><AdaptiveImage item={item} alt={title.slice(0,100)} loading="lazy" decoding="async"/><span className="feed-media-type"><ImageIcon size={14}/> Image</span></div>
    <div className="feed-card-content"><div className="feed-card-categories">{Array.isArray(item.Category)?item.Category.join(" · "):item.Category}</div><h3>{title}</h3>
    <div className="feed-card-btn"><span className="view-btn">View prompt</span>{typeof item.views==="number"&&<span className="feed-views"><Eye size={15}/>{item.views.toLocaleString()}</span>}</div></div>
  </Link>;
}
