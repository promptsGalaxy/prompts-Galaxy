export const categories=["men","women","kid","couple","family","group","others","RakshaBandhan","neon","Friends","Monsoon","Birthday","Tradition","Sports","God","90's","Art","Cards","Ganesh chaturthi","Diwali","Holi","Janmashtami","Mahashivratri","Navratri","Valentine's Day","Christmas","Sad","Love","Attitude","Romantic","Cars","Bikes","Marriage","Baby Birthday","Baby Boy","Baby Girl"];
export const blank=()=>({Category:[],mediaType:"image",mediaUrl:"",imageVariants:null,description:"",promptItems:[{title:"",text:""}],audioUrls:[],videoUrls:[]});
export function normalize(p){
  const items=p.promptItems?.length?p.promptItems:(p.prompts?.length?p.prompts:[p.Prompt,p.Prompt2].filter(Boolean)).map(text=>({title:"",text}));
  return {...blank(),...p,Category:Array.isArray(p.Category)?p.Category:[p.Category].filter(Boolean),promptItems:items.length?items.map(x=>({title:x.title||"",text:x.text||""})):blank().promptItems};
}
