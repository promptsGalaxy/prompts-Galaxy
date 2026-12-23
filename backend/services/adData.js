const {HttpError,bounded}=require("../utils/validation");
const fail=message=>{throw new HttpError(400,message);};
function activeAds(now=new Date()){
  return {active:true,$and:[{$or:[{startDate:null},{startDate:{$lte:now}}]},{$or:[{endDate:null},{endDate:{$gte:now}}]}]};
}
function link(value,label){
  const text=bounded(value,4096,label);
  try{
    const parsed=new URL(text);
    if(!["http:","https:"].includes(parsed.protocol)||parsed.username||parsed.password)throw Error();
    return parsed.href;
  }catch{fail(label+" must be a valid HTTP or HTTPS URL");}
}
function date(value,label){
  if(value==null||value==="")return null;
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T/.test(value))fail("Invalid "+label);
  const parsed=new Date(value);
  if(!Number.isFinite(parsed.getTime()))fail("Invalid "+label);
  return parsed;
}
function validateAd(body){
  if(!body||typeof body!=="object"||Array.isArray(body))fail("Invalid advertisement");
  const title=bounded(body.title,160,"Title");
  if(!title)fail("Title is required");
  if(!Number.isInteger(body.priority)||body.priority<1||body.priority>10)fail("Priority must be between 1 and 10");
  if(typeof body.active!=="boolean")fail("Choose an active state");
  const startDate=date(body.startDate,"start date"),endDate=date(body.endDate,"end date");
  if(startDate&&endDate&&endDate<=startDate)fail("End date must be after start date");
  return {title,imageUrl:link(body.imageUrl,"Image URL"),redirectUrl:link(body.redirectUrl,"Destination URL"),
    advertiser:bounded(body.advertiser??"",160,"Advertiser"),btn:bounded(body.btn??"",60,"Button text")||"Learn more",
    priority:body.priority,active:body.active,startDate,endDate};
}
module.exports={activeAds,validateAd};
