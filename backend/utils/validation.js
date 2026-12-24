const {errorMetadata}=require("./requestDiagnostics");
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = message => { throw new HttpError(400, message); };
const isId = value => typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);
function assertId(value) { if (!isId(value)) bad("Invalid ID"); return value; }
function bounded(value, max, label = "Value") {
  if (typeof value !== "string" || value.length > max) bad(label + " must be a string of at most " + max + " characters");
  return value.trim();
}
function integer(value, fallback, max) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d+$/.test(value)) bad("Invalid pagination");
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) bad("Invalid pagination");
  return Math.min(number, max);
}
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const categorySlug = value => value.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");
function url(value) {
  const text = bounded(value, 4096, "Media URL");
  if (!text) return "";
  try {
    const parsed = new URL(text);
    if (!["https:", "http:"].includes(parsed.protocol) || parsed.username || parsed.password) throw Error();
    return text;
  } catch { bad("Media URLs must use HTTP or HTTPS"); }
}
function validatePrompt(body, partial = false) {
  if (!body || typeof body !== "object" || Array.isArray(body)) bad("Invalid prompt");
  const result = {};
  if (!partial || Object.hasOwn(body,"Category")) {
    if (!Array.isArray(body.Category) || body.Category.length < 1 || body.Category.length > 20) bad("Choose 1–20 categories");
    result.Category = [...new Set(body.Category.map(x=>bounded(x,100,"Category")).filter(Boolean))];
    if (!result.Category.length) bad("Choose a category");
  }
  if (!partial || Object.hasOwn(body,"mediaType")) {
    if (!["image","video"].includes(body.mediaType)) bad("Invalid media type");
    result.mediaType = body.mediaType;
  }
  if (!partial || Object.hasOwn(body,"mediaUrl")) {
    result.mediaUrl = url(body.mediaUrl);
    if (!result.mediaUrl) bad("Media URL required");
  }
  for (const key of ["description", ...Object.keys(body).filter(k=>/^Prompt\d{0,2}$/.test(k))]) {
    if (Object.hasOwn(body,key)) result[key] = bounded(body[key], 50000, key);
  }
  for (const key of ["promptItems","prompts"]) if (Object.hasOwn(body,key)) {
    if (!Array.isArray(body[key]) || body[key].length > 30) bad("Too many prompt items");
    result[key] = body[key].map(item => typeof item === "string" ? bounded(item,50000,"Prompt") : {
      title: bounded(item?.title ?? item?.name ?? "",200,"Title"),
      text: bounded(item?.text ?? item?.prompt ?? item?.Prompt ?? item?.content ?? "",50000,"Prompt")
    });
  }
  for (const key of ["audioUrls","videoUrls"]) if (Object.hasOwn(body,key)) {
    const values = typeof body[key] === "string" ? body[key].split(/\r?\n/).filter(x=>x.trim()) : body[key];
    if (!Array.isArray(values) || values.length > 30) bad("Too many media links");
    result[key] = values.map(x=>url(typeof x === "string" ? x : x?.url)).filter(Boolean);
  }
  if (Object.hasOwn(body,"imageVariants")) {
    const item = body.imageVariants;
    result.imageVariants = item && typeof item === "object" ? Object.fromEntries(["source","low","medium","high"].filter(k=>typeof item[k]==="string").map(k=>[k,url(item[k])])) : null;
  }
  return result;
}
function handleError(res, error) {
  if (error instanceof HttpError) return res.status(error.status).json({message:error.message});
  if (error.code === 11000) return res.status(409).json({message:"A conflicting record exists"});
  if (error.name === "ValidationError" || error.name === "CastError") return res.status(400).json({message:"Invalid data"});
  if (error.status === 413) return res.status(413).json({message:"Request too large"});
  if (error.status === 400) return res.status(400).json({message:"Invalid request"});
  const metadata=errorMetadata(error);
  if(res.locals)res.locals.apiError=metadata;
  else console.error("API request failed",metadata);
  // Temporary database outages/timeouts are retryable, not permanent failures.
  const databaseUnavailable=["MongoServerSelectionError","MongoNetworkError","MongoNetworkTimeoutError","MongooseServerSelectionError","MongoOperationTimeoutError"].includes(metadata.name);
  if(databaseUnavailable || metadata.code===50) return res.status(503).json({message:"Service temporarily unavailable. Please try again."});
  return res.status(500).json({message:"Request failed. Please try again."});
}
module.exports={HttpError,isId,assertId,bounded,integer,escapeRegex,categorySlug,validatePrompt,handleError};
