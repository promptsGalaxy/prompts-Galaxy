const test=require("node:test");
const assert=require("node:assert/strict");
const {createApp}=require("../app");
const {User,Session}=require("../models/account");
const RateWindow=require("../models/RateWindow");
const EmailSettings=require("../models/EmailSettings");
const {hash,verify,passwordHash}=require("../services/credentials");

// Small in-memory stand-in for the exact Mongo filters/updates used in signup.
// Tests exercise actual routes, code generation, hashing and session issuance.
function matches(doc,filter){
  if(!doc)return false;
  return Object.entries(filter).every(([name,expected])=>{
    if(name==="$or")return expected.some(f=>matches(doc,f));
    const value=doc[name];
    if(expected&&typeof expected==="object"&&!(expected instanceof Date)){
      return Object.entries(expected).every(([op,want])=>{
        if(op==="$ne")return value!==want;
        if(op==="$exists")return (value!==undefined)===want;
        if(op==="$lt")return value<want;
        if(op==="$lte")return value<=want;
        if(op==="$gt")return value>want;
        throw new Error("Unsupported test operator "+op);
      });
    }
    return value===expected;
  });
}
const clone=value=>structuredClone(value);
function setup(t){
  const values={ADMIN_EMAIL:"admin@example.test",ADMIN_PASSWORD:"TestAdminPassword123",BREVO_API_KEY:"fake-test-key",BREVO_SENDER_EMAIL:"sender@example.test",PUBLIC_SITE_URL:"https://example.test"};
  const old=Object.fromEntries(Object.keys(values).map(k=>[k,process.env[k]]));Object.assign(process.env,values);
  t.after(()=>{for(const [k,v] of Object.entries(old)){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
  const records=new Map(),sessions=[],delivery=[];
  const find=filter=>[...records.values()].find(doc=>matches(doc,filter));
  function update(filter,changes,options={}){
    let doc=find(filter);
    if(!doc&&options.upsert){
      doc={_id:filter.email,email:filter.email,emailVerified:false,sessionVersion:0,saved:[]};
      records.set(doc.email,doc);Object.assign(doc,changes.$setOnInsert);
    }
    if(!doc)return null;
    Object.assign(doc,changes.$set||{});
    for(const [key,n] of Object.entries(changes.$inc||{}))doc[key]=(doc[key]||0)+n;
    for(const key of Object.keys(changes.$unset||{}))delete doc[key];
    return clone(doc);
  }
  t.mock.method(User,"updateOne",async(filter,changes,options)=>({matchedCount:update(filter,changes,options)?1:0}));
  t.mock.method(User,"findOneAndUpdate",async(filter,changes,options)=>update(filter,changes,options));
  t.mock.method(User,"findOne",filter=>{
    const result=clone(find(filter)||null);
    return {select(){return this;},lean:async()=>result,then(resolve,reject){return Promise.resolve(result).then(resolve,reject);}};
  });
  t.mock.method(User,"exists",async filter=>Boolean(find(filter)));
  t.mock.method(Session,"create",async data=>{sessions.push(data);return data;});
  t.mock.method(Session,"deleteMany",async()=>({}));
  t.mock.method(Session,"findOne",filter=>({populate:()=>({lean:async()=>{
    const session=sessions.find(doc=>matches(doc,filter));
    return session?{...session,user:records.get(session.user)}:null;
  }})}));
  t.mock.method(RateWindow,"findOneAndUpdate",()=>({lean:async()=>({count:1,expiresAt:new Date(Date.now()+60000)})}));
  t.mock.method(EmailSettings,"findById",()=>({select:()=>({lean:async()=>null})}));
  const realFetch=global.fetch;
  t.mock.method(global,"fetch",async(url,options)=>{
    if(String(url).startsWith("http://127.0.0.1:"))return realFetch(url,options);
    const body=JSON.parse(options.body);delivery.push(body);
    return {ok:true,status:201};
  });
  return {records,sessions,delivery,realFetch};
}
test("registration OTP binds the chosen password, limits wrong guesses, expires, resends and creates one login",async t=>{
  const {records,sessions,delivery,realFetch}=setup(t);
  const server=createApp().listen(0,"127.0.0.1");await new Promise(resolve=>server.once("listening",resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base="http://127.0.0.1:"+server.address().port;
  const email="member@example.test",password="NewPassword123";
  const send=(path,body={})=>realFetch(base+"/api/auth/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,...body})});
  const latestCode=()=>delivery.at(-1).textContent.match(/code is (\d{6})/)[1];
  const loginBefore=await send("login",{password});assert.equal(loginBefore.status,401);
  assert.equal((await send("register")).status,400);
  const first=await send("register",{password});assert.equal(first.status,200);
  const payload=await first.json(),challenge=payload.challenge;assert.match(challenge,/^[a-f0-9]{64}$/);
  const code=latestCode();assert.equal(payload.token,undefined);assert.equal(payload.otp,undefined);
  const record=records.get(email);assert.equal(record.emailVerified,false);assert.equal(record.passwordHash,undefined);
  assert.notEqual(record.signupPasswordHash,password);assert.ok(await verify(password,record.signupPasswordHash));
  assert.equal(record.signupChallengeHash,hash(challenge));assert.notEqual(record.signupOtpHash,code);assert.ok(!delivery.at(-1).textContent.includes("/verify-email"));assert.ok(!delivery.at(-1).htmlContent.includes("href="));
  assert.equal((await send("login",{password})).status,401);
  assert.equal(sessions.length,0);
  // Neither a stolen code without the browser challenge nor a new password
  // supplied to verification can alter the account.
  assert.equal((await send("verify-registration",{challenge:"a".repeat(64),otp:code})).status,400);
  assert.equal(record.signupAttempts,0);
  const wrong=code==="111111"?"222222":"111111";
  for(let i=0;i<5;i++)assert.equal((await send("verify-registration",{challenge,otp:wrong})).status,400);
  assert.equal(record.signupAttempts,5);
  assert.equal((await send("verify-registration",{challenge,otp:code})).status,400);
  assert.equal(sessions.length,0);
  assert.equal((await send("resend-verification",{challenge})).status,429);
  record.lastMailAt=new Date(Date.now()-61000);
  assert.equal((await send("resend-verification",{challenge})).status,200);assert.equal(record.signupAttempts,0);
  const next=latestCode();
  if(next!==code)assert.equal((await send("verify-registration",{challenge,otp:code})).status,400);
  record.signupOtpExpires=new Date(Date.now()-1000);
  assert.equal((await send("verify-registration",{challenge,otp:next})).status,400);
  record.lastMailAt=new Date(Date.now()-61000);
  assert.equal((await send("resend-verification",{challenge})).status,200);
  const last=latestCode();
  const issuedAfter=Date.now();
  const responses=await Promise.all([send("verify-registration",{challenge,otp:last,password:"AttackerPassword"}),send("verify-registration",{challenge,otp:last})]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,400]);
  const result=await responses.find(r=>r.status===200).json();
  assert.equal(result.user.email,email);assert.equal(result.user.role,"user");assert.match(result.token,/^[a-f0-9]{64}$/);
  assert.equal(record.emailVerified,true);assert.ok(await verify(password,record.passwordHash));assert.ok(!await verify("AttackerPassword",record.passwordHash));
  assert.equal(record.signupPasswordHash,undefined);assert.equal(record.signupOtpHash,undefined);assert.equal(record.signupChallengeHash,undefined);
  assert.equal(sessions.length,1);assert.equal(sessions[0].tokenHash,hash(result.token));
  assert.ok(sessions[0].expiresAt.getTime()>=issuedAfter+30*86400000);
  assert.ok(sessions[0].expiresAt.getTime()<=Date.now()+30*86400000);
  assert.equal((await realFetch(base+"/api/auth/me",{headers:{Authorization:"Bearer "+result.token}})).status,200);
  assert.equal((await send("verify-registration",{challenge,otp:last})).status,400);
  assert.equal((await send("register",{password:"OtherPassword123"})).status,200);
  assert.equal(delivery.length,3);
  assert.ok(await verify(password,record.passwordHash));
  assert.equal((await send("register",{email:"admin@example.test",password})).status,200);
  assert.equal(records.has("admin@example.test"),false);
  assert.equal(delivery.length,3);
});

test("registered user and admin login both issue 30-day sessions and reject expired tokens",async t=>{
  const {records,sessions,realFetch}=setup(t);
  const email="member@example.test",password="TestMemberPassword123";
  records.set(email,{_id:email,email,emailVerified:true,sessionVersion:0,passwordHash:await passwordHash(password)});
  const server=createApp().listen(0,"127.0.0.1");await new Promise(resolve=>server.once("listening",resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base="http://127.0.0.1:"+server.address().port;
  const duration=30*86400000;
  for(const account of [{email,password,role:"user"},{email:"admin@example.test",password:"TestAdminPassword123",role:"admin"}]){
    const start=Date.now();
    const response=await realFetch(base+"/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:account.email,password:account.password})});
    assert.equal(response.status,200);
    const data=await response.json(),session=sessions.at(-1);
    assert.equal(data.user.role,account.role);
    assert.equal(session.role,account.role);
    assert.equal(session.tokenHash,hash(data.token));
    assert.ok(session.expiresAt.getTime()>=start+duration);
    assert.ok(session.expiresAt.getTime()<=Date.now()+duration);
    const me=()=>realFetch(base+"/api/auth/me",{headers:{Authorization:"Bearer "+data.token}});
    assert.equal((await me()).status,200);
    // Revoked/expired sessions still require a new login.
    session.expiresAt=new Date(Date.now()-1000);
    assert.equal((await me()).status,401);
  }
});
