# Move existing Cloudinary media to Cloudflare R2

The current website and admin panel already support R2 direct uploads and ordinary video URLs. This is a separate manual script, not a server endpoint, and nothing is migrated at deployment. It scans Prompt.mediaUrl, Prompt.audioUrls, Prompt.videoUrls, Ad.imageUrl and Click.mediaUrl. Existing R2 and unrelated URLs are not touched. Prompt IDs, slugs, saved prompts, views, categories, text and timestamps are preserved. Run on your own computer, not Render.

## Prepare
- Export a complete MongoDB backup using your database backup/export tooling. Keep Cloudinary originals until you have verified all posts and backups.
- Use Node 22+; install existing backend dependencies (npm ci, or npm install if the lockfile needs repair).
- In backend/.env configure MONGO_URL, CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, R2_PUBLIC_BASE_URL (e.g. https://media.mvrprompts.com), and CLOUDINARY_CLOUD_NAME (the actual Cloudinary cloud name). R2 credentials need object read/write permissions for the target bucket. Never commit .env.
- Confirm your public R2 domain serves the exact uploaded bytes without image transformations, and CORS permits the website origin to GET and HEAD and the existing admin browser to PUT via the S3 endpoint.
- Test with a staging database and bucket first.

## Run (from backend)
    node test-migration-urls.js
    node migrate-cloudinary-to-r2.js
    node migrate-cloudinary-to-r2.js --limit 5
    node migrate-cloudinary-to-r2.js --apply --limit 5

The first two migration commands are read-only plans; they do not download or upload media or change MongoDB. The last command migrates at most five matching documents. Check each post in the website; ensure images, video playback/seeking and audio work. Then:

    node migrate-cloudinary-to-r2.js --apply

Each file is downloaded to a temporary disk file (max 500 MB), uploaded under a SHA-256-based key, checked against R2 metadata, then downloaded from the public R2 URL and compared by size and SHA-256. Audio/video range requests are also verified. Public Cloudinary player embeds are converted to an H.264/AAC MP4 delivery URL; original custom player behavior/transformations and adaptive streaming are not preserved. Direct URLs keep existing delivery transformations; this migrates delivered files, not necessarily original master assets. Private, unsupported, custom-host, unrecognized MIME and failed URLs are not automatically migrated. No Cloudinary file is deleted. If any media transfer fails for a document, that document's links are unchanged. Failed transfers may leave unused R2 objects. Only one script instance should run at a time. Avoid admin media edits during migration; compare-and-set prevents overwriting changed link fields. The process is serial and may consume substantial local data and Cloudinary delivery/transformation credits.

## Backup and rollback
Every changed document's old/new media fields are written to a local JSONL journal before its MongoDB update. Keep all journals in a secure separate backup. The script prints the journal filename. To preview rollback:

    node migrate-cloudinary-to-r2.js --rollback "migration-journals/<actual-file>.jsonl"

To restore links (only when they still match the migrated values):

    node migrate-cloudinary-to-r2.js --rollback "migration-journals/<actual-file>.jsonl" --apply

For multiple batches, roll back journals newest first. Rollback does not delete R2 objects. A conflict means manual review is necessary. Keep the Cloudinary account and files active until validation and rollback window are complete.

## Limitations
The script cannot discover unreferenced Cloudinary assets. Check private assets, unusual URLs, unsupported media, existing transformations and delivery logs manually. It does not switch the website to Cloudflare Stream or transcode uploaded R2 media. R2 is object storage; use browser-compatible files (MP4 H.264/AAC recommended for video).
