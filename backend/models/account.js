const mongoose=require("mongoose");
const User = mongoose.model("User", new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, select: false },
  emailVerified: { type: Boolean, default: false },
  sessionVersion: { type: Number, default: 0 },
  actionHash: { type: String, select: false, index: true, sparse: true },
  actionPurpose: { type: String, enum: ["verify","reset"] },
  actionExpires: Date,
  lastMailAt: Date,
  saved: [{ type: mongoose.Schema.Types.ObjectId, ref: "Prompt" }]
}, { timestamps: true }));
const Session = mongoose.model("Session", new mongoose.Schema({
  tokenHash: { type: String, required: true, unique: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  role: { type: String, enum: ["user", "admin"], required: true },
  version: { type: Number, default: 0 },
  credentialVersion: String,
  expiresAt: { type: Date, required: true, expires: 0 }
}));
module.exports={User,Session};
