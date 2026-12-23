import {useEffect,useState} from "react";
import API from "../api";
export default function useAdminData(path,revision=0){
  const [result,setResult]=useState(null);
  useEffect(()=>{
    const controller=new AbortController();
    API.get(path,{signal:controller.signal}).then(({data})=>{
      if(!controller.signal.aborted)setResult({path,revision,data,error:""});
    }).catch(e=>{
      if(!controller.signal.aborted)setResult({path,revision,data:null,error:e.response?.data?.message||"Could not load this section. Please retry."});
    });
    return()=>controller.abort();
  },[path,revision]);
  const current=result?.path===path&&result?.revision===revision;
  return {data:current?result.data:null,error:current?result.error:"",loading:!current};
}
