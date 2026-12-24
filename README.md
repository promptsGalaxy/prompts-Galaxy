# MVR Prompts

An AI image and video prompt library with public browsing, keyword/category search, saved prompts, email-based accounts, and an admin publishing workflow. Media originals and optional display variants are stored in Cloudflare R2.

## Project structure

```
backend/
  server.js             Database startup and graceful shutdown
  app.js                Express middleware and route registration
  routes/               Accounts, prompts, uploads, ads, engagement, sitemap
  controllers/          Admin prompt writes
  services/             Queries, credentials, email actions, media configuration
  middleware/           Authentication and persistent rate limits
  models/               Accounts, sessions, rate-limit windows
  utils/                Request validation and error handling
  tests/                HTTP and validation tests
  scripts/              Read-only orphan-media inventory
frontend/
  src/pages/            Lazy-loaded page routes
  src/components/       Cards, status views, searches, saved button
  src/hooks/            Shared paginated feeds and ad fetching
  src/utils/            Form normalization, prompt content and media upload
  src/styles/           Page and shared styles
cloudflare/             Signed Worker upload endpoint
.github/workflows/      Automated checks
```

## Development

Use Node 24 LTS (minimum Node 22.12).

1. Copy `backend/.env.example` to `backend/.env` privately and configure **a development MongoDB**, admin credentials and optional R2/Brevo/Worker settings.
2. From `backend`, run `npm ci`, `npm test`, then `npm start`.
3. From `frontend`, run `npm ci` and set `VITE_API_URL=http://localhost:5000` in a private `.env.local`. Run `npm run dev`.
4. Run `npm run lint` and `npm run build` in the frontend before deployment.

Secrets must remain server-side; frontend variables beginning with `VITE_` are public.

## API changes

- `GET /api/feed?mediaType=image&limit=24&before=<cursor>`: returns `{prompts,nextCursor}`, ordered by descending ObjectId. Request subsequent pages until the cursor is null. The legacy `/api/prompts` array endpoint remains, capped at 50 instead of returning up to 400 random full records.
- `GET /api/search/page?q=keyword&limit=24&before=<cursor>`: matches literal text in all stored prompt formats, descriptions and categories; the legacy `/api/search` array endpoint remains.
- Category URLs use the normalized category slug, including multi-word categories; counts are cached for 60 seconds and invalidated on admin writes.
- Trending sorts by all-time views rather than random sampling. It is not a recent-period trending chart.
- View/click endpoints return `{success,counted}`; a shared IP and item are counted at most once per fixed five-minute window, best-effort. The scheme is not fraud-proof and may undercount shared networks. Raw IP addresses are not stored; configure a random `RATE_LIMIT_SECRET` for keyed hashing. MongoDB TTL removes expired counters asynchronously.
- `GET /api/saved/:id` checks a single saved prompt without loading the entire collection. `GET /api/saved/page?page=1&limit=24` loads a bounded, ordered page of saved prompt cards (up to 50 per page); counts reflect saved references and deleted prompts may leave gaps. The legacy array endpoint is capped at 50 to keep older clients bounded. No saved references are removed. Deploy the backend before the frontend; the new frontend can fall back to the legacy array response only during a rolling deployment.
- `GET /health` returns 503 unless MongoDB is connected and responds to a bounded real ping (2 seconds). Monitor this endpoint and separately `/api/feed?mediaType=image&limit=1` to check an uncached database query.
- The default first page of public image/video feeds uses a 30-second, per-process cache with concurrent read coalescing. Create/edit/delete prompt operations invalidate it; filtered and paginated reads bypass it. No error responses are cached; view counts may lag by up to 30 seconds.
- Dependencies are updated using the lockfiles; run `npm audit` in both workspaces and evaluate any new advisory before deployment.
- Frontend requests time out after 30 seconds. Public prompt/search/category/ad GET requests retry once after a short jittered delay on transient network errors or HTTP 408/500/502/503/504, but not on cancellations, authorization errors or rate limits. Mutating and authenticated requests are never automatically retried.
- Slow requests (at least one second), aborted requests and server errors log the route template, request ID, status, duration and safe error identifiers without request bodies, tokens, IPs or query parameters. The response includes an `X-Request-Id` for troubleshooting.
- Admin sessions issued before this release need fresh login. Configure `ADMIN_SESSION_SECRET` or the existing Worker secret to invalidate sessions on password rotation; otherwise increment `ADMIN_SESSION_VERSION` manually.

All public keyword search routes now share the persistent search rate limiter, including legacy and feed routes. Search still uses bounded case-insensitive substring matching, so very large catalogs may need a dedicated search index/service. Concurrent category rebuilds are coalesced. Database selection/connection times are limited to 10 seconds and inactive database sockets time out after 20 seconds; key read queries use server-side execution budgets. Production database indexes will be built by Mongoose; check load and disk use on staging first.

## Deployment checklist

- Back up MongoDB and verify a staging environment. Set `TRUST_PROXY_HOPS` to the verified proxy hop count (default 0); incorrect configuration can incorrectly group users or allow forwarded-address spoofing. The backend never auto-trusts forwarded addresses, accepts explicit values 0–5, and warns on Render when the zero/default configuration needs verification. Check all ingress paths before setting a nonzero count.
- Deploy backend **before** frontend (new paginated endpoints and saved-state check). Check health, public feed, category search, account verification/reset, admin login and a real test media upload. Restarting the old frontend remains possible but legacy feed responses are bounded.
- Deploy frontend and verify mobile/desktop navigation, media, copy/share, saved prompts, ads and error states. Roll back by deploying prior commits; no destructive schema migration is included.
- Register backend `/sitemap.xml` with the public domain's sitemap routing or search console. Vercel SPA remains client-rendered: crawler-independent social sharing metadata and true page HTTP status codes require an SSR/prerender or server route implementation. Do not point robots.txt to an unverified API URL.
- `npm run media:report-orphans` in backend generates a **read-only** inventory of R2 objects older than seven days not referenced by current prompt/ad/click records. This is not a deletion list; external links, backups, old records and unfinished edits may still reference those objects.
- Existing migration and Worker instructions: [AUTH-SETUP.md](AUTH-SETUP.md), [IMAGE-DELIVERY.md](IMAGE-DELIVERY.md), [MEDIA-MIGRATION.md](MEDIA-MIGRATION.md), [WORKER-UPLOAD.md](WORKER-UPLOAD.md).

No live cloud credentials or services are required to run the included unit/HTTP tests. Live upload, email delivery, Mongo queries/indexes and deployment need staging validation. Telegram notifications now use the native HTTPS API with a bounded timeout; existing BOT_TOKEN and default channel are preserved. No repository-wide license has been chosen; the owner should select one if public reuse is intended.

## Admin workspace

Sign in with the configured administrator account and open `/admin`. The workspace contains:

- **Overview:** database-backed account, verification, prompt, view and campaign totals. Metrics are current when loaded or refreshed and ad impressions/clicks are all-time recorded counts.
- **Prompt library / Create prompt:** paginated search, media-type filtering, publish/edit/delete, existing R2 upload and original-image preservation, plus an optional existing media URL.
- **Registered users:** searchable paginated email addresses, verification status and registration dates. The registered-account metric includes both verified accounts and initiated/pending signups; the configured administrator email is excluded. No passwords, hashes, tokens or session details are included.
- **Email settings:** switch between Brevo (default) and Resend for registration, re-verification and password recovery. Provider selection persists in MongoDB, while API keys stay in backend environment variables. Setup instructions: [AUTH-SETUP.md](AUTH-SETUP.md#enable-resend-alongside-brevo).
- **Ad control:** create and edit campaigns with an image URL or existing R2 upload, advertiser, destination, call-to-action, priority (1–10), optional schedule and enabled/paused state. Dates entered in the browser's local timezone are submitted as UTC instants. An enabled campaign is served only within its configured dates. Views, clicks and click rate are recorded using the existing engagement endpoints. Deleting a campaign removes its record and historical counts, not its media file.

The new `/api/admin/overview`, `/api/admin/users` and `/api/admin/ads` routes require an authenticated admin session and return `Cache-Control: no-store`. Ad modifications use the existing Ad model and public ad delivery logic; no data migration or new credentials are required. User counts and ad delivery should be verified against a development or staging database before production rollout.
