const test=require("node:test");
const assert=require("node:assert/strict");
const mongoose=require("mongoose");
const {createApp}=require("../app");
const Prompt=require("../Prompt");
const {Session,User}=require("../models/account");
const RateWindow=require("../models/RateWindow");
const {categories,invalidatePromptCaches}=require("../services/promptQueries");

async function serve(t){
  const server=createApp().listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  return "http://127.0.0.1:"+server.address().port;
}

test("keyword searches share the same rate limiter on legacy and paginated endpoints",async t=>{
  const fixed=Date.now();t.mock.method(Date,"now",()=>fixed);
  let calls=0;
  const buckets=[];
  t.mock.method(RateWindow,"findOneAndUpdate",(filter,change,options)=>{
    calls++;
    buckets.push(filter._id);
    assert.equal(options.returnDocument,"after");
    assert.equal(options.new,undefined);
    assert.equal(options.maxTimeMS,5000);
    return {lean:async()=>({count:91,expiresAt:new Date(Date.now()+60000)})};
  });
  t.mock.method(Prompt,"find",()=>{throw Error("rate-limited query must not run");});
  const base=await serve(t);
  for(const path of ["/api/feed?search=portrait","/api/prompts?search=portrait","/api/search?q=portrait","/api/search/page?q=portrait"]){
    const response=await fetch(base+path);
    assert.equal(response.status,429);
    assert.ok(Number(response.headers.get("retry-after"))>=1);
  }
  assert.equal(calls,4);
  assert.equal(new Set(buckets).size,1);
  assert.equal((await fetch(base+"/api/feed?mediaType=invalid")).status,400);
  assert.equal(calls,4);
});

test("engagement counts a first impression without a separate existence lookup",async t=>{
  const id="0123456789abcdef01234567";
  let dedupe=0,windows=0,updates=0,exists=0,matched=1;
  t.mock.method(RateWindow,"findOneAndUpdate",()=>({
    lean:async()=>({count:++windows%2===1?1:++dedupe,expiresAt:new Date(Date.now()+60000)})
  }));
  t.mock.method(Prompt,"updateOne",async(filter,change,options)=>{
    updates++;assert.equal(filter._id,id);assert.deepEqual(change,{$inc:{views:1}});assert.equal(options.maxTimeMS,5000);
    return {matchedCount:matched};
  });
  t.mock.method(Prompt,"exists",async()=>{exists++;return matched?{_id:id}:null;});
  const base=await serve(t);
  const request=()=>fetch(base+"/api/prompts/"+id+"/view",{method:"POST"});
  assert.deepEqual(await (await request()).json(),{success:true,counted:true});
  assert.equal(updates,1);assert.equal(exists,0);
  assert.deepEqual(await (await request()).json(),{success:true,counted:false});
  assert.equal(updates,1);assert.equal(exists,1);
  matched=0;
  assert.equal((await request()).status,404);
});

test("saved prompts require authentication and paginate saved references in MongoDB",async t=>{
  const userId=new mongoose.Types.ObjectId();
  const ids=[new mongoose.Types.ObjectId(),new mongoose.Types.ObjectId()];
  let projection,queries=0;
  t.mock.method(Session,"findOne",()=>({populate:()=>({lean:async()=>({
    role:"user",user:{_id:userId,email:"test@example.test",emailVerified:true,sessionVersion:0}
  })})}));
  t.mock.method(User,"aggregate",async(pipeline,options)=>{
    assert.equal(String(pipeline[0].$match._id),String(userId));
    projection=pipeline[1].$project;
    assert.equal(options.maxTimeMS,5000);
    queries++;
    return [{ids,total:5}];
  });
  t.mock.method(Prompt,"find",(filter,fields,options)=>{
    assert.deepEqual(filter,{_id:{$in:ids}});assert.equal(options.maxTimeMS,5000);
    return {select(fields){assert.match(fields,/promptItems.title/);return this;},lean:async()=>[
      {_id:ids[1],slug:"second"},{_id:ids[0],slug:"first"}
    ]};
  });
  const base=await serve(t);
  const headers={Authorization:"Bearer "+"a".repeat(64)};
  assert.equal((await fetch(base+"/api/saved/page")).status,401);
  const response=await fetch(base+"/api/saved/page?page=2&limit=2",{headers});
  assert.equal(response.status,200);
  assert.equal(response.headers.get("cache-control"),"no-store");
  const data=await response.json();
  assert.equal(data.page,2);assert.equal(data.total,5);assert.equal(data.totalPages,3);
  assert.deepEqual(data.prompts.map(p=>p.slug),["first","second"]);
  assert.deepEqual(projection.ids.$slice,[{$ifNull:["$saved",[]]},2,2]);
  const legacy=await fetch(base+"/api/saved",{headers});
  assert.ok(Array.isArray(await legacy.json()));assert.equal(projection.ids.$slice[2],50);
  assert.equal((await fetch(base+"/api/saved/page?page=0",{headers})).status,400);
  assert.equal(queries,2);
});

test("category aggregations coalesce and a prompt write invalidates an in-flight cache",async t=>{
  invalidatePromptCaches();t.after(invalidatePromptCaches);
  let release,queries=0;
  t.mock.method(Prompt,"aggregate",()=>({
    option(options){
      assert.equal(options.maxTimeMS,5000);
      if(++queries===1)return new Promise(resolve=>{release=resolve;});
      return Promise.resolve([{_id:"new category",count:2}]);
    }
  }));
  const a=categories(),b=categories();
  assert.equal(queries,1);
  invalidatePromptCaches();
  const fresh=await categories();
  release([{_id:"old category",count:1}]);
  assert.equal((await a)[0].slug,"old-category");
  assert.equal((await b)[0].slug,"old-category");
  assert.equal(fresh[0].slug,"new-category");
  assert.equal((await categories())[0].slug,"new-category");
  assert.equal(queries,2);
});

test("proxy trust defaults safely and only accepts explicit bounded hop counts",t=>{
  const original=process.env.TRUST_PROXY_HOPS;
  t.after(()=>{if(original===undefined)delete process.env.TRUST_PROXY_HOPS;else process.env.TRUST_PROXY_HOPS=original;});
  t.mock.method(console,"warn",()=>{});
  for(const value of ["0","true","6"," 1","invalid"]){
    process.env.TRUST_PROXY_HOPS=value;
    assert.equal(createApp().get("trust proxy"),false);
  }
  process.env.TRUST_PROXY_HOPS="1";
  assert.equal(createApp().get("trust proxy"),1);
});
