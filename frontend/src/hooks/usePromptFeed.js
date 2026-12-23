import {useCallback,useEffect,useRef,useState} from "react";
import API from "../api";

export default function usePromptFeed(endpoint, key, value) {
  const [items,setItems]=useState([]);
  const [cursor,setCursor]=useState(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const request=useRef(null);
  const load=useCallback(async(before=null)=>{
    request.current?.abort();
    const controller=new AbortController();
    request.current=controller;
    setLoading(true);setError("");
    try {
      const params={[key]:value,limit:24,...(before?{before}:{})};
      const {data}=await API.get(endpoint,{params,signal:controller.signal});
      if(controller.signal.aborted)return;
      setItems(previous=>before?[...new Map([...previous,...data.prompts].map(item=>[item._id,item])).values()]:data.prompts);
      setCursor(data.nextCursor);
    }catch(error){
      if(!controller.signal.aborted)setError(error.response?.status===429?"Too many requests. Please wait a moment.":"Could not load prompts. Please try again.");
    }finally{
      if(!controller.signal.aborted)setLoading(false);
    }
  },[endpoint,key,value]);
  useEffect(()=>{
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Reset request state when the resource changes.
    setItems([]);setCursor(null);
    if(value)void load();
    else {setLoading(false);setError("");}
    return()=>request.current?.abort();
  },[load,value]);
  return {items,loading,error,cursor,loadMore:()=>load(cursor),retry:()=>load(items.length?cursor:null)};
}
