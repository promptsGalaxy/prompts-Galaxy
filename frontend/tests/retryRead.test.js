import test from "node:test";
import assert from "node:assert/strict";
import { retryRead } from "../src/utils/retryRead.js";

test("public GET retries once after a transient connection or server error", async () => {
  for (const error of [{code:"ERR_NETWORK"},{code:"ECONNABORTED"},{response:{status:503}}]) {
    let calls=0;
    const result=await retryRead(async()=>{
      if(++calls===1)throw error;
      return "loaded";
    },{delayMs:0});
    assert.equal(result,"loaded");
    assert.equal(calls,2);
  }
});

test("retry is bounded and skips permanent, rate limit and canceled errors",async()=>{
  for(const [error,expected] of [
    [{response:{status:429}},1],
    [{response:{status:401}},1],
    [{response:{status:400}},1],
    [{code:"ERR_CANCELED"},1],
    [new TypeError("invalid data"),1],
    [{response:{status:502}},2],
    [{code:"ETIMEDOUT"},2],
  ]){
    let calls=0;
    await assert.rejects(retryRead(async()=>{calls++;throw error;},{delayMs:0}),e=>e===error);
    assert.equal(calls,expected);
  }
});

test("aborted navigation cancels a pending retry and skips already aborted reads",async()=>{
  const controller=new AbortController();
  let calls=0;
  const promise=retryRead(async()=>{
    calls++;
    throw {code:"ERR_NETWORK"};
  },{signal:controller.signal,delayMs:1000});
  const timer=setTimeout(()=>controller.abort(),5);
  try {
    await assert.rejects(promise,{name:"AbortError"});
    assert.equal(calls,1);
    await assert.rejects(retryRead(async()=>{calls++;},{signal:controller.signal}),{name:"AbortError"});
    assert.equal(calls,1);
  } finally {clearTimeout(timer);}
});
