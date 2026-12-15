require("dotenv").config();

const express = require("express");
const cors = require("cors");
const connectDB = require("./config/db");

const Prompt = require("./Prompt");
const Ad = require("./Ad");
const Click = require("./Click");
const sendTelegramPost = require("./telegram");
const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");

const app = express();
const { installAuth, requireAdmin } = require("./auth");

const { SitemapStream, streamToPromise } = require("sitemap");

connectDB();

/* =========================
   CORS
========================= */

app.use(
  cors({
    allowedHeaders: ["Content-Type", "Authorization"],
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    origin: [
      "http://localhost:5173",
      "https://prompts-admin-panel-devil.vercel.app",
      "https://mvrprompts.vercel.app",
      "https://mvrprompts.com",
      "https://www.mvrprompts.com",
    ],
  }),
);

app.use(express.json({ limit: "1mb" }));
installAuth(app, Prompt);

/* =========================
   CLOUDFLARE R2 DIRECT UPLOAD
========================= */
const r2Config = {
  accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
  bucket: process.env.R2_BUCKET_NAME,
  publicBaseUrl: (process.env.R2_PUBLIC_BASE_URL || "").replace(/\/$/, ""),
};
const r2 = new S3Client({
  region: "auto",
  // Presigned browser uploads have no body at signing time. Do not sign an empty CRC32.
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
  // Cloudflare R2 S3 API expects the bucket in the URL path.
  // Force path-style URLs instead of <bucket>.<account>.r2.cloudflarestorage.com.
  forcePathStyle: true,
  endpoint: r2Config.accountId ? `https://${r2Config.accountId}.r2.cloudflarestorage.com` : undefined,
  credentials: process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY ? {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  } : undefined,
});

app.post("/api/media/presign", requireAdmin, async (req, res) => {
  try {
    if (!r2Config.accountId || !r2Config.bucket || !r2Config.publicBaseUrl || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
      return res.status(503).json({ message: "Cloudflare R2 is not configured on the backend" });
    }
    const { fileName, contentType, size, folder } = req.body || {};
    const allowedFolders = ["images", "videos", "audio"];
    if (!allowedFolders.includes(folder)) return res.status(400).json({ message: "Invalid media folder" });
    if (typeof fileName !== "string" || !fileName.trim() || typeof contentType !== "string") {
      return res.status(400).json({ message: "File name and content type are required" });
    }
    const allowedType = folder === "images" ? contentType.startsWith("image/") : folder === "videos" ? contentType.startsWith("video/") : contentType.startsWith("audio/");
    if (!allowedType) return res.status(415).json({ message: "File type does not match the selected media category" });
    if (!Number.isFinite(Number(size)) || Number(size) <= 0 || Number(size) > 500 * 1024 * 1024) {
      return res.status(413).json({ message: "File size must be between 1 byte and 500 MB" });
    }
    const extension = fileName.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10);
    const key = `${folder}/${Date.now()}-${require("crypto").randomUUID()}${extension ? "." + extension : ""}`;
    const command = new PutObjectCommand({ Bucket: r2Config.bucket, Key: key, ContentType: contentType });
    const uploadUrl = await getSignedUrl(r2, command, { expiresIn: 900, signableHeaders: new Set(["content-type"]) });
    return res.json({ uploadUrl, publicUrl: `${r2Config.publicBaseUrl}/${key}`, key });
  } catch (err) {
    console.error("R2 PRESIGN ERROR:", err);
    return res.status(500).json({ message: "Could not prepare media upload" });
  }
});

// Authenticated, bounded fallback when the browser cannot reach the R2 S3 endpoint.
// Keep large media on direct uploads to avoid exhausting the Render service.
const FALLBACK_LIMIT = 20 * 1024 * 1024;
const fallbackTypes = {
  images: {"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif","image/avif":"avif"},
  videos: {"video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov"},
  audio: {"audio/mpeg":"mp3","audio/mp4":"m4a","audio/wav":"wav","audio/x-wav":"wav","audio/ogg":"ogg","audio/webm":"webm","audio/aac":"aac","audio/flac":"flac"},
};
// Worker upload tickets: the browser never receives the permanent shared secret.
app.post("/api/media/worker-ticket", requireAdmin, (req,res)=>{
  res.set("Cache-Control","no-store");
  const secret=process.env.WORKER_UPLOAD_SECRET||"";
  let worker,publicBase;
  try {
    worker=new URL(process.env.WORKER_UPLOAD_URL||"");
    publicBase=new URL(r2Config.publicBaseUrl);
    if(!/^[a-f0-9]{64}$/i.test(secret)||[worker,publicBase].some(u=>u.protocol!=="https:"||u.username||u.password||u.search||u.hash||u.pathname!=="/"))throw Error("Invalid configuration");
  } catch {return res.status(503).json({message:"Configure Worker URL, shared secret and public media URL on Render"});}
  const {folder,contentType,size}=req.body||{};
  const mime=typeof contentType==="string"?contentType.trim().toLowerCase():"";
  if(typeof folder!=="string"||!Object.hasOwn(fallbackTypes,folder)||!Object.hasOwn(fallbackTypes[folder],mime))return res.status(415).json({message:"Unsupported media type"});
  if(!Number.isSafeInteger(size)||size<1||size>90000000)return res.status(413).json({message:"Worker upload supports files up to 90 MB"});
  const crypto=require("node:crypto");
  const key=folder+"/"+Date.now()+"-"+crypto.randomUUID()+"."+fallbackTypes[folder][mime];
  const expires=Math.floor(Date.now()/1000)+600;
  const signature=crypto.createHmac("sha256",secret).update(JSON.stringify([key,mime,size,expires])).digest("hex");
  return res.json({uploadUrl:worker.origin+"/upload/"+key,publicUrl:publicBase.origin+"/"+key,key,uploadToken:expires+"."+size+"."+signature,contentType:mime});
});

let fallbackActive = 0;
app.post("/api/media/upload-fallback", requireAdmin,
  (req, res, next) => {
    if (!r2Config.accountId || !r2Config.bucket || !r2Config.publicBaseUrl ||
      !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
      return res.status(503).json({message:"Cloudflare R2 is not configured on the backend"});
    }
    const folder = req.query.folder;
    const mime = (req.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (typeof folder !== "string" || !Object.hasOwn(fallbackTypes, folder) ||
      !Object.hasOwn(fallbackTypes[folder], mime)) {
      return res.status(415).json({message:"Unsupported media type for backend upload"});
    }
    if (Number(req.get("Content-Length")) > FALLBACK_LIMIT) {
      return res.status(413).json({message:"Backend upload limit is 20 MB"});
    }
    if (fallbackActive >= 2) return res.status(429).json({message:"Too many uploads. Try again shortly."});
    fallbackActive++;
    let released=false;
    const release=()=>{if(!released){released=true;fallbackActive--;}};
    res.once("finish",release);
    res.once("close",release);
    req.r2Fallback={folder,mime,extension:fallbackTypes[folder][mime]};
    next();
  },
  express.raw({type:()=>true,limit:FALLBACK_LIMIT,inflate:false}),
  async (req,res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) {
      return res.status(400).json({message:"Media file is empty or invalid"});
    }
    const {folder,mime,extension}=req.r2Fallback;
    const key=folder+"/"+Date.now()+"-"+require("node:crypto").randomUUID()+"."+extension;
    try {
      await r2.send(new PutObjectCommand({
        Bucket:r2Config.bucket,Key:key,Body:req.body,
        ContentType:mime,ContentLength:req.body.length,
      }), {abortSignal:AbortSignal.timeout(90000)});
      return res.status(201).json({publicUrl:r2Config.publicBaseUrl+"/"+key,key});
    } catch (error) {
      // Do not log raw SDK errors, headers, request URLs or credentials.
      const safeCode=value=>typeof value==="string"&&/^[A-Za-z0-9_-]{1,80}$/.test(value)?value:undefined;
      const chain=[error,error.cause,...(Array.isArray(error.errors)?error.errors.slice(0,4):[])].filter(Boolean);
      const codes=[...new Set(chain.flatMap(e=>[safeCode(e.name),safeCode(e.code),safeCode(e.Code),safeCode(e.errno),safeCode(e.syscall)]).filter(Boolean))];
      const status=error.$metadata?.httpStatusCode;
      // Classify message text without ever printing it, including for errors lacking a code.
      const messages=chain.map(e=>String(e.message||"")).join(" ");
      const hint=/getaddrinfo|ENOTFOUND|EAI_AGAIN/i.test(messages)?"DNS resolution":
        /certificate|TLS|SSL/i.test(messages)?"TLS connection":
        /socket hang up|ECONNRESET|network socket disconnected/i.test(messages)?"Connection reset":
        /timeout|timed out|abort/i.test(messages)?"Timeout":
        /credential|access key/i.test(messages)?"Credentials":
        /signature/i.test(messages)?"Signature":
        /access denied|forbidden/i.test(messages)?"Permissions":
        /bucket/i.test(messages)?"Bucket configuration":
        /invalid endpoint|invalid url|invalid hostname/i.test(messages)?"Endpoint configuration":"Unclassified";
      const diagnostic={codes,status:status||null,hint,attempts:error.$metadata?.attempts||null};
      console.error("R2 fallback upload failed",JSON.stringify(diagnostic));
      const detail=codes.join(", ")||"UploadError";
      return res.status(502).json({message:"Backend to R2 upload failed ("+detail+(status?", HTTP "+status:"")+"). "+hint+". Check Render logs."});
    }
  },
  (error,req,res,next)=>{
    if(error.type==="entity.too.large") return res.status(413).json({message:"Backend upload limit is 20 MB"});
    if(error.type==="encoding.unsupported") return res.status(415).json({message:"Unsupported upload encoding"});
    next(error);
  }
);

/* =========================
   SLUG FUNCTIONS
========================= */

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

  if (body.promptItems.length > 0) body.Prompt = body.promptItems[0].text;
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

/* =========================
   GET PROMPTS
========================= */

app.get("/api/prompts", async (req, res) => {
  try {
    const { mediaType, category, search } = req.query;

    const query = {};

    if (mediaType) {
      query.mediaType = mediaType;
    }

    if (category && category.toLowerCase() !== "all") {
      query.Category = category;
    }

    if (search) {
      query.Prompt = {
        $regex: search,
        $options: "i",
      };
    }

    const data = await Prompt.aggregate([
      {
        $match: query,
      },
      {
        $sample: {
          size: 400,
        },
      },
    ]);

    res.json(data);
  } catch (err) {
    console.error("GET PROMPTS ERROR:", err);

    res.status(500).json({
      message: err.message,
    });
  }
});

/* =========================
   CLICK
========================= */

app.get("/api/click", async (req, res) => {
  try {
    const post = await Click.findOne();

    res.json(post);
  } catch (err) {
    res.status(500).json({
      message: err.message,
    });
  }
});
/* =========================
   GET CATEGORIES
   Category is stored as ARRAY

   Example:
   Category: ["men", "couple"]
========================= */

app.get("/api/categories", async (req, res) => {
  try {
    const categories = await Prompt.aggregate([
      {
        $match: {
          Category: {
            $exists: true,
            $type: "array",
            $ne: [],
          },
        },
      },

      // Array ni individual categories ga split chestundi
      {
        $unwind: "$Category",
      },

      // Empty values remove
      {
        $match: {
          Category: {
            $exists: true,
            $nin: ["", null],
          },
        },
      },

      // Same category count
      {
        $group: {
          _id: {
            $toLower: {
              $trim: {
                input: "$Category",
              },
            },
          },
          name: {
            $first: "$Category",
          },
          count: {
            $sum: 1,
          },
        },
      },

      // Highest count first
      {
        $sort: {
          count: -1,
        },
      },
    ]);

    const result = categories.map((item) => ({
      name: item.name.trim(),

      count: item.count,

      slug: item.name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, ""),
    }));

    res.status(200).json(result);
  } catch (err) {
    console.error("❌ GET CATEGORIES ERROR:", err);

    res.status(500).json({
      message: "Failed to load categories",
      error: err.message,
    });
  }
});

/* =====================================================
   GET PROMPTS BY CATEGORY

   Example:
   /api/prompts/category/men
   /api/prompts/category/women?page=2&limit=24
===================================================== */

app.get("/api/prompts/category/:category", async (req, res) => {
  try {
    const { category } = req.params;

    const page = Math.max(parseInt(req.query.page) || 1, 1);

    const limit = Math.min(parseInt(req.query.limit) || 24, 50);

    const skip = (page - 1) * limit;

    const decodedCategory = decodeURIComponent(category);

    const filter = {
      Category: {
        $regex: `^${decodedCategory}$`,
        $options: "i",
      },
    };

    const [prompts, total] = await Promise.all([
      Prompt.find(filter)
        .sort({
          createdAt: -1,
        })
        .skip(skip)
        .limit(limit)
        .lean(),

      Prompt.countDocuments(filter),
    ]);

    res.status(200).json({
      prompts,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    console.error("GET CATEGORY PROMPTS ERROR:", err);

    res.status(500).json({
      message: "Failed to fetch category prompts",
      error: err.message,
    });
  }
});

/* =========================
   SEARCH
========================= */

app.get("/api/search", async (req, res) => {
  try {
    const { q } = req.query;

    if (!q) {
      return res.json([]);
    }

    const data = await Prompt.find({
      Prompt: {
        $regex: q,
        $options: "i",
      },
    }).limit(50);

    res.json(data);
  } catch (err) {
    res.status(500).json({
      message: err.message,
    });
  }
});

/* =========================
   GET SINGLE PROMPT
========================= */

app.get("/api/prompts/:id", async (req, res) => {
  try {
    const prompt = await Prompt.findById(req.params.id);

    if (!prompt) {
      return res.status(404).json({
        message: "Prompt not found",
      });
    }

    res.json(prompt);
  } catch (err) {
    res.status(500).json({
      message: err.message,
    });
  }
});

/* =========================
   GET PROMPT BY SLUG
========================= */

app.get("/api/prompts/slug/:slug", async (req, res) => {
  try {
    const prompt = await Prompt.findOne({
      slug: req.params.slug,
    });

    if (!prompt) {
      return res.status(404).json({
        message: "Prompt not found",
      });
    }

    res.json(prompt);
  } catch (err) {
    res.status(500).json({
      message: err.message,
    });
  }
});

/* =========================
   INCREASE PROMPT VIEW
========================= */

app.post("/api/prompts/:id/view", async (req, res) => {
  try {
    const prompt = await Prompt.findByIdAndUpdate(
      req.params.id,
      {
        $inc: {
          views: 1,
        },
      },
      {
        new: true,
      },
    );

    res.json(prompt);
  } catch (err) {
    res.status(500).json({
      message: err.message,
    });
  }
});

/* =========================
   TRENDING PROMPTS
========================= */

app.get("/api/trending", async (req, res) => {
  try {
    const data = await Prompt.aggregate([
      {
        $sort: {
          _id: -1,
        },
      },
      {
        $limit: 100,
      },
      {
        $sample: {
          size: 50,
        },
      },
    ]);

    res.json(data);
  } catch (err) {
    res.status(500).json({
      message: err.message,
    });
  }
});

/* =========================
   GET ADS
========================= */

app.get("/api/ads", async (req, res) => {
  try {
    const ads = await Ad.find({
      active: true,
    });

    if (!ads.length) {
      return res.status(404).json({
        message: "No active ads found",
      });
    }

    const weightedAds = [];

    ads.forEach((ad) => {
      const priority = Math.max(1, Math.min(10, ad.priority || 1));

      for (let i = 0; i < priority; i++) {
        weightedAds.push(ad);
      }
    });

    for (let i = weightedAds.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));

      [weightedAds[i], weightedAds[j]] = [weightedAds[j], weightedAds[i]];
    }

    res.json(weightedAds);
  } catch (err) {
    res.status(500).json({
      message: err.message,
    });
  }
});

/* =========================
   CREATE PROMPT
========================= */

// Accept only uploaded R2 image URLs; never fetch arbitrary submitted URLs.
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

app.post("/api/prompts", requireAdmin, async (req, res) => {
  try {
    normalizePromptFields(req.body);
    normalizeImageVariants(req.body);
    req.body.slug = await generateSlug(req.body.Prompt || "video-prompt");

    const prompt = await Prompt.create(req.body);

    /* Telegram */

    try {
      await sendTelegramPost(prompt);
    } catch (e) {
      console.log("Telegram Error:", e.message);
    }

    res.status(201).json(prompt);
  } catch (err) {
    console.error("CREATE PROMPT ERROR:", err);

    res.status(500).json({
      message: err.message,
    });
  }
});

/* =========================
   UPDATE PROMPT
========================= */

app.put("/api/prompts/:id", requireAdmin, async (req, res) => {
  try {
    normalizePromptFields(req.body);
    const previous = await Prompt.findById(req.params.id).select("slug mediaUrl mediaType imageVariants").lean();
    if (!previous) return res.status(404).json({ message: "Prompt not found" });
    normalizeImageVariants(req.body,previous);
    req.body.slug = previous.slug || await generateSlug(req.body.Prompt || "video-prompt", req.params.id);

    const updatedPrompt = await Prompt.findByIdAndUpdate(
      req.params.id,
      req.body,
      {
        new: true,
        runValidators: true,
      },
    );

    if (!updatedPrompt) {
      return res.status(404).json({
        message: "Prompt not found",
      });
    }

    res.json(updatedPrompt);
  } catch (err) {
    res.status(500).json({
      message: err.message,
    });
  }
});

/* =========================
   DELETE PROMPT
========================= */

app.delete("/api/prompts/:id", requireAdmin, async (req, res) => {
  try {
    const deletedPrompt = await Prompt.findByIdAndDelete(req.params.id);

    if (!deletedPrompt) {
      return res.status(404).json({
        message: "Prompt not found",
      });
    }

    res.json({
      success: true,
      message: "Deleted Successfully",
    });
  } catch (err) {
    res.status(500).json({
      message: err.message,
    });
  }
});

/* =========================
   AD VIEW
========================= */

app.post("/api/ads/:id/view", async (req, res) => {
  try {
    await Ad.findByIdAndUpdate(req.params.id, {
      $inc: {
        views: 1,
      },
    });

    res.json({
      success: true,
    });
  } catch (err) {
    res.status(500).json({
      message: err.message,
    });
  }
});

/* =========================
   AD CLICK
========================= */

app.post("/api/ads/:id/click", async (req, res) => {
  try {
    await Ad.findByIdAndUpdate(req.params.id, {
      $inc: {
        clicks: 1,
      },
    });

    res.json({
      success: true,
    });
  } catch (err) {
    res.status(500).json({
      message: err.message,
    });
  }
});

/* =====================================================
   SITEMAP
===================================================== */

app.get("/sitemap.xml", async (req, res) => {
  try {
    const smStream = new SitemapStream({
      hostname: "https://mvrprompts.com",
    });

    /* HOME */

    smStream.write({
      url: "/",
      changefreq: "daily",
      priority: 1.0,
    });

    /* IMAGES */

    smStream.write({
      url: "/images",
      changefreq: "daily",
      priority: 0.8,
    });

    /* VIDEOS */

    smStream.write({
      url: "/videos",
      changefreq: "daily",
      priority: 0.8,
    });

    /* CATEGORIES */

    smStream.write({
      url: "/categories",
      changefreq: "weekly",
      priority: 0.9,
    });

    const categories = await Prompt.distinct("Category");

    categories.forEach((category) => {
      if (!category) return;

      const slug = String(category)
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");

      if (slug) {
        smStream.write({
          url: `/categories/${slug}`,
          changefreq: "daily",
          priority: 0.7,
        });
      }
    });

    /* PROMPTS */

    const prompts = await Prompt.find({}, "slug updatedAt");

    prompts.forEach((prompt) => {
      if (prompt.slug) {
        smStream.write({
          url: `/prompt/${prompt.slug}`,
          lastmod: prompt.updatedAt,
          changefreq: "weekly",
          priority: 0.8,
        });
      }
    });

    smStream.end();

    const sitemap = await streamToPromise(smStream);

    res.header("Content-Type", "application/xml");

    res.send(sitemap.toString());
  } catch (err) {
    console.error("SITEMAP ERROR:", err);

    res.status(500).send(err.message);
  }
});
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    message: "MVR Prompts API is running",
    timestamp: new Date().toISOString(),
  });
});
/* =========================
   SERVER
========================= */

app.use((err, req, res, next) => {
  console.error("API error:", err.message);
  if (res.headersSent) return next(err);
  res.status(err.status === 400 ? 400 : 500).json({message:"Request failed"});
});

app.listen(process.env.PORT, () => {
  console.log(`Server running on port ${process.env.PORT}`);
});
