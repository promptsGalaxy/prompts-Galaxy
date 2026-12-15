import {useEffect,useState} from "react";

function connection(){return typeof navigator==="undefined"?undefined:navigator.connection||navigator.mozConnection||navigator.webkitConnection;}
function tier(){
  const c=connection();
  if(c?.saveData||["slow-2g","2g"].includes(c?.effectiveType)||typeof c?.downlink==="number"&&c.downlink>0&&c.downlink<1)return "low";
  if(c?.effectiveType==="3g"||typeof c?.downlink==="number"&&c.downlink>0&&c.downlink<3)return "medium";
  if(c?.effectiveType==="4g"||typeof c?.downlink==="number"&&c.downlink>=3)return "high";
  return "medium"; // Safari/Firefox or unavailable network estimates.
}
function candidates(item,quality,detail){
  const source=item?.mediaUrl;
  const v=item?.imageVariants;
  if(!v||v.source!==source)return [source].filter(Boolean);
  const desired=quality==="low"?["low","medium","high"]:quality==="medium"?(detail?["medium","low","high"]:["medium","low","high"]):detail?["high","medium","low"]:["medium","high","low"];
  return [...new Set([...desired.map(k=>v[k]),source].filter(Boolean))];
}
function AdaptiveImageInstance({item,detail=false,onError,...props}){
  const [quality,setQuality]=useState(tier);
  const [failed,setFailed]=useState([]);
  useEffect(()=>{
    const c=connection();
    const change=()=>setQuality(tier());
    c?.addEventListener?.("change",change);
    change();
    return()=>c?.removeEventListener?.("change",change);
  },[]);
  const options=candidates(item,quality,detail);
  const src=options.find(url=>!failed.includes(url))||options.at(-1);
  return <img {...props} src={src} onError={event=>{
    if(src&&!failed.includes(src)&&options.some(url=>url!==src&&!failed.includes(url)))setFailed(old=>[...old,src]);
    else onError?.(event);
  }}/>;
}
export default function AdaptiveImage(props){
  const {item}=props;
  return <AdaptiveImageInstance key={JSON.stringify([item?.mediaUrl,item?.imageVariants])} {...props}/>;
}
