const express=require("express");
const cors=require("cors");
const mongoose=require("mongoose");
const {handleError}=require("./utils/validation");
const {probeDatabase}=require("./services/health");
const {requestDiagnostics}=require("./utils/requestDiagnostics");
const defaultOrigins=["http://localhost:5173","https://prompts-admin-panel-devil.vercel.app","https://mvrprompts.vercel.app","https://mvrprompts.com","https://www.mvrprompts.com"];
function createApp(){
  const app=express();
  app.disable("x-powered-by");
  app.use(requestDiagnostics);
  const configuredHops=process.env.TRUST_PROXY_HOPS;
  const hops=Number(configuredHops||0);
  if(/^[0-5]$/.test(configuredHops??"0")&&hops>0)app.set("trust proxy",hops);
  else if(configuredHops&&configuredHops!=="0")console.warn("Invalid TRUST_PROXY_HOPS; forwarded client addresses are not trusted.");
  else if(process.env.RENDER==="true")console.warn("TRUST_PROXY_HOPS is 0 on Render; verify proxy topology before enabling forwarded client addresses.");
  app.use((req,res,next)=>{
    res.set({"X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"strict-origin-when-cross-origin"});
    next();
  });
  const origins=process.env.CORS_ORIGINS?process.env.CORS_ORIGINS.split(",").map(s=>s.trim()).filter(Boolean):defaultOrigins;
  app.use(cors({origin:origins,allowedHeaders:["Content-Type","Authorization"],exposedHeaders:["X-Request-Id"],methods:["GET","POST","PUT","DELETE","OPTIONS"]}));
  app.use(express.json({limit:"1mb"}));
  app.get("/health",async(req,res)=>{
    res.set("Cache-Control","no-store");
    const {ready,error}=await probeDatabase(mongoose.connection);
    if(error)res.locals.apiError=error;
    res.status(ready?200:503).json({status:ready?"ok":"unavailable"});
  });
  for(const route of ["admin","accounts","media","prompts","engagement","sitemap"])app.use(require("./routes/"+route));
  app.use((req,res)=>res.status(404).json({message:"Route not found"}));
  app.use((error,req,res,next)=>{if(res.headersSent)return next(error);return handleError(res,error);});
  return app;
}
module.exports={createApp};
