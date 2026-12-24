import {useEffect,useState} from "react";
import {getPublicWithRetry} from "../api";
export default function useAds(){
  const [ads,setAds]=useState([]);
  useEffect(()=>{
    const controller=new AbortController();
    getPublicWithRetry("/api/ads",{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted&&Array.isArray(data))setAds(data);}).catch(error=>{if(!controller.signal.aborted)console.warn("Ads request failed",{status:error.response?.status,code:error.code,requestId:error.response?.headers?.["x-request-id"]});});
    return()=>controller.abort();
  },[]);
  return ads;
}
