const mongoose=require("mongoose");

// One global setting shared by all backend instances.
const EmailSettings=mongoose.model("EmailSettings",new mongoose.Schema({
  _id:{type:String,required:true},
  provider:{type:String,required:true,enum:["brevo","resend"]}
},{timestamps:true}));

module.exports=EmailSettings;
