const router=require("express").Router();
const Prompt=require("../Prompt");
const Ad=require("../Ad");
const {assertId}=require("../utils/validation");
const {rateLimit,countWindow}=require("../middleware/rateLimit");
const limit=rateLimit({scope:"engagement",limit:120,windowMs:60000});
function activeAds(now=new Date()) {
  return {active:true,$and:[{$or:[{startDate:null},{startDate:{$lte:now}}]},{$or:[{endDate:null},{endDate:{$gte:now}}]}]};
}
router.get("/api/ads",async(req,res)=>{
  const ads=await Ad.find(activeAds()).limit(100).lean();
  const weighted=ads.flatMap(ad=>Array(Math.max(1,Math.min(10,Math.floor(ad.priority||1)))).fill(ad));
  for(let i=weighted.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[weighted[i],weighted[j]]=[weighted[j],weighted[i]];}
  res.json(weighted);
});
function record(Model,field,scope,windowMs) {
  return async(req,res)=>{
    const id=assertId(req.params.id);
    const filter={_id:id,...(Model===Ad?activeAds():{})};
    if(!await Model.exists(filter))return res.status(404).json({message:"Item not found"});
    const bucket=await countWindow(scope,req.ip+":"+id,windowMs);
    if(bucket.count===1)await Model.updateOne(filter,{$inc:{[field]:1}},{timestamps:false});
    res.json({success:true,counted:bucket.count===1});
  };
}
router.post("/api/prompts/:id/view",limit,record(Prompt,"views","prompt-view",300000));
router.post("/api/ads/:id/view",limit,record(Ad,"views","ad-view",300000));
router.post("/api/ads/:id/click",limit,record(Ad,"clicks","ad-click",300000));
module.exports=router;
