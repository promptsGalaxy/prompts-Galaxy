const Prompt = require("../Prompt");
const {createFeedCache}=require("./feedCache");
const {bounded,integer,assertId,escapeRegex,categorySlug,HttpError} = require("../utils/validation");
const cardFields = "_id slug Category mediaType mediaUrl imageVariants Prompt description views";
let categoryCache;
const publicFeedCache=createFeedCache();
function invalidatePromptCaches(){categoryCache=undefined;publicFeedCache.clear();}
async function buildCategories(){
  const rows = await Prompt.aggregate([
    {$unwind:"$Category"},{$match:{Category:{$type:"string",$ne:""}}},
    {$group:{_id:"$Category",count:{$sum:1}}}
  ]).option({maxTimeMS:5000});
  const map = new Map();
  for(const row of rows){
    const name = row._id.trim(), slug=categorySlug(name);
    if(!slug)continue;
    const entry=map.get(slug)||{name,slug,count:0,values:[]};
    entry.count+=row.count; entry.values.push(row._id); map.set(slug,entry);
  }
  const data=[...map.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
  return data;
}
function categories(){
  if(categoryCache?.pending)return categoryCache.pending;
  if(categoryCache&&categoryCache.expires>Date.now())return Promise.resolve(categoryCache.data);
  const entry={};
  entry.pending=buildCategories().then(data=>{
    if(categoryCache===entry){
      entry.data=data;
      entry.expires=Date.now()+60000;
      delete entry.pending;
    }
    return data;
  },error=>{
    if(categoryCache===entry)categoryCache=undefined;
    throw error;
  });
  categoryCache=entry;
  return entry.pending;
}
function searchFilter(value){
  const text=bounded(value,120,"Search");
  if(!text)return {};
  const term={$regex:escapeRegex(text),$options:"i"};
  return {$or:["Prompt","Prompt2","prompts","promptItems.text","promptItems.title","description","Category"].map(field=>({[field]:term}))};
}
async function feedFilter(query){
  const filter={};
  if(query.mediaType!==undefined){
    if(!["image","video"].includes(query.mediaType))throw new HttpError(400,"Invalid media type");
    filter.mediaType=query.mediaType;
  }
  if(query.category!==undefined){
    const slug=categorySlug(bounded(query.category,120,"Category"));
    if(slug!=="all")filter.Category={$in:(await categories()).find(x=>x.slug===slug)?.values||[]};
  }
  if(query.search!==undefined)Object.assign(filter,searchFilter(query.search));
  return filter;
}
async function page(filter,query,{defaultLimit=24,maxLimit=50}={}){
  const limit=integer(query.limit,defaultLimit,maxLimit);
  if(query.before!==undefined)filter={...filter,_id:{$lt:assertId(query.before)}};
  const results=await Prompt.find(filter).select(cardFields).sort({_id:-1}).limit(limit+1).lean().maxTimeMS(5000);
  const prompts=results.slice(0,limit);
  return {prompts,nextCursor:results.length>limit?String(prompts.at(-1)._id):null};
}
function publicFeed(query){
  return publicFeedCache.get(query,async()=>page(await feedFilter(query),query));
}
module.exports={cardFields,categories,invalidatePromptCaches,searchFilter,feedFilter,page,publicFeed};
