import {useEffect,useRef} from "react";
import API from "../api";
function safeUrl(value){try{const u=new URL(value);return ["http:","https:"].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
export default function AdCard({ad}){
  const adRef=useRef(null);
  const id=ad?._id;
  useEffect(()=>{
    if(!id||!adRef.current||typeof IntersectionObserver==="undefined")return;
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting){observer.disconnect();API.post(`/api/ads/${id}/view`).catch(()=>{});}
    },{threshold:0.5});
    observer.observe(adRef.current);
    return()=>observer.disconnect();
  },[id]);
  const destination=safeUrl(ad?.redirectUrl);
  if(!destination)return null;
  return <a ref={adRef} className="ad-card" href={destination} target="_blank" rel="noopener noreferrer sponsored" onClick={()=>API.post(`/api/ads/${id}/click`).catch(()=>{})}>
    <div className="ad-image-wrapper"><span className="ad-badge">Sponsored</span><img className="ad-image" src={safeUrl(ad.imageUrl)||undefined} alt={ad.title||"Advertisement"} loading="lazy" decoding="async"/></div>
    <div className="ad-content"><h3 className="ad-title">{ad.title}</h3><span className="ad-btn">{ad.btn||"Learn more"}</span></div>
  </a>;
}
