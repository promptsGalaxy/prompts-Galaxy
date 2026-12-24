const test=require("node:test");
const assert=require("node:assert/strict");
const {EventEmitter}=require("node:events");
const {probeDatabase}=require("../services/health");
const {requestDiagnostics,errorMetadata}=require("../utils/requestDiagnostics");
const {handleError}=require("../utils/validation");

test("health requires a real Mongo ping with a bounded operation timeout",async()=>{
  assert.deepEqual(await probeDatabase({readyState:0}),{ready:false,error:{name:"DatabaseUnavailable"}});
  const db={async command(command,options){
    assert.deepEqual(command,{ping:1});
    assert.deepEqual(options,{timeoutMS:2000});
  }};
  assert.deepEqual(await probeDatabase({readyState:1,db}),{ready:true});
  db.command=async()=>{throw Object.assign(new Error("mongodb://username:password@internal"),{name:"MongoNetworkError",code:89});};
  assert.deepEqual(await probeDatabase({readyState:1,db}),{ready:false,error:{name:"MongoNetworkError",code:89}});
});

test("request diagnostics include safe route and timing, never parameters or error messages",t=>{
  const error=Object.assign(new Error("secret-token"),{name:"MongoNetworkError",code:89});
  const req={method:"GET",route:{path:"/api/prompts/:id"},url:"/api/prompts/secret?token=secret-token"};
  const res=new EventEmitter();
  Object.assign(res,{locals:{},statusCode:503,writableFinished:true,set(name,value){this[name]=value;}});
  const logs=[];
  t.mock.method(console,"error",line=>logs.push(JSON.parse(line)));
  requestDiagnostics(req,res,()=>{});
  res.locals.apiError=errorMetadata(error);
  res.emit("finish");
  res.emit("close");
  assert.equal(logs.length,1);
  assert.equal(logs[0].route,"/api/prompts/:id");
  assert.equal(logs[0].requestId,res["X-Request-Id"]);
  assert.equal(logs[0].status,503);
  assert.deepEqual(logs[0].error,{name:"MongoNetworkError",code:89});
  assert.equal(JSON.stringify(logs).includes("secret"),false);
});

test("temporary Mongo network and execution timeout errors return a safe 503",()=>{
  for(const err of [
    Object.assign(new Error("secret"),{name:"MongoNetworkError"}),
    Object.assign(new Error("secret"),{name:"MongoServerError",code:50}),
  ]){
    const res={locals:{},status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}};
    handleError(res,err);
    assert.equal(res.statusCode,503);
    assert.equal(JSON.stringify(res.body).includes("secret"),false);
    assert.equal(res.body.message,"Service temporarily unavailable. Please try again.");
  }
});
