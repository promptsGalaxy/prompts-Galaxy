const express=require("express");
const cors=require("cors");
const mongoose=require("mongoose");
const {handleError}=require("./utils/validation");
const defaultOrigins=["http://localhost:5173","https://prompts-admin-panel-devil.vercel.app","https://mvrprompts.vercel.app","https://mvrprompts.com","https://www.mvrprompts.com"];
function createApp(){
  const app=express();
  app.disable("x-powered-by");
  const hops=Number(process.env.TRUST_PROXY_HOPS||0);
  if(Number.isSafeInteger(hops)&&hops>0&&hops<=5)app.set("trust proxy",hops);
  app.use((req,res,next)=>{
    res.set({"X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"strict-origin-when-cross-origin"});
    next();
  });
  const origins=process.env.CORS_ORIGINS?process.env.CORS_ORIGINS.split(",").map(s=>s.trim()).filter(Boolean):defaultOrigins;
  app.use(cors({origin:origins,allowedHeaders:["Content-Type","Authorization"],methods:["GET","POST","PUT","DELETE","OPTIONS"]}));
  app.use(express.json({limit:"1mb"}));
  app.get("/health",(req,res)=>{const ready=mongoose.connection.readyState===1;res.status(ready?200:503).json({status:ready?"ok":"unavailable"});});
  for(const route of ["admin","accounts","media","prompts","engagement","sitemap"])app.use(require("./routes/"+route));
  app.use((req,res)=>res.status(404).json({message:"Route not found"}));
  app.use((error,req,res,next)=>{if(res.headersSent)return next(error);return handleError(res,error);});
  return app;
}
module.exports={createApp};
