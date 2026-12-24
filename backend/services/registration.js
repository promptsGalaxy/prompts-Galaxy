const crypto=require("node:crypto");
const {User,signupFields}=require("../models/account");
const {hash,adminEmail,passwordHash}=require("./credentials");
const {sendSignupOtp}=require("../mailer");
const {issue}=require("./accounts");
const {HttpError}=require("../utils/validation");

const CODE_MS=10*60*1000,CHALLENGE_MS=30*60*1000,COOLDOWN_MS=60*1000,MAX_ATTEMPTS=5;
const signupReply="If this email is eligible, a verification code will arrive in your inbox. Check spam if needed.";
const challengeValid=value=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
const codeValid=value=>typeof value==="string"&&/^\d{6}$/.test(value);
// The secret browser challenge is not stored in plaintext. A database-only
// disclosure cannot reveal the six-digit code by hashing every possible value.
const otpDigest=(challenge,code)=>crypto.createHmac("sha256",challenge).update("mvr-signup:"+code).digest("hex");
const generateCode=()=>String(crypto.randomInt(0,1000000)).padStart(6,"0");
const cooldown=now=>[ {lastMailAt:{$exists:false}}, {lastMailAt:{$lte:new Date(now.getTime()-COOLDOWN_MS)}} ];
const pending=(email,challenge,now)=>({email,emailVerified:{$ne:true},signupChallengeHash:hash(challenge),signupChallengeExpires:{$gt:now}});
function codeUpdate(challenge,code,now){
  return {signupOtpHash:otpDigest(challenge,code),signupOtpExpires:new Date(now.getTime()+CODE_MS),signupAttempts:0,lastMailAt:now};
}
async function deliver(user,challenge,code,config){
  try{await sendSignupOtp(user.email,code,config);}
  catch{
    // Keep the challenge/password for retry, but invalidate only the failed
    // code. Never log OTPs, email addresses, or provider credentials.
    await User.updateOne({_id:user._id,signupChallengeHash:hash(challenge),signupOtpHash:otpDigest(challenge,code)},{$unset:{signupOtpHash:1,signupOtpExpires:1}});
    console.error("Registration email send failed");
  }
}
async function startRegistration(email,password,config){
  // Return an opaque challenge even for existing verified/admin addresses to
  // avoid revealing which addresses are registered. No email or change for them.
  const challenge=crypto.randomBytes(32).toString("hex");
  const response={challenge,message:signupReply,resendAfter:COOLDOWN_MS/1000,expiresIn:CODE_MS/1000};
  if(email===adminEmail())return response;
  const digest=await passwordHash(password);
  try{await User.updateOne({email},{$setOnInsert:{email}},{upsert:true,setDefaultsOnInsert:true});}
  catch(error){if(error.code!==11000)throw error;}
  const now=new Date(),code=generateCode();
  const user=await User.findOneAndUpdate({email,emailVerified:{$ne:true},$or:cooldown(now)},
    {$set:{signupChallengeHash:hash(challenge),signupPasswordHash:digest,signupChallengeExpires:new Date(now.getTime()+CHALLENGE_MS),...codeUpdate(challenge,code,now)},
      $unset:{actionHash:1,actionPurpose:1,actionExpires:1}},{returnDocument:"after"});
  if(user)await deliver(user,challenge,code,config);
  return response;
}
async function resendRegistration(email,challenge,config){
  if(email===adminEmail())throw new HttpError(400,"This signup session is invalid or expired. Start signup again.");
  const now=new Date(),code=generateCode(),filter=pending(email,challenge,now);
  const user=await User.findOneAndUpdate({...filter,$or:cooldown(now)},{$set:{...codeUpdate(challenge,code,now),signupChallengeExpires:new Date(now.getTime()+CHALLENGE_MS)}},{returnDocument:"after"});
  if(!user){
    if(await User.exists(filter))throw new HttpError(429,"Please wait at least one minute before requesting another code.");
    throw new HttpError(400,"This signup session is invalid or expired. Start signup again or log in if you already have an account.");
  }
  await deliver(user,challenge,code,config);
  return {message:signupReply,resendAfter:COOLDOWN_MS/1000,expiresIn:CODE_MS/1000};
}
async function verifyRegistration(email,challenge,code,res){
  const invalid=()=>new HttpError(400,"Incorrect, expired or used code. Check your code or request a new one.");
  if(email===adminEmail())throw invalid();
  const now=new Date(),digest=otpDigest(challenge,code);
  const base={...pending(email,challenge,now),signupOtpExpires:{$gt:now},signupAttempts:{$lt:MAX_ATTEMPTS}};
  // Read the password chosen during this specific signup; it cannot be replaced
  // by a different registration or by the verification request.
  const match={...base,signupOtpHash:digest};
  const candidate=await User.findOne(match).select("+signupPasswordHash").lean();
  if(!candidate?.signupPasswordHash){
    await User.updateOne({...base,signupOtpHash:{$exists:true,$ne:digest}},{$inc:{signupAttempts:1}});
    throw invalid();
  }
  const fresh=new Date();
  const user=await User.findOneAndUpdate({...match,signupChallengeExpires:{$gt:fresh},signupOtpExpires:{$gt:fresh},signupPasswordHash:candidate.signupPasswordHash},
    {$set:{emailVerified:true,passwordHash:candidate.signupPasswordHash},$inc:{sessionVersion:1},
      $unset:{...signupFields,actionHash:1,actionPurpose:1,actionExpires:1,lastMailAt:1}},{returnDocument:"after"});
  if(!user)throw invalid(); // another request consumed or replaced the code
  return issue(user,"user",res);
}
module.exports={startRegistration,resendRegistration,verifyRegistration,challengeValid,codeValid};
