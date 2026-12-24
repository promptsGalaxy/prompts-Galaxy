const {Session}=require("../models/account");
const {hash,adminEmail,adminCredentialVersion}=require("../services/credentials");
function tokenOf(req) {
  const match = /^Bearer ([a-f0-9]{64})$/.exec(req.get("Authorization") || "");
  return match ? hash(match[1]) : null;
}
async function requireAuth(req,res,next) {
  const tokenHash = tokenOf(req);
  if (!tokenHash) return res.status(401).json({message:"Login required"});
  const session = await Session.findOne({tokenHash,expiresAt:{$gt:new Date()}},null,{maxTimeMS:5000}).populate({path:"user",select:"email emailVerified sessionVersion",options:{maxTimeMS:5000}}).lean();
  if (!session?.user || (session.role === "admin" && (session.user.email !== adminEmail() || session.credentialVersion !== adminCredentialVersion())) || (session.role === "user" && (!session.user.emailVerified || session.user.email === adminEmail() || (session.version||0)!==(session.user.sessionVersion||0)))) return res.status(401).json({message:"Session expired"});
  req.auth = {id:session.user._id,email:session.user.email,role:session.role};
  req.sessionHash = tokenHash;
  next();
}
function requireAdmin(req,res,next) {
  return requireAuth(req,res,()=>req.auth.role === "admin" ? next() : res.status(403).json({message:"Admin access required"}));
}
module.exports={requireAuth,requireAdmin};
