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
  signupChallengeHash: { type: String, select: false },
  signupPasswordHash: { type: String, select: false },
  signupOtpHash: { type: String, select: false },
  signupChallengeExpires: Date,
  signupOtpExpires: Date,
  signupAttempts: Number,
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
const signupFields={signupChallengeHash:1,signupPasswordHash:1,signupOtpHash:1,signupChallengeExpires:1,signupOtpExpires:1,signupAttempts:1};
module.exports={User,Session,signupFields};
