const test=require("node:test");
const assert=require("node:assert/strict");
const {validateAd,activeAds}=require("../services/adData");
const valid={title:"Campaign",advertiser:"Example",imageUrl:"https://example.com/image.jpg",redirectUrl:"https://example.com",btn:"Visit",priority:3,active:true,startDate:null,endDate:null};
test("ad validation allows campaign fields but not client-controlled counters",()=>{
  const ad=validateAd({...valid,views:999,clicks:999});
  assert.equal(ad.title,"Campaign");
  assert.equal(ad.priority,3);
  assert.equal(ad.views,undefined);
  assert.equal(ad.clicks,undefined);
  assert.equal(ad.startDate,null);
  for(const bad of [{priority:11},{active:"true"},{redirectUrl:"javascript:alert(1)"},{imageUrl:"https://user:pass@example.com"},{title:" "},{startDate:"bogus"},{startDate:"2026-12-24T00:00:00Z",endDate:"2026-12-23T00:00:00Z"}]){
    assert.throws(()=>validateAd({...valid,...bad}),{status:400});
  }
  const now=new Date();
  assert.deepEqual(activeAds(now),{active:true,$and:[{$or:[{startDate:null},{startDate:{$lte:now}}]},{$or:[{endDate:null},{endDate:{$gte:now}}]}]});
});

test("admin user directory is role protected and excludes credential material",async t=>{
  const {createApp}=require("../app");
  const {Session,User}=require("../models/account");
  const {adminCredentialVersion}=require("../services/credentials");
  const oldAdmin=process.env.ADMIN_EMAIL;
  process.env.ADMIN_EMAIL="admin@example.test";
  t.after(()=>{if(oldAdmin===undefined)delete process.env.ADMIN_EMAIL;else process.env.ADMIN_EMAIL=oldAdmin;});
  let role="user",selected,filter;
  t.mock.method(Session,"findOne",()=>({populate:()=>({lean:async()=>({role,credentialVersion:adminCredentialVersion(),user:{_id:"person",email:role==="admin"?"admin@example.test":"member@example.test",emailVerified:true,sessionVersion:0}})})}));
  const chain={select(value){selected=value;return this;},sort(){return this;},skip(){return this;},limit(){return this;},lean:async()=>[{_id:"member",email:"member@example.test",emailVerified:true,passwordHash:"never expose",actionHash:"never expose"}]};
  t.mock.method(User,"find",query=>{filter=query;return chain;});
  t.mock.method(User,"countDocuments",async()=>1);
  const server=createApp().listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url="http://127.0.0.1:"+server.address().port+"/api/admin/";
  const headers={Authorization:"Bearer "+"a".repeat(64)};
  for(const path of ["users","overview","ads"]){
    assert.equal((await fetch(url+path,{headers})).status,403);
  }
  role="admin";
  const response=await fetch(url+"users?q=%2E%2A&status=verified",{headers});
  assert.equal(response.status,200);
  assert.equal(response.headers.get("cache-control"),"no-store");
  const body=await response.json();
  assert.deepEqual(body.users,[{_id:"member",email:"member@example.test",emailVerified:true}]);
  assert.equal(selected,"_id email emailVerified createdAt");
  assert.equal(filter.email.$ne,"admin@example.test");
  assert.equal(filter.$and[0].email.$regex,"\\.\\*");
  assert.equal(filter.emailVerified,true);
});

test("ad CRUD requires admin role and updates only allowed campaign fields",async t=>{
  const {createApp}=require("../app");
  const {Session}=require("../models/account");
  const Ad=require("../Ad");
  const {adminCredentialVersion}=require("../services/credentials");
  const old=process.env.ADMIN_EMAIL;process.env.ADMIN_EMAIL="admin@example.test";
  t.after(()=>{if(old===undefined)delete process.env.ADMIN_EMAIL;else process.env.ADMIN_EMAIL=old;});
  let role="user",record;
  const id="0123456789abcdef01234567";
  t.mock.method(Session,"findOne",()=>({populate:()=>({lean:async()=>({role,credentialVersion:adminCredentialVersion(),user:{_id:"account",email:role==="admin"?"admin@example.test":"user@example.test",emailVerified:true}})})}));
  t.mock.method(Ad,"create",async data=>(record={...data,_id:id,views:0,clicks:0}));
  t.mock.method(Ad,"findByIdAndUpdate",async (target,update)=>target===id&&record?(record={...record,...update.$set}):null);
  t.mock.method(Ad,"findByIdAndDelete",async target=>{if(target!==id)return null;const previous=record;record=null;return previous;});
  const server=createApp().listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url="http://127.0.0.1:"+server.address().port+"/api/admin/ads";
  const request=(path,method,body)=>fetch(url+path,{method,headers:{Authorization:"Bearer "+"b".repeat(64),"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
  assert.equal((await request("","POST",valid)).status,403);
  assert.equal((await request("/"+id,"PUT",valid)).status,403);
  assert.equal((await request("/"+id+"/status","PUT",{active:false})).status,403);
  assert.equal((await request("/"+id,"DELETE")).status,403);
  role="admin";
  assert.equal((await request("","POST",{...valid,redirectUrl:"file:///etc/passwd"})).status,400);
  assert.equal((await request("","POST",{...valid,views:500})).status,201);
  assert.equal(record.views,0);
  record.views=20;record.clicks=3;
  assert.equal((await request("/"+id,"PUT",{...valid,title:"Renamed",views:0})).status,200);
  assert.equal(record.title,"Renamed");assert.equal(record.views,20);assert.equal(record.clicks,3);
  assert.equal((await request("/"+id+"/status","PUT",{active:false})).status,200);
  assert.equal(record.active,false);assert.equal(record.views,20);
  assert.equal((await request("/"+id+"/status","PUT",{active:"false"})).status,400);
  assert.equal((await request("/"+id,"DELETE")).status,200);
  assert.equal(record,null);
  assert.equal((await request("/"+id,"DELETE")).status,404);
});
