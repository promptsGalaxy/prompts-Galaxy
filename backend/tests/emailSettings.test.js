const test=require("node:test");
const assert=require("node:assert/strict");
const EmailSettings=require("../models/EmailSettings");
const {getEmailSettings,setEmailProvider,checkMailConfig}=require("../services/emailSettings");
const {sendAccountMail}=require("../mailer");
const {hash,adminCredentialVersion}=require("../services/credentials");

function setupEnv(t){
  const values={ADMIN_EMAIL:"admin@example.test",BREVO_API_KEY:"fake-brevo-key",BREVO_SENDER_EMAIL:"brevo@example.test",RESEND_API_KEY:"fake-resend-key",RESEND_SENDER_EMAIL:"resend@example.test",PUBLIC_SITE_URL:"https://example.test"};
  const prior=Object.fromEntries(Object.keys(values).map(key=>[key,process.env[key]]));
  Object.assign(process.env,values);
  t.after(()=>{for(const [key,value] of Object.entries(prior)){if(value===undefined)delete process.env[key];else process.env[key]=value;}});
}
function mockSettings(t){
  let record=null;
  t.mock.method(EmailSettings,"findById",id=>{
    assert.equal(id,"account-email");
    return {select(fields){assert.equal(fields,"provider");return this;},lean:async()=>record};
  });
  const update=t.mock.method(EmailSettings,"findOneAndUpdate",async(filter,changes,options)=>{
    assert.deepEqual(filter,{_id:"account-email"});
    assert.deepEqual(Object.keys(changes.$set),["provider"]);
    assert.equal(options.runValidators,true);
    assert.equal(options.returnDocument,"after");
    assert.equal(options.new,undefined);
    record={provider:changes.$set.provider};
    return record;
  });
  return {update};
}

test("Brevo is default; Resend selection persists and missing configuration cannot replace it",async t=>{
  setupEnv(t);
  const {update}=mockSettings(t);
  const initial=await getEmailSettings();
  assert.equal(initial.provider,"brevo");
  assert.equal(initial.providers.length,2);
  assert.ok(initial.providers.every(provider=>provider.configured));
  assert.ok(!JSON.stringify(initial).includes("fake-brevo-key"));
  assert.ok(!JSON.stringify(initial).includes("fake-resend-key"));
  assert.equal((await checkMailConfig()).provider,"brevo");
  assert.equal((await setEmailProvider("resend")).provider,"resend");
  assert.equal((await getEmailSettings()).provider,"resend");
  assert.equal((await checkMailConfig()).key,"fake-resend-key");
  await assert.rejects(setEmailProvider("unknown"),{status:400});
  delete process.env.BREVO_API_KEY;
  await assert.rejects(setEmailProvider("brevo"),{status:409});
  assert.equal(update.mock.callCount(),1);
  const status=await getEmailSettings();
  assert.equal(status.provider,"resend");
  assert.deepEqual(status.providers[0].missing,["BREVO_API_KEY"]);
  delete process.env.RESEND_API_KEY;
  await assert.rejects(checkMailConfig(),{status:409});
  assert.equal((await getEmailSettings()).provider,"resend");
});

test("both email providers send the same token links with their correct API format and no silent fallback",async t=>{
  setupEnv(t);
  mockSettings(t);
  const calls=[];
  let fail=false;
  t.mock.method(global,"fetch",async(url,options)=>{
    calls.push({url,headers:options.headers,method:options.method,body:JSON.parse(options.body),signal:options.signal});
    return {ok:!fail,status:fail?429:201};
  });
  const token="a".repeat(64),recipient="member@example.test";
  for(const provider of ["brevo","resend"]){
    await setEmailProvider(provider);
    for(const purpose of ["verify","reset"]){
      const config=await checkMailConfig();
      await sendAccountMail(recipient,token,purpose,config);
      const call=calls.at(-1);
      assert.equal(call.method,"POST");
      assert.ok(call.signal instanceof AbortSignal);
      const link="https://example.test/"+(purpose==="verify"?"verify-email":"reset-password")+"#token="+token;
      const text=call.body.textContent??call.body.text,html=call.body.htmlContent??call.body.html;
      assert.ok(text.includes(link));
      assert.ok(html.includes(link));
      assert.ok(text.includes(purpose==="verify"?"24 hours":"30 minutes"));
      assert.ok(!JSON.stringify(call.body).includes(config.key));
      if(provider==="brevo"){
        assert.equal(call.url,"https://api.brevo.com/v3/smtp/email");
        assert.equal(call.headers["api-key"],"fake-brevo-key");
        assert.deepEqual(call.body.sender,{name:"MVR Prompts",email:"brevo@example.test"});
        assert.deepEqual(call.body.to,[{email:recipient}]);
      }else{
        assert.equal(call.url,"https://api.resend.com/emails");
        assert.equal(call.headers.Authorization,"Bearer fake-resend-key");
        assert.equal(call.body.from,"MVR Prompts <resend@example.test>");
        assert.deepEqual(call.body.to,[recipient]);
      }
    }
  }
  // The request captures its provider before the admin changes the setting.
  const captured=await checkMailConfig();
  await setEmailProvider("brevo");
  await sendAccountMail(recipient,token,"verify",captured);
  assert.equal(calls.at(-1).url,"https://api.resend.com/emails");
  fail=true;
  const previous=calls.length;
  await assert.rejects(sendAccountMail(recipient,token,"verify"),/brevo email request failed: 429/);
  assert.equal(calls.length,previous+1);
  assert.equal(calls.at(-1).url,"https://api.brevo.com/v3/smtp/email");
});

test("only admins can switch provider; signup, resend verification and reset use the saved selection",async t=>{
  setupEnv(t);
  const {update}=mockSettings(t);
  const {createApp}=require("../app");
  const {Session,User}=require("../models/account");
  const RateWindow=require("../models/RateWindow");
  let role="user",lastAction,recipient;
  t.mock.method(Session,"findOne",()=>({populate:()=>({lean:async()=>({role,credentialVersion:adminCredentialVersion(),user:{_id:"account",email:role==="admin"?"admin@example.test":"user@example.test",emailVerified:true}})})}));
  t.mock.method(RateWindow,"findOneAndUpdate",()=>({lean:async()=>({count:1,expiresAt:new Date(Date.now()+60000)})}));
  t.mock.method(User,"updateOne",async()=>({matchedCount:1}));
  t.mock.method(User,"findOneAndUpdate",async(filter,changes)=>{
    recipient=filter.email;lastAction=changes.$set;return {_id:"member",email:filter.email};
  });
  const realFetch=global.fetch;
  const delivery=[];
  t.mock.method(global,"fetch",async(url,options)=>{
    if(String(url).startsWith("http://127.0.0.1:"))return realFetch(url,options);
    delivery.push({url,body:JSON.parse(options.body)});
    return {ok:true,status:201};
  });
  const server=createApp().listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base="http://127.0.0.1:"+server.address().port;
  const admin=(method,body,auth=true)=>realFetch(base+"/api/admin/email-settings",{
    method,headers:{"Content-Type":"application/json",...(auth?{Authorization:"Bearer "+"a".repeat(64)}:{})},...(body?{body:JSON.stringify(body)}:{})
  });
  assert.equal((await admin("GET",null,false)).status,401);
  assert.equal((await admin("PUT",{provider:"resend"},false)).status,401);
  assert.equal((await admin("GET")).status,403);
  assert.equal((await admin("PUT",{provider:"resend"})).status,403);
  assert.equal(update.mock.callCount(),0);
  role="admin";
  const before=await admin("GET");
  assert.equal(before.status,200);
  assert.equal(before.headers.get("cache-control"),"no-store");
  assert.equal((await before.json()).provider,"brevo");
  assert.equal((await admin("PUT",{provider:"invalid"})).status,400);
  const send=(path,body={})=>realFetch(base+"/api/auth/"+path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:"member@example.test",...body})});
  for(const provider of ["brevo","resend","brevo"]){
    const switched=await admin("PUT",{provider,apiKey:"must not be stored"});
    assert.equal(switched.status,200);
    const raw=await switched.text();
    assert.equal(JSON.parse(raw).provider,provider);
    assert.ok(!raw.includes("fake-brevo-key")&&!raw.includes("fake-resend-key")&&!raw.includes("must not be stored"));
    const signup=await send("register",{password:"StrongPass123"});
    assert.equal(signup.status,200);
    const {challenge}=await signup.json();
    const checkOtp=()=>{
      const call=delivery.at(-1);
      assert.equal(call.url,provider==="brevo"?"https://api.brevo.com/v3/smtp/email":"https://api.resend.com/emails");
      assert.equal(recipient,"member@example.test");
      const text=call.body.textContent??call.body.text;
      const code=text.match(/code is ([0-9]{6})/)[1];
      assert.ok(!text.includes("/verify-email"));
      const digest=require("node:crypto").createHmac("sha256",challenge).update("mvr-signup:"+code).digest("hex");
      assert.equal(lastAction.signupOtpHash,digest);
      assert.ok(lastAction.signupOtpExpires>Date.now());
    };
    checkOtp();
    assert.equal((await send("resend-verification",{challenge})).status,200);
    checkOtp();
    assert.equal((await send("forgot-password")).status,200);
    const reset=delivery.at(-1);
    assert.equal(reset.url,provider==="brevo"?"https://api.brevo.com/v3/smtp/email":"https://api.resend.com/emails");
    const token=(reset.body.textContent??reset.body.text).match(/#token=([a-f0-9]{64})/)[1];
    assert.equal(lastAction.actionHash,hash(token));
    assert.equal(lastAction.actionPurpose,"reset");
  }
  const count=delivery.length;
  delete process.env.BREVO_API_KEY;
  assert.equal((await send("register",{password:"StrongPass123"})).status,503);
  assert.equal(delivery.length,count);
});
