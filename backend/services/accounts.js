const crypto=require("node:crypto");
const {User,Session,signupFields}=require("../models/account");
const {hash,adminEmail,passwordHash,validPassword,adminCredentialVersion}=require("./credentials");
const {sendAccountMail}=require("../mailer");
const SESSION_TTL_MS=30*24*60*60*1000;
async function issue(user,role,res) {
  const token=crypto.randomBytes(32).toString("hex");
  await Session.create({tokenHash:hash(token),user:user._id,role,version:user.sessionVersion||0,credentialVersion:role==="admin"?adminCredentialVersion():undefined,expiresAt:new Date(Date.now()+SESSION_TTL_MS)});
  res.set("Cache-Control","no-store").json({token,user:{email:user.email,role}});
}
// Email requests share the existing IP limiter and a persistent per-account cooldown.
const mailReply="If this email is eligible, you will receive a link. Check your inbox and spam folder.";
const tokenValid=t=>typeof t==="string"&&/^[a-f0-9]{64}$/.test(t);
async function requestMail(email,purpose,create=false,mailConfig){
  if(email===adminEmail())return;
  if(create){
    try{await User.updateOne({email},{$setOnInsert:{email}},{upsert:true,setDefaultsOnInsert:true});}
    catch(e){if(e.code!==11000)throw e;}
  }
  const token=crypto.randomBytes(32).toString("hex");
  const actionHash=hash(token),now=new Date();
  const filter={email,emailVerified:purpose==="verify"?{$ne:true}:true,
    $or:[{lastMailAt:{$exists:false}},{lastMailAt:{$lte:new Date(now.getTime()-60000)}}]};
  const user=await User.findOneAndUpdate(filter,{$set:{actionHash,actionPurpose:purpose,
    actionExpires:new Date(now.getTime()+(purpose==="verify"?86400000:1800000)),lastMailAt:now}},{returnDocument:"after"});
  if(!user)return;
  try{await sendAccountMail(email,token,purpose,mailConfig);}
  catch(e){
    // Invalidate only this failed send, not a newer request.
    await User.updateOne({_id:user._id,actionHash},{$unset:{actionHash:1,actionPurpose:1,actionExpires:1}});
    console.error("Account email send failed");
  }
}
async function completeAction(req,res,purpose){
  const {token,password}=req.body||{};
  if(!tokenValid(token)||!validPassword(password))return res.status(400).json({message:"Valid link and password of 8–128 characters required"});
  const match={actionHash:hash(token),actionPurpose:purpose,actionExpires:{$gt:new Date()},email:{$ne:adminEmail()},emailVerified:purpose==="verify"?{$ne:true}:true};
  // Check first to avoid spending password hashing resources on invalid tokens.
  if(!await User.exists(match))return res.status(400).json({message:"This link is invalid or expired. Request a new email."});
  const passwordDigest=await passwordHash(password);
  match.actionExpires={$gt:new Date()};
  const user=await User.findOneAndUpdate(match,{$set:{passwordHash:passwordDigest,emailVerified:true},
    $inc:{sessionVersion:1},$unset:{actionHash:1,actionPurpose:1,actionExpires:1,lastMailAt:1,...signupFields}},{returnDocument:"after"});
  if(!user)return res.status(400).json({message:"This link is invalid or expired. Request a new email."});
  // Old sessions are rejected by their version even if a concurrent login exists.
  await Session.deleteMany({user:user._id,role:"user",version:{$ne:user.sessionVersion}});
  res.json({message:purpose==="verify"?"Email verified. You can now log in.":"Password changed. Log in with your new password."});
}

module.exports={issue,requestMail,completeAction,mailReply};
