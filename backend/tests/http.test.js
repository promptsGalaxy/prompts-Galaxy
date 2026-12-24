const test=require("node:test");
const assert=require("node:assert/strict");
const {createApp}=require("../app");
test("HTTP routing, malformed input, admin protection and offline health",async t=>{
  const server=createApp().listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base="http://127.0.0.1:"+server.address().port;
  const request=(path,options)=>fetch(base+path,options);
  const health=await request("/health");
  assert.equal(health.status,503);
  assert.deepEqual(await health.json(),{status:"unavailable"});
  assert.equal(health.headers.get("cache-control"),"no-store");
  assert.match(health.headers.get("x-request-id"),/^[0-9a-f-]{36}$/);
  assert.equal(health.headers.get("x-content-type-options"),"nosniff");
  assert.equal(health.headers.get("x-powered-by"),null);
  const invalid=await request("/api/prompts/not-an-id");
  assert.equal(invalid.status,400);
  assert.equal((await request("/api/feed?limit=-1")).status,400);
  assert.equal((await request("/api/feed?mediaType=invalid")).status,400);
  assert.equal((await request("/api/prompts",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"})).status,401);
  assert.equal((await request("/api/media/worker-ticket",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"})).status,401);
  assert.equal((await request("/api/saved")).status,401);
  for(const [path,method] of [["/api/admin/overview","GET"],["/api/admin/users","GET"],["/api/admin/ads","GET"],["/api/admin/ads","POST"],["/api/admin/ads/0123456789abcdef01234567","PUT"],["/api/admin/ads/0123456789abcdef01234567/status","PUT"],["/api/admin/ads/0123456789abcdef01234567","DELETE"]]){
    const response=await request(path,{method});
    assert.equal(response.status,401);
    assert.equal(response.headers.get("cache-control"),"no-store");
  }
  assert.equal((await request("/something-unmapped")).status,404);
  assert.equal((await request("/api/prompts",{method:"POST",headers:{"Content-Type":"application/json"},body:"{"})).status,400);
});
