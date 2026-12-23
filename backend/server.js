require("dotenv").config();
const mongoose=require("mongoose");
const connectDB=require("./config/db");
const {createApp}=require("./app");
async function start(){
  await connectDB();
  // Ensure the persistent limiter's indexes exist before serving requests.
  await require("./models/RateWindow").init();
  const port=process.env.PORT||5000;
  const server=createApp().listen(port,()=>console.log("API listening on",port));
  const stop=()=>{const timer=setTimeout(()=>process.exit(1),10000).unref();server.close(async()=>{await mongoose.disconnect();clearTimeout(timer);process.exit(0);});};
  process.once("SIGTERM",stop);process.once("SIGINT",stop);
}
start().catch(error=>{console.error("API startup failed:",error.name);process.exit(1);});
