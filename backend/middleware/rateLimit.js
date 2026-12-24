const crypto = require("node:crypto");
const RateWindow = require("../models/RateWindow");
const {errorMetadata}=require("../utils/requestDiagnostics");
function windowKey(scope, key, windowMs, now=Date.now()) {
  const bucket = Math.floor(now/windowMs);
  const secret = process.env.RATE_LIMIT_SECRET || process.env.WORKER_UPLOAD_SECRET;
  const digest = secret ? crypto.createHmac("sha256",secret) : crypto.createHash("sha256");
  return {_id:digest.update(JSON.stringify([scope,String(key),bucket])).digest("hex"),expiresAt:new Date((bucket+1)*windowMs)};
}
async function countWindow(scope,key,windowMs) {
  const {_id,expiresAt} = windowKey(scope,key,windowMs);
  const update = {$inc:{count:1},$setOnInsert:{expiresAt}};
  try {
    return await RateWindow.findOneAndUpdate({_id},update,{upsert:true,returnDocument:"after",setDefaultsOnInsert:false,maxTimeMS:5000}).lean();
  } catch(error) {
    if(error.code!==11000) throw error;
    return RateWindow.findOneAndUpdate({_id},update,{returnDocument:"after",maxTimeMS:5000}).lean();
  }
}
function rateLimit({scope,limit,windowMs,key=req=>req.ip}) {
  return async (req,res,next) => {
    try {
      const record = await countWindow(scope,key(req),windowMs);
      if(record.count > limit) {
        res.set("Retry-After",String(Math.max(1,Math.ceil((record.expiresAt-Date.now())/1000))));
        return res.status(429).json({message:"Too many requests. Try again shortly."});
      }
      next();
    } catch(error) {
      res.locals.apiError=errorMetadata(error);
      res.status(503).json({message:"Service temporarily unavailable"});
    }
  };
}
module.exports={rateLimit,windowKey,countWindow};
