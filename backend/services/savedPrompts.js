const mongoose=require("mongoose");
const {User}=require("../models/account");
const Prompt=require("../Prompt");
const {integer,assertId}=require("../utils/validation");
const {cardFields}=require("./promptQueries");

async function savedPage(userId,query={}){
  const page=integer(query.page,1,10000);
  const limit=integer(query.limit,24,50);
  const offset=(page-1)*limit;
  const id=new mongoose.Types.ObjectId(assertId(String(userId)));
  // Slice inside MongoDB before loading prompt documents. The count relates
  // to saved references; deleted prompts may leave gaps in a page.
  const ids={$ifNull:["$saved",[]]};
  const [snapshot]=await User.aggregate([
    {$match:{_id:id}},
    {$project:{_id:0,ids:{$slice:[ids,offset,limit]},total:{$size:ids}}}
  ],{maxTimeMS:5000});
  const saved=snapshot?.ids||[],total=snapshot?.total||0;
  const rows=saved.length?await Prompt.find({_id:{$in:saved}},null,{maxTimeMS:5000})
    .select(cardFields+" promptItems.title").lean():[];
  const byId=new Map(rows.map(row=>[String(row._id),row]));
  return {prompts:saved.map(id=>byId.get(String(id))).filter(Boolean),page,total,totalPages:Math.max(1,Math.ceil(total/limit))};
}
module.exports={savedPage};
