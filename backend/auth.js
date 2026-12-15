const crypto = require("node:crypto");
const mongoose = require("mongoose");
const { promisify } = require("node:util");
const scrypt = promisify(crypto.scrypt);
const User = mongoose.model("User", new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, select: false },
  saved: [{ type: mongoose.Schema.Types.ObjectId, ref: "Prompt" }]
}, { timestamps: true }));
const Session = mongoose.model("Session", new mongoose.Schema({
  tokenHash: { type: String, required: true, unique: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  role: { type: String, enum: ["user", "admin"], required: true },
  expiresAt: { type: Date, required: true, expires: 0 }
}));
const hash = value => crypto.createHash("sha256").update(value).digest("hex");
const equal = (a,b) => crypto.timingSafeEqual(Buffer.from(hash(a)),Buffer.from(hash(b)));
const adminEmail = () => (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const emailOf = value => typeof value === "string" ? value.trim().toLowerCase() : "";
const validEmail = email => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const validPassword = p => typeof p === "string" && p.length >= 12 && p.length <= 128;
async function passwordHash(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" + (await scrypt(password,salt,64)).toString("hex");
}
async function verify(password, stored) {
  const [salt,digest] = (stored || "").split(":");
  if (!salt || !digest) return false;
  return equal((await scrypt(password,salt,64)).toString("hex"),digest);
}
function tokenOf(req) {
  const match = /^Bearer ([a-f0-9]{64})$/.exec(req.get("Authorization") || "");
  return match ? hash(match[1]) : null;
}
async function requireAuth(req,res,next) {
  const tokenHash = tokenOf(req);
  if (!tokenHash) return res.status(401).json({message:"Login required"});
  const session = await Session.findOne({tokenHash,expiresAt:{$gt:new Date()}}).populate("user","email").lean();
  if (!session?.user || (session.role === "admin" && session.user.email !== adminEmail())) return res.status(401).json({message:"Session expired"});
  req.auth = {id:session.user._id,email:session.user.email,role:session.role};
  req.sessionHash = tokenHash;
  next();
}
function requireAdmin(req,res,next) {
  return requireAuth(req,res,()=>req.auth.role === "admin" ? next() : res.status(403).json({message:"Admin access required"}));
}
const attempts = new Map();
function authLimit(req,res,next) {
  const now=Date.now();
  for (const [key,value] of attempts) if(value.until<=now) attempts.delete(key);
  const key=req.ip;
  let a=attempts.get(key);
  if(!a){if(attempts.size>=10000)return res.status(429).json({message:"Try again later"});a={count:0,until:now+15*60*1000};attempts.set(key,a);}
  if(++a.count>20)return res.status(429).json({message:"Too many attempts. Try again later."});
  next();
}
async function issue(user,role,res) {
  const token=crypto.randomBytes(32).toString("hex");
  await Session.create({tokenHash:hash(token),user:user._id,role,expiresAt:new Date(Date.now()+7*86400000)});
  res.set("Cache-Control","no-store").json({token,user:{email:user.email,role}});
}
function installAuth(app,Prompt) {
  app.post("/api/auth/register",authLimit,async(req,res)=>{
    const email=emailOf(req.body?.email), password=req.body?.password;
    if(!validEmail(email)||!validPassword(password))return res.status(400).json({message:"Valid email and password of 12–128 characters required"});
    if(email===adminEmail())return res.status(403).json({message:"Use admin login"});
    try {
      const user=await User.create({email,passwordHash:await passwordHash(password)});
      await issue(user,"user",res);
    } catch(e) { if(e.code===11000)return res.status(409).json({message:"Account already exists"}); throw e; }
  });
  app.post("/api/auth/login",authLimit,async(req,res)=>{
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
    return issue(user,"user",res);
  });
  app.get("/api/auth/me",requireAuth,(req,res)=>res.set("Cache-Control","no-store").json({email:req.auth.email,role:req.auth.role}));
  app.post("/api/auth/logout",requireAuth,async(req,res)=>{await Session.deleteOne({tokenHash:req.sessionHash});res.json({success:true});});
  app.get("/api/saved",requireAuth,async(req,res)=>{
    const user=await User.findById(req.auth.id).populate("saved").lean();
    res.set("Cache-Control","no-store").json((user?.saved||[]).filter(Boolean));
  });
  app.put("/api/saved/:id",requireAuth,async(req,res)=>{
    if(!mongoose.isValidObjectId(req.params.id)||!await Prompt.exists({_id:req.params.id}))return res.status(404).json({message:"Prompt not found"});
    await User.updateOne({_id:req.auth.id},{$addToSet:{saved:req.params.id}});
    res.json({saved:true});
  });
  app.delete("/api/saved/:id",requireAuth,async(req,res)=>{
    if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({message:"Invalid ID"});
    await User.updateOne({_id:req.auth.id},{$pull:{saved:req.params.id}});
    res.json({saved:false});
  });
  app.get("/api/admin/prompts",requireAdmin,async(req,res)=>{
    const page=Math.max(1,Math.min(10000,parseInt(req.query.page,10)||1)), limit=24;
    const [prompts,total]=await Promise.all([Prompt.find().sort({createdAt:-1,_id:-1}).skip((page-1)*limit).limit(limit).lean(),Prompt.countDocuments()]);
    res.set("Cache-Control","no-store").json({prompts,page,total,totalPages:Math.max(1,Math.ceil(total/limit))});
  });
}
module.exports={installAuth,requireAdmin,requireAuth};
