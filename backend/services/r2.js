const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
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

module.exports = { r2Config, r2, PutObjectCommand, getSignedUrl };
