// Brevo transactional API. Credentials never leave the backend.
function config(){
  const key=process.env.BREVO_API_KEY, sender=process.env.BREVO_SENDER_EMAIL;
  const origin=new URL(process.env.PUBLIC_SITE_URL||"https://www.mvrprompts.com");
  if(!key||!sender||origin.username||origin.password||origin.pathname!=="/"||origin.search||origin.hash||
    (origin.protocol!=="https:"&&!(origin.protocol==="http:"&&["localhost","127.0.0.1"].includes(origin.hostname)))){
    throw new Error("Email service is not configured");
  }
  return {key,sender,origin};
}
async function sendAccountMail(email,token,purpose){
  const {key,sender,origin}=config();
  const verify=purpose==="verify";
  const url=new URL(verify?"/verify-email":"/reset-password",origin);
  // Fragment avoids putting account tokens in HTTP requests or referrer URLs.
  url.hash="token="+token;
  const link=url.toString();
  const title=verify?"Verify your email":"Reset your password";
  const message=verify?"Confirm your email and choose a password to activate your MVR Prompts account.":"Choose a new password for your MVR Prompts account.";
  const expiry=verify?"24 hours":"30 minutes";
  const escape=s=>s.replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const response=await fetch("https://api.brevo.com/v3/smtp/email",{
    method:"POST",headers:{"api-key":key,"Content-Type":"application/json",accept:"application/json"},
    signal:AbortSignal.timeout(12000),
    body:JSON.stringify({
      sender:{name:"MVR Prompts",email:sender},to:[{email}],subject:title+" | MVR Prompts",
      textContent:message+"\n\n"+link+"\n\nThis link expires in "+expiry+". If you did not request this email, ignore it.",
      htmlContent:'<!doctype html><html><body style="background:#f2f8f4;font-family:Arial,sans-serif;padding:24px;color:#173326"><div style="max-width:520px;margin:auto;background:white;padding:30px;border-radius:16px"><p style="font-weight:bold;color:#16794c">MVR PROMPTS</p><h1 style="font-size:25px">'+title+'</h1><p>'+message+'</p><p style="margin:28px 0"><a style="display:inline-block;background:#16794c;color:white;padding:14px 20px;text-decoration:none;border-radius:8px" href="'+escape(link)+'">'+title+'</a></p><p>This link expires in '+expiry+'. If you did not request this email, ignore it.</p></div></body></html>'
    })
  });
  if(!response.ok)throw new Error("Brevo email request failed: "+response.status);
}
module.exports={sendAccountMail,checkMailConfig:config};
