// Both delivery providers use the same account email content.
// Credentials stay server-side and are never included in logs or responses.
const {checkMailConfig}=require("./services/emailSettings");
const escape=s=>s.replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
function accountMessage(token,purpose,origin){
  const verify=purpose==="verify";
  const url=new URL(verify?"/verify-email":"/reset-password",origin);
  // Fragment avoids putting account tokens in HTTP requests or referrer URLs.
  url.hash="token="+token;
  const link=url.toString();
  const title=verify?"Verify your email":"Reset your password";
  const message=verify?"Confirm your email and choose a password to activate your MVR Prompts account.":"Choose a new password for your MVR Prompts account.";
  const expiry=verify?"24 hours":"30 minutes";
  return {
    subject:title+" | MVR Prompts",
    text:message+"\n\n"+link+"\n\nThis link expires in "+expiry+". If you did not request this email, ignore it.",
    html:'<!doctype html><html><body style="background:#f2f8f4;font-family:Arial,sans-serif;padding:24px;color:#173326"><div style="max-width:520px;margin:auto;background:white;padding:30px;border-radius:16px"><p style="font-weight:bold;color:#16794c">MVR PROMPTS</p><h1 style="font-size:25px">'+title+'</h1><p>'+message+'</p><p style="margin:28px 0"><a style="display:inline-block;background:#16794c;color:white;padding:14px 20px;text-decoration:none;border-radius:8px" href="'+escape(link)+'">'+title+'</a></p><p>This link expires in '+expiry+'. If you did not request this email, ignore it.</p></div></body></html>'
  };
}
async function sendAccountMail(email,token,purpose,config){
  if(purpose!=="verify"&&purpose!=="reset")throw new Error("Invalid account email purpose");
  const mailConfig=config??await checkMailConfig();
  return sendMessage(email,accountMessage(token,purpose,mailConfig.origin),mailConfig);
}
async function sendSignupOtp(email,otp,config){
  if(typeof otp!=="string"||!/^\d{6}$/.test(otp))throw new Error("Invalid verification code");
  const subject="Your MVR Prompts verification code";
  const text="Your registration verification code is "+otp+".\n\nEnter this code in the signup screen. It expires in 10 minutes. Do not share this code. If you did not request it, ignore this email.";
  const html='<html><body style="background:#f2f8f4;font-family:Arial,sans-serif;padding:24px;color:#173326"><div style="max-width:520px;margin:auto;background:#fff;padding:30px;border-radius:16px"><p style="font-weight:bold;color:#16794c">MVR PROMPTS</p><h1 style="font-size:24px">Verify your email</h1><p>Enter this code on the signup screen:</p><p style="font-size:34px;font-weight:bold;letter-spacing:6px;padding:16px;background:#edf7ef;border-radius:10px;text-align:center">'+otp+'</p><p>This code expires in 10 minutes. Do not share it. If you did not request it, ignore this email.</p></div></body></html>';
  return sendMessage(email,{subject,text,html},config??await checkMailConfig());
}
async function sendMessage(email,{subject,text,html},config){
  // Capture the selected provider at the beginning of the request.
  const {provider,key,sender}=config;
  let endpoint,headers,body;
  if(provider==="brevo"){
    endpoint="https://api.brevo.com/v3/smtp/email";
    headers={"api-key":key};
    body={sender:{name:"MVR Prompts",email:sender},to:[{email}],subject,textContent:text,htmlContent:html};
  }else if(provider==="resend"){
    endpoint="https://api.resend.com/emails";
    headers={Authorization:"Bearer "+key};
    body={from:"MVR Prompts <"+sender+">",to:[email],subject,text,html};
  }else throw new Error("Unknown email provider");
  const response=await fetch(endpoint,{
    method:"POST",headers:{...headers,"Content-Type":"application/json",accept:"application/json"},
    signal:AbortSignal.timeout(12000),body:JSON.stringify(body)
  });
  // No automatic fallback: only the provider selected by the administrator sends.
  // Avoid exposing response bodies containing email addresses or message details.
  if(!response.ok)throw new Error(provider+" email request failed: "+response.status);
}
module.exports={sendAccountMail,sendSignupOtp,checkMailConfig};
