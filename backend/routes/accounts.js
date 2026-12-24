const mongoose=require("mongoose");
const Prompt=require("../Prompt");
const {User,Session}=require("../models/account");
const {checkMailConfig}=require("../mailer");
const {emailOf,validEmail,validPassword,adminEmail,equal,verify}=require("../services/credentials");
const {issue,requestMail,completeAction,mailReply}=require("../services/accounts");
const {startRegistration,resendRegistration,verifyRegistration,challengeValid,codeValid}=require("../services/registration");
const {requireAuth,requireAdmin}=require("../middleware/auth");
const {rateLimit}=require("../middleware/rateLimit");
const {integer,HttpError}=require("../utils/validation");
const {searchFilter}=require("../services/promptQueries");
const {savedPage}=require("../services/savedPrompts");
const authLimit=rateLimit({scope:"auth",limit:30,windowMs:900000});
const accountLimit=rateLimit({scope:"account",limit:10,windowMs:900000,key:req=>emailOf(req.body?.email)||req.ip});
const router=require("express").Router();
  router.use("/api/auth",(req,res,next)=>{res.set("Cache-Control","no-store");next();});
  const otpLimit=rateLimit({scope:"signup-otp",limit:15,windowMs:900000,key:req=>emailOf(req.body?.email)||req.ip});
  async function mailConfigOrUnavailable(){
    try{return await checkMailConfig();}catch{throw new HttpError(503,"Email service unavailable. Try again later.");}
  }
  router.post("/api/auth/register",authLimit,accountLimit,async(req,res)=>{
    const email=emailOf(req.body?.email),password=req.body?.password;
    if(!validEmail(email)||!validPassword(password))return res.status(400).json({message:"Enter a valid email and a password of 8–128 characters."});
    res.json(await startRegistration(email,password,await mailConfigOrUnavailable()));
  });
  router.post("/api/auth/resend-verification",authLimit,accountLimit,async(req,res)=>{
    const email=emailOf(req.body?.email),challenge=req.body?.challenge;
    if(!validEmail(email)||!challengeValid(challenge))return res.status(400).json({message:"Start signup with your email and password first."});
    res.json(await resendRegistration(email,challenge,await mailConfigOrUnavailable()));
  });
  router.post("/api/auth/verify-registration",authLimit,otpLimit,async(req,res)=>{
    const email=emailOf(req.body?.email),{challenge,otp}=req.body||{};
    if(!validEmail(email)||!challengeValid(challenge)||!codeValid(otp))return res.status(400).json({message:"Enter a valid 6-digit verification code."});
    await verifyRegistration(email,challenge,otp,res);
  });
  router.post("/api/auth/forgot-password",authLimit,accountLimit,async(req,res)=>{
    const email=emailOf(req.body?.email);
    if(!validEmail(email))return res.status(400).json({message:"Enter a valid email address"});
    await requestMail(email,"reset",false,await mailConfigOrUnavailable());
    res.json({message:mailReply});
  });
  router.post("/api/auth/verify-email",authLimit,(req,res)=>completeAction(req,res,"verify"));
  router.post("/api/auth/reset-password",authLimit,(req,res)=>completeAction(req,res,"reset"));
  router.post("/api/auth/login",authLimit,accountLimit,async(req,res)=>{
    const email=emailOf(req.body?.email),password=req.body?.password;
    if(!validEmail(email)||!validPassword(password))return res.status(401).json({message:"Invalid email or password"});
    if(email===adminEmail()){
      const secret=process.env.ADMIN_PASSWORD;
      if(!validPassword(secret)||!equal(password,secret))return res.status(401).json({message:"Invalid email or password"});
      const user=await User.findOneAndUpdate({email},{$setOnInsert:{email}}, {upsert:true,returnDocument:"after",setDefaultsOnInsert:true});
      return issue(user,"admin",res);
    }
    const user=await User.findOne({email}).select("+passwordHash");
    if(!user||!await verify(password,user.passwordHash))return res.status(401).json({message:"Invalid email or password"});
    if(!user.emailVerified)return res.status(403).json({code:"EMAIL_UNVERIFIED",message:"Verify your email before logging in."});
    return issue(user,"user",res);
  });
  router.get("/api/auth/me",requireAuth,(req,res)=>res.set("Cache-Control","no-store").json({email:req.auth.email,role:req.auth.role}));
  router.post("/api/auth/logout",requireAuth,async(req,res)=>{await Session.deleteOne({tokenHash:req.sessionHash});res.json({success:true});});
  router.use("/api/saved",(req,res,next)=>{res.set("Cache-Control","no-store");next();});
  // Preserve the legacy array shape for older clients, with a bounded first page.
  router.get("/api/saved",requireAuth,async(req,res)=>{
    res.json((await savedPage(req.auth.id,{page:"1",limit:"50"})).prompts);
  });
  router.get("/api/saved/page",requireAuth,async(req,res)=>{
    res.json(await savedPage(req.auth.id,req.query));
  });
  router.get("/api/saved/:id",requireAuth,async(req,res)=>{
    if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({message:"Invalid ID"});
    res.set("Cache-Control","no-store").json({saved:Boolean(await User.exists({_id:req.auth.id,saved:req.params.id},{maxTimeMS:5000}))});
  });
  router.put("/api/saved/:id",requireAuth,async(req,res)=>{
    if(!mongoose.isValidObjectId(req.params.id)||!await Prompt.exists({_id:req.params.id},{maxTimeMS:5000}))return res.status(404).json({message:"Prompt not found"});
    await User.updateOne({_id:req.auth.id},{$addToSet:{saved:req.params.id}});
    res.json({saved:true});
  });
  router.delete("/api/saved/:id",requireAuth,async(req,res)=>{
    if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({message:"Invalid ID"});
    await User.updateOne({_id:req.auth.id},{$pull:{saved:req.params.id}});
    res.json({saved:false});
  });
  router.get("/api/admin/prompts",requireAdmin,async(req,res)=>{
    const page=integer(req.query.page,1,10000),limit=24;
    const filter=searchFilter(req.query.q??"");
    if(req.query.mediaType!==undefined&&req.query.mediaType!=="all"){
      if(!["image","video"].includes(req.query.mediaType))throw new HttpError(400,"Invalid media type");
      filter.mediaType=req.query.mediaType;
    }
    const [prompts,total]=await Promise.all([Prompt.find(filter,null,{maxTimeMS:5000}).sort({createdAt:-1,_id:-1}).skip((page-1)*limit).limit(limit).lean(),Prompt.countDocuments(filter,{maxTimeMS:5000})]);
    res.set("Cache-Control","no-store").json({prompts,page,total,totalPages:Math.max(1,Math.ceil(total/limit))});
  });
module.exports=router;
