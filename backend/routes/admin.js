const router=require("express").Router();
const {requireAdmin}=require("../middleware/auth");
const {User}=require("../models/account");
const Prompt=require("../Prompt");
const Ad=require("../Ad");
const {adminEmail}=require("../services/credentials");
const {integer,bounded,escapeRegex,assertId,HttpError}=require("../utils/validation");
const {activeAds,validateAd}=require("../services/adData");
const {getEmailSettings,setEmailProvider}=require("../services/emailSettings");

router.use("/api/admin",(req,res,next)=>{res.set("Cache-Control","no-store");next();});
router.get("/api/admin/email-settings",requireAdmin,async(req,res)=>{
  res.json(await getEmailSettings());
});
router.put("/api/admin/email-settings",requireAdmin,async(req,res)=>{
  res.json(await setEmailProvider(req.body?.provider));
});
const registered=()=>({email:{$ne:adminEmail()}});
router.get("/api/admin/overview",requireAdmin,async(req,res)=>{
  const [users,verified,posts,images,videos,ads,liveAds,promptTotals,adTotals]=await Promise.all([
    User.countDocuments(registered(),{maxTimeMS:5000}),User.countDocuments({...registered(),emailVerified:true},{maxTimeMS:5000}),
    Prompt.countDocuments({},{maxTimeMS:5000}),Prompt.countDocuments({mediaType:"image"},{maxTimeMS:5000}),Prompt.countDocuments({mediaType:"video"},{maxTimeMS:5000}),
    Ad.countDocuments({},{maxTimeMS:5000}),Ad.countDocuments(activeAds(),{maxTimeMS:5000}),
    Prompt.aggregate([{$group:{_id:null,views:{$sum:"$views"}}}],{maxTimeMS:5000}),
    Ad.aggregate([{$group:{_id:null,views:{$sum:"$views"},clicks:{$sum:"$clicks"}}}],{maxTimeMS:5000})
  ]);
  res.json({users,verified,pending:Math.max(0,users-verified),posts,images,videos,ads,liveAds,promptViews:promptTotals[0]?.views||0,adViews:adTotals[0]?.views||0,adClicks:adTotals[0]?.clicks||0});
});
router.get("/api/admin/users",requireAdmin,async(req,res)=>{
  const page=integer(req.query.page,1,10000),limit=integer(req.query.limit,25,100);
  const query=bounded(req.query.q??"",254,"Search");
  const status=req.query.status??"all";
  if(!["all","verified","pending"].includes(status))throw new HttpError(400,"Invalid user status");
  const base=registered(),filter={...base};
  if(query)filter.$and=[{email:{$regex:escapeRegex(query),$options:"i"}}];
  if(status!=="all")filter.emailVerified=status==="verified"?true:{$ne:true};
  const [users,total,registeredCount,verifiedCount]=await Promise.all([
    User.find(filter,null,{maxTimeMS:5000}).select("_id email emailVerified createdAt").sort({createdAt:-1,_id:-1}).skip((page-1)*limit).limit(limit).lean(),
    User.countDocuments(filter,{maxTimeMS:5000}),User.countDocuments(base,{maxTimeMS:5000}),User.countDocuments({...base,emailVerified:true},{maxTimeMS:5000})
  ]);
  // Explicit response allowlist: never return credential, action or session material.
  res.json({users:users.map(u=>({_id:u._id,email:u.email,emailVerified:u.emailVerified===true,createdAt:u.createdAt})),total,page,totalPages:Math.max(1,Math.ceil(total/limit)),registeredCount,verifiedCount});
});
router.get("/api/admin/ads",requireAdmin,async(req,res)=>{
  const page=integer(req.query.page,1,10000),limit=25;
  const [ads,total]=await Promise.all([Ad.find({},null,{maxTimeMS:5000}).sort({_id:-1}).skip((page-1)*limit).limit(limit).lean(),Ad.countDocuments({},{maxTimeMS:5000})]);
  res.json({ads,total,page,totalPages:Math.max(1,Math.ceil(total/limit))});
});
router.post("/api/admin/ads",requireAdmin,async(req,res)=>{
  const ad=await Ad.create(validateAd(req.body));
  res.status(201).json(ad);
});
router.put("/api/admin/ads/:id",requireAdmin,async(req,res)=>{
  const id=assertId(req.params.id);
  const ad=await Ad.findByIdAndUpdate(id,{$set:validateAd(req.body)},{returnDocument:"after",runValidators:true});
  if(!ad)return res.status(404).json({message:"Advertisement not found"});
  res.json(ad);
});
router.put("/api/admin/ads/:id/status",requireAdmin,async(req,res)=>{
  const id=assertId(req.params.id);
  if(typeof req.body?.active!=="boolean")throw new HttpError(400,"Choose an active state");
  const ad=await Ad.findByIdAndUpdate(id,{$set:{active:req.body.active}},{returnDocument:"after",runValidators:true});
  if(!ad)return res.status(404).json({message:"Advertisement not found"});
  res.json(ad);
});
router.delete("/api/admin/ads/:id",requireAdmin,async(req,res)=>{
  const ad=await Ad.findByIdAndDelete(assertId(req.params.id));
  if(!ad)return res.status(404).json({message:"Advertisement not found"});
  res.json({success:true});
});
module.exports=router;
