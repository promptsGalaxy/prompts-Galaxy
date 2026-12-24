// The new paginated API is preferred. During a rolling backend/frontend
// deployment, the older API may treat "page" as a prompt ID. Only fall back
// for that temporary 400/404 case, never for authorization or network errors.
export async function requestSavedPage(get,{page,limit=24,signal}){
  try{
    const {data}=await get("/api/saved/page",{params:{page,limit},signal});
    if(!Array.isArray(data?.prompts)||!Number.isSafeInteger(data.total)||!Number.isSafeInteger(data.totalPages)||data.totalPages<1)throw new Error("Invalid saved-page response");
    return data;
  }catch(error){
    if(signal?.aborted||![400,404].includes(error.response?.status))throw error;
  }
  const {data}=await get("/api/saved",{signal});
  if(!Array.isArray(data))throw new Error("Invalid legacy saved response");
  return {prompts:data.slice((page-1)*limit,page*limit),page,total:data.length,totalPages:Math.max(1,Math.ceil(data.length/limit))};
}
