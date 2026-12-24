const mongoose = require("mongoose");
module.exports = async function connectDB() {
  if (!process.env.MONGO_URL) throw new Error("MONGO_URL is required");
  await mongoose.connect(process.env.MONGO_URL,{serverSelectionTimeoutMS:10000,connectTimeoutMS:10000,socketTimeoutMS:20000});
  console.log("DB connected");
};
