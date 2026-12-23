import {useEffect,useState} from "react";
import API from "../api";
export default function useAds(){
  const [ads,setAds]=useState([]);
  useEffect(()=>{
    const controller=new AbortController();
    API.get("/api/ads",{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted&&Array.isArray(data))setAds(data);}).catch(()=>{});
    return()=>controller.abort();
  },[]);
  return ads;
}
