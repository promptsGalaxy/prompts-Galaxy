import test from "node:test";
import assert from "node:assert/strict";
import {requestSavedPage} from "../src/utils/savedPage.js";

test("saved page loads just the requested authenticated page",async()=>{
  const payload={prompts:[{_id:"second"}],page:2,total:25,totalPages:2};
  const signal=new AbortController().signal;
  const data=await requestSavedPage(async(path,options)=>{
    assert.equal(path,"/api/saved/page");
    assert.deepEqual(options,{params:{page:2,limit:24},signal});
    return {data:payload};
  },{page:2,signal});
  assert.equal(data,payload);
});

test("saved page remains compatible while an older backend is deployed",async()=>{
  const requests=[];
  const result=await requestSavedPage(async(path)=>{
    requests.push(path);
    if(path.endsWith("/page"))throw {response:{status:400}};
    return {data:Array.from({length:25},(_,i)=>({_id:i+1}))};
  },{page:2});
  assert.deepEqual(requests,["/api/saved/page","/api/saved"]);
  assert.deepEqual(result,{prompts:[{_id:25}],page:2,total:25,totalPages:2});
});

test("saved page does not fall back after unauthorized, network or canceled requests",async()=>{
  for(const error of [{response:{status:401}},{code:"ERR_NETWORK"},{code:"ERR_CANCELED"}]){
    let calls=0;
    await assert.rejects(requestSavedPage(async()=>{calls++;throw error;},{page:1}),actual=>actual===error);
    assert.equal(calls,1);
  }
});
