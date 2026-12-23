const crypto=require("node:crypto");
const {promisify}=require("node:util");
const scrypt=promisify(crypto.scrypt);
const hash = value => crypto.createHash("sha256").update(value).digest("hex");
const equal = (a,b) => crypto.timingSafeEqual(Buffer.from(hash(a)),Buffer.from(hash(b)));
const adminEmail = () => (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const emailOf = value => typeof value === "string" ? value.trim().toLowerCase() : "";
const validEmail = email => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const validPassword = p => typeof p === "string" && p.length >= 8 && p.length <= 128;
async function passwordHash(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" + (await scrypt(password,salt,64)).toString("hex");
}
async function verify(password, stored) {
  const [salt,digest] = (stored || "").split(":");
  if (!salt || !digest) return false;
  return equal((await scrypt(password,salt,64)).toString("hex"),digest);
}
const adminCredentialVersion=()=>{
  const secret=process.env.ADMIN_SESSION_SECRET||process.env.WORKER_UPLOAD_SECRET;
  const version=process.env.ADMIN_SESSION_VERSION||"v2";
  return secret?crypto.createHmac("sha256",secret).update(JSON.stringify([adminEmail(),process.env.ADMIN_PASSWORD||"",version])).digest("hex"):version;
};
module.exports={hash,equal,adminEmail,emailOf,validEmail,validPassword,passwordHash,verify,adminCredentialVersion};
