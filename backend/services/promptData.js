const Prompt=require("../Prompt");
const {r2Config}=require("./r2");
function createSlug(text = "") {
  const words = text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 8)
    .join("-");

  const random = Math.random().toString(36).substring(2, 8);

  return `${words}-${random}`;
}

async function generateSlug(text, currentId = null) {
  const baseSlug = createSlug(text);

  let slug = baseSlug;
  let counter = 1;

  while (true) {
    const existing = await Prompt.findOne({
      slug,
    }).select("_id");

    if (!existing) break;

    if (currentId && existing._id.toString() === currentId) {
      break;
    }

    slug = `${baseSlug}-${counter}`;

    counter++;
  }

  return slug;
}

/* =========================
   NORMALIZE PROMPT LIST
   Supports old Prompt/Prompt2 fields and new prompts[] payloads.
========================= */
function normalizePromptFields(body) {
  const parseItems = (values) => {
    if (!Array.isArray(values)) return [];
    return values.map((value) => {
      const text = typeof value === "string" ? value :
        value && typeof value === "object" ?
          (value.text ?? value.prompt ?? value.Prompt ?? value.content ?? "") : "";
      const title = value && typeof value === "object"
        ? (value.title ?? value.name ?? value.label ?? "") : "";
      return { title: typeof title === "string" ? title.trim() : "", text };
    }).filter((item) => typeof item.text === "string" && item.text.trim());
  };

  const legacyValues = Object.keys(body)
    .filter((key) => /^Prompt\d*$/i.test(key))
    .sort((a, b) => (Number(a.replace(/\D/g, "")) || 1) - (Number(b.replace(/\D/g, "")) || 1))
    .map((key) => body[key]);

  const candidates = [
    parseItems(body.promptItems),
    parseItems(body.prompts),
    parseItems(legacyValues),
  ];
  body.promptItems = candidates.reduce(
    (best, current) => current.length > best.length ? current : best,
    [],
  );
  body.prompts = body.promptItems.map((item) => item.text);

  body.Prompt = body.promptItems[0]?.text || "";
  body.Prompt2 = body.promptItems[1]?.text || "";

  const normalizeUrls = (value) => {
    if (Array.isArray(value)) {
      return value.map((item) => typeof item === "string" ? item.trim() : item?.url?.trim()).filter(Boolean);
    }
    return typeof value === "string" ? value.split(/\r?\n/).map((url) => url.trim()).filter(Boolean) : [];
  };
  body.audioUrls = normalizeUrls(body.audioUrls);
  body.videoUrls = normalizeUrls(body.videoUrls);
  return body;
}
function normalizeImageVariants(body, previous) {
  const original=body.mediaUrl ?? previous?.mediaUrl;
  const type=body.mediaType ?? previous?.mediaType;
  const supplied=Object.hasOwn(body,"imageVariants")?body.imageVariants:previous?.imageVariants;
  const normalized={source:original};
  if(type!=="image"||!supplied||supplied.source!==original||typeof original!=="string"){
    body.imageVariants=null;return;
  }
  let base;
  try {base=new URL(r2Config.publicBaseUrl).origin;} catch {body.imageVariants=null;return;}
  function valid(value){
    if(typeof value!=="string"||value.length>1024)return false;
    try{
      const u=new URL(value);
      return u.origin===base&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/images\/[0-9]{13}-[a-f0-9-]{36}\.[a-z0-9]{2,5}$/.test(u.pathname);
    }catch{return false;}
  }
  if(!valid(original)){body.imageVariants=null;return;}
  for(const name of ["low","medium","high"]){
    if(valid(supplied[name]))normalized[name]=supplied[name];
  }
  body.imageVariants=Object.keys(normalized).length>1?normalized:null;
}
module.exports={generateSlug,normalizePromptFields,normalizeImageVariants};
