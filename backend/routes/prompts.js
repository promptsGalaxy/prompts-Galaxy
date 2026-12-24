const router=require("express").Router();
const Prompt=require("../Prompt");
const Click=require("../Click");
const {requireAdmin}=require("../middleware/auth");
const {rateLimit}=require("../middleware/rateLimit");
const {createPrompt,updatePrompt,deletePrompt}=require("../controllers/promptAdmin");
const {bounded,integer,assertId,categorySlug,isId}=require("../utils/validation");
const {cardFields,categories,searchFilter,feedFilter,page,publicFeed}=require("../services/promptQueries");
const searchLimit=rateLimit({scope:"search",limit:90,windowMs:60000});
const limitFeedSearch=(req,res,next)=>req.query.search===undefined?next():searchLimit(req,res,next);
router.get("/api/feed",limitFeedSearch,async(req,res)=>res.json(await publicFeed(req.query)));
router.get("/api/prompts",limitFeedSearch,async(req,res)=>res.json((await page(await feedFilter(req.query),req.query,{defaultLimit:50})).prompts));
router.get("/api/click",async(req,res)=>res.json(await Click.findOne({},null,{maxTimeMS:5000}).lean()));
router.get("/api/categories",async(req,res)=>res.json((await categories()).map(({name,count,slug})=>({name,count,slug}))));
router.get("/api/prompts/category/:category",async(req,res)=>{
  const slug=categorySlug(bounded(req.params.category,120,"Category"));
  const category=(await categories()).find(x=>x.slug===slug);
  const filter={Category:{$in:category?.values||[]}};
  const current=integer(req.query.page,1,10000),limit=integer(req.query.limit,24,50);
  const [prompts,total]=await Promise.all([
    Prompt.find(filter).select(cardFields).sort({_id:-1}).skip((current-1)*limit).limit(limit).lean().maxTimeMS(5000),
    Prompt.countDocuments(filter).maxTimeMS(5000)
  ]);
  res.json({prompts,total,page:current,limit,totalPages:Math.ceil(total/limit),categoryName:category?.name||slug});
});
router.get("/api/search/page",searchLimit,async(req,res)=>{
  const q=bounded(req.query.q??"",120,"Search");
  res.json(q?await page(searchFilter(q),req.query):{prompts:[],nextCursor:null});
});
router.get("/api/search",searchLimit,async(req,res)=>{
  const q=bounded(req.query.q??"",120,"Search");
  res.json(q?(await page(searchFilter(q),req.query,{defaultLimit:50})).prompts:[]);
});
router.get("/api/trending",async(req,res)=>res.json(await Prompt.find().select(cardFields).sort({views:-1,_id:-1}).limit(50).lean().maxTimeMS(5000)));
router.get("/api/prompts/slug/:slug",async(req,res)=>{
  const slug=bounded(req.params.slug,1500,"Slug");
  const prompt=await Prompt.findOne(isId(slug)?{$or:[{slug},{_id:slug}]}:{slug},null,{maxTimeMS:5000}).lean();
  if(!prompt)return res.status(404).json({message:"Prompt not found"});
  res.json(prompt);
});
router.get("/api/prompts/:id",async(req,res)=>{
  const prompt=await Prompt.findById(assertId(req.params.id),null,{maxTimeMS:5000}).lean();
  if(!prompt)return res.status(404).json({message:"Prompt not found"});
  res.json(prompt);
});
const writeLimit=rateLimit({scope:"prompt-write",limit:120,windowMs:60000,key:req=>req.auth.id});
router.post("/api/prompts",requireAdmin,writeLimit,createPrompt);
router.put("/api/prompts/:id",requireAdmin,writeLimit,updatePrompt);
router.delete("/api/prompts/:id",requireAdmin,writeLimit,deletePrompt);
module.exports=router;
