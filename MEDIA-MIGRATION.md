# Cloudinary to R2 (manual, local)
Use Node 22+ in the backend directory. Install existing dependencies and install sharp locally with npm install --no-save --package-lock=false sharp. No Render or Worker change required. Back up the entire MongoDB database first (e.g. mongodump). Keep Cloudinary files active. In backend/.env set MONGO_URL, WORKER_UPLOAD_URL, WORKER_UPLOAD_SECRET (same as deployed Worker), R2_PUBLIC_BASE_URL and CLOUDINARY_CLOUD_NAME. Never share or commit secrets or migration journals.

Run:
    node test-migration-urls.js
    node migrate-cloudinary-to-r2.js
    node migrate-cloudinary-to-r2.js --apply --limit 5

Dry run reads MongoDB only; no transfers or updates. Apply checks Worker health, downloads current public Cloudinary delivery bytes (not necessarily original masters), streams to disk (max 90 MB per file), signs a short-lived Worker ticket locally, uploads with conditional write, verifies public R2 size/MIME/SHA-256 and media range requests. Deterministic keys allow safe retries and deduplication. Static JPEG/PNG prompt images also get up to three WebP display copies, with original delivery bytes retained. Animated or unsupported images remain original-only. Variant failures are logged; verified originals may still migrate. Cloudinary player embeds are converted to MP4 delivery URLs; player features/adaptive streaming are not carried over. Private, invalid or oversized assets are skipped. Cloudinary transfer/transform costs and R2 storage/operations may apply.

Scans Prompt.mediaUrl/audioUrls/videoUrls, Ad.imageUrl and Click.mediaUrl. Other URLs are untouched. Entire document is left unchanged if required transfer fails. Journal old/new fields before each conditional MongoDB update. IDs, slugs, categories, text, saved prompts, views and timestamps remain unchanged. Avoid admin edits and run one script instance at a time. Failed or rolled-back uploads can leave unused R2 objects. Check first five posts visually and verify original downloads, network variants, audio/video playback. Then run:
    node migrate-cloudinary-to-r2.js --apply
Only after successful validation consider retiring Cloudinary. Never delete originals automatically.

Rollback: use actual journal filename printed by script. Preview with:
    node migrate-cloudinary-to-r2.js --rollback "migration-journals/ACTUAL-FILE.jsonl"
Restore with:
    node migrate-cloudinary-to-r2.js --rollback "migration-journals/ACTUAL-FILE.jsonl" --apply
Roll back newest batches first. Only matching migrated values are restored, including old variant fields. No R2 objects are deleted. Keep journal backups secure. This script is not run at app startup or deployment. Live test required on your own PC.