import {Link} from "react-router-dom";
import AdaptiveImage from "./AdaptiveImage";
export default function ImageCard({item}){
  return <Link className="feed-card" to={`/prompt/${item.slug||item._id}`}>
    <AdaptiveImage item={item} alt={item.description?.slice(0,100)||item.Prompt?.slice(0,100)||"AI image prompt"} loading="lazy" decoding="async"/>
    <div className="feed-card-categories">{Array.isArray(item.Category)?item.Category.join(" · "):item.Category}</div>
    <div className="feed-card-btn"><span className="view-btn">View prompt</span></div>
  </Link>;
}
