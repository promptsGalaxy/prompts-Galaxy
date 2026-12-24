const test = require("node:test");
const assert = require("node:assert/strict");
const { createFeedCache } = require("../services/feedCache");

const image = {mediaType:"image",limit:"24"};
const video = {mediaType:"video"};

test("public feed caches image/video separately, coalesces reads and expires",async()=>{
  let now=100;
  const cache=createFeedCache({now:()=>now,ttlMs:30});
  let calls=0;
  const load=async()=>++calls;
  const [first,second]=await Promise.all([cache.get(image,load),cache.get({mediaType:"image"},load)]);
  assert.equal(first,1);
  assert.equal(second,1);
  assert.equal(calls,1);
  assert.equal(await cache.get(video,load),2);
  now=129;
  assert.equal(await cache.get(image,load),1);
  now=130;
  assert.equal(await cache.get(image,load),3);
});

test("monitor probes, pagination, invalid and filtered queries bypass the cache",async()=>{
  const cache=createFeedCache();
  let calls=0;
  for(const query of [
    {mediaType:"image",limit:"1"}, {...image,before:"cursor"},
    {...image,category:"men"}, {...image,search:"example"},
    {mediaType:"image",limit:"-1"}, {mediaType:["image"]}, {},
  ]){
    const load=async()=>++calls;
    const a=await cache.get(query,load);
    assert.equal(await cache.get(query,load),a+1);
  }
});

test("failed reads are not cached and invalidation cannot restore outdated pending values",async()=>{
  const cache=createFeedCache();
  await assert.rejects(cache.get(image,async()=>{throw new Error("offline");}),/offline/);
  let complete;
  const old=cache.get(image,()=>new Promise(resolve=>{complete=resolve;}));
  await Promise.resolve();
  cache.clear();
  assert.equal(await cache.get(image,async()=>"new"),"new");
  complete("old");
  assert.equal(await old,"old");
  assert.equal(await cache.get(image,async()=>"unexpected"),"new");
  cache.clear();
  assert.equal(await cache.get(image,async()=>"updated"),"updated");
});

test("publicFeed wiring caches first page and clears it on prompt-cache invalidation",async t=>{
  const Prompt=require("../Prompt");
  const {publicFeed,invalidatePromptCaches}=require("../services/promptQueries");
  invalidatePromptCaches();
  t.after(invalidatePromptCaches);
  let calls=0;
  const queryBuilder={
    select(){return this;},sort(){return this;},limit(){return this;},lean(){return this;},
    async maxTimeMS(){return [{_id:String(++calls)}];},
  };
  t.mock.method(Prompt,"find",()=>queryBuilder);
  assert.equal((await publicFeed(image)).prompts[0]._id,"1");
  assert.equal((await publicFeed(image)).prompts[0]._id,"1");
  assert.equal((await publicFeed({mediaType:"image",limit:"1"})).prompts[0]._id,"2");
  invalidatePromptCaches();
  assert.equal((await publicFeed(image)).prompts[0]._id,"3");
});
