const mongoose=require("mongoose");
const Prompt=require("../Prompt");
const {User,Session}=require("../models/account");
const {checkMailConfig}=require("../mailer");
const {emailOf,validEmail,validPassword,adminEmail,equal,verify}=require("../services/credentials");
const {issue,requestMail,completeAction,mailReply}=require("../services/accounts");
const {requireAuth,requireAdmin}=require("../middleware/auth");
const {rateLimit}=require("../middleware/rateLimit");
const {integer,HttpError}=require("../utils/validation");
const {searchFilter}=require("../services/promptQueries");
const authLimit=rateLimit({scope:"auth",limit:30,windowMs:900000});
const accountLimit=rateLimit({scope:"account",limit:10,windowMs:900000,key:req=>emailOf(req.body?.email)||req.ip});
const router=require("express").Router();
  router.use("/api/auth",(req,res,next)=>{res.set("Cache-Control","no-store");next();});
  for(const [path,purpose,create] of [["register","verify",true],["resend-verification","verify",false],["forgot-password","reset",false]]){
    router.post("/api/auth/"+path,authLimit,accountLimit,async(req,res)=>{
      const email=emailOf(req.body?.email);
      if(!validEmail(email))return res.status(400).json({message:"Enter a valid email address"});
      let mailConfig;
      try{mailConfig=await checkMailConfig();}catch{return res.status(503).json({message:"Email service unavailable. Try again later."});}
      await requestMail(email,purpose,create,mailConfig);
      res.json({message:mailReply});
    });
  }
  router.post("/api/auth/verify-email",authLimit,(req,res)=>completeAction(req,res,"verify"));
  router.post("/api/auth/reset-password",authLimit,(req,res)=>completeAction(req,res,"reset"));
  router.post("/api/auth/login",authLimit,accountLimit,async(req,res)=>{
    const email=emailOf(req.body?.email),password=req.body?.password;
    if(!validEmail(email)||!validPassword(password))return res.status(401).json({message:"Invalid email or password"});
    if(email===adminEmail()){
      const secret=process.env.ADMIN_PASSWORD;
      if(!validPassword(secret)||!equal(password,secret))return res.status(401).json({message:"Invalid email or password"});
      const user=await User.findOneAndUpdate({email},{$setOnInsert:{email}}, {upsert:true,new:true,setDefaultsOnInsert:true});
      return issue(user,"admin",res);
    }
    const user=await User.findOne({email}).select("+passwordHash");
    if(!user||!await verify(password,user.passwordHash))return res.status(401).json({message:"Invalid email or password"});
    if(!user.emailVerified)return res.status(403).json({code:"EMAIL_UNVERIFIED",message:"Verify your email before logging in."});
    return issue(user,"user",res);
  });
  router.get("/api/auth/me",requireAuth,(req,res)=>res.set("Cache-Control","no-store").json({email:req.auth.email,role:req.auth.role}));
  router.post("/api/auth/logout",requireAuth,async(req,res)=>{await Session.deleteOne({tokenHash:req.sessionHash});res.json({success:true});});
  router.get("/api/saved",requireAuth,async(req,res)=>{
    const user=await User.findById(req.auth.id).populate("saved").lean();
    res.set("Cache-Control","no-store").json((user?.saved||[]).filter(Boolean));
  });
  router.get("/api/saved/:id",requireAuth,async(req,res)=>{
    if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({message:"Invalid ID"});
    res.set("Cache-Control","no-store").json({saved:Boolean(await User.exists({_id:req.auth.id,saved:req.params.id}))});
  });
  router.put("/api/saved/:id",requireAuth,async(req,res)=>{
    if(!mongoose.isValidObjectId(req.params.id)||!await Prompt.exists({_id:req.params.id}))return res.status(404).json({message:"Prompt not found"});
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
    const [prompts,total]=await Promise.all([Prompt.find(filter).sort({createdAt:-1,_id:-1}).skip((page-1)*limit).limit(limit).lean(),Prompt.countDocuments(filter)]);
    res.set("Cache-Control","no-store").json({prompts,page,total,totalPages:Math.max(1,Math.ceil(total/limit))});
  });
module.exports=router;
