const EmailSettings=require("../models/EmailSettings");
const {HttpError}=require("../utils/validation");
const {validEmail}=require("./credentials");

const SETTINGS_ID="account-email";
const PROVIDERS=Object.freeze(["brevo","resend"]);
const providerNames={brevo:"Brevo",resend:"Resend"};

function checkProvider(provider){
  if(!PROVIDERS.includes(provider))throw new HttpError(400,"Choose Brevo or Resend.");
}
function inspectProvider(provider){
  checkProvider(provider);
  const prefix=provider.toUpperCase();
  const key=(process.env[prefix+"_API_KEY"]||"").trim();
  const sender=(process.env[prefix+"_SENDER_EMAIL"]||"").trim();
  const missing=[];
  if(!key||/\s/.test(key))missing.push(prefix+"_API_KEY");
  if(!validEmail(sender)||/[<>,;"]/.test(sender))missing.push(prefix+"_SENDER_EMAIL");
  let origin;
  try{
    origin=new URL(process.env.PUBLIC_SITE_URL||"https://www.mvrprompts.com");
    if(origin.username||origin.password||origin.pathname!=="/"||origin.search||origin.hash||
      (origin.protocol!=="https:"&&!(origin.protocol==="http:"&&["localhost","127.0.0.1"].includes(origin.hostname))))throw new Error();
  }catch{missing.push("PUBLIC_SITE_URL");}
  return {key,sender,origin,missing};
}
function providerStatus(provider){
  const {sender,missing}=inspectProvider(provider);
  // Never include the API key or other credentials in an admin response.
  return {id:provider,name:providerNames[provider],configured:missing.length===0,
    senderEmail:missing.includes(provider.toUpperCase()+"_SENDER_EMAIL")?null:sender,missing};
}
function getProviderConfig(provider){
  const {key,sender,origin,missing}=inspectProvider(provider);
  if(missing.length)throw new HttpError(409,providerNames[provider]+" is not configured. Check "+missing.join(", ")+".");
  return {provider,key,sender,origin};
}
async function getSelectedProvider(){
  const saved=await EmailSettings.findById(SETTINGS_ID).select("provider").lean();
  // Preserve the existing Brevo behavior for sites with no saved setting.
  if(!saved)return "brevo";
  checkProvider(saved.provider);
  return saved.provider;
}
function settingsResponse(provider){
  return {provider,providers:PROVIDERS.map(providerStatus)};
}
async function getEmailSettings(){
  return settingsResponse(await getSelectedProvider());
}
async function setEmailProvider(provider){
  checkProvider(provider);
  // Reject selecting a provider whose required backend settings are missing.
  getProviderConfig(provider);
  const filter={_id:SETTINGS_ID},update={$set:{provider}};
  let saved;
  try{
    saved=await EmailSettings.findOneAndUpdate(filter,update,{upsert:true,returnDocument:"after",runValidators:true});
  }catch(error){
    // Concurrent first-time settings writes may contend for the same fixed _id.
    if(error.code!==11000)throw error;
    saved=await EmailSettings.findOneAndUpdate(filter,update,{returnDocument:"after",runValidators:true});
  }
  if(!saved)throw new Error("Could not save email provider");
  return settingsResponse(saved.provider);
}
async function checkMailConfig(){
  return getProviderConfig(await getSelectedProvider());
}

module.exports={getEmailSettings,setEmailProvider,checkMailConfig,getProviderConfig};
