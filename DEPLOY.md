# Deploying imastudio

Production layout:

```
ima-labs.com, www       → Vercel     (frontend/: landing + app)
api.ima-labs.com        → Railway    service "api" (NestJS API + video queue worker + ffmpeg), volume /data
                          Railway    service "Redis" (BullMQ queue), private network only
                          Railway    service "neo4j" (knowledge graph), volume /data, private network only
Postgres + sign-in      → Supabase   (the current project becomes production)
Sign-in / invite emails → Resend SMTP, configured in Supabase
Video                   → Higgsfield, webhooks to https://api.ima-labs.com/webhooks/higgsfield
```

Steps are grouped by when they can happen. **A** is done in code. **B** can be done now. **C** needs the
Railway and Vercel projects to exist.

---

## A. Already in the code

- `backend/Dockerfile`: Node 24, Debian `ffmpeg`, DejaVu fonts, the embeddings model baked into the image, dev
  dependencies pruned.
  - The bundled `ffmpeg-static` Linux build has no `drawtext`, so burned-in subtitles would fail there. The image
    sets `FFMPEG_PATH=/usr/bin/ffmpeg`.
  - Verified in the image: all 4 subtitle styles with Cyrillic, cards, probe, QC key frame.
- Railway settings live in the dashboard (C1), not in a file. Railway deprecated `railway.json` (Config as Code),
  and new services can't opt in. Its replacement, `.railway/railway.ts`, is optional; it would only be worth it to
  recreate environments from code.
- **One replica only.** Live progress (SSE), Cancel and resuming runs after a restart live in the memory of one
  process. The video worker runs inside the API process.
- Redis connects with `family: 0`, which Railway's IPv6 private network needs.
- CORS allows only `APP_URL`, plus `CORS_ORIGINS`. Localhost is also allowed outside production. Requests without
  an Origin header (MCP clients, webhooks) are unaffected.
- Tracing is off in production unless `OTEL_EXPORTER_OTLP_ENDPOINT` is set.
- Media paths saved as absolute laptop paths are re-rooted at `MEDIA_DIR` when read. This covers Soul ID portraits
  for the QC face check, clip files of old runs and clip registration.
- `npm run graph -- export|import <file>`: copies the Neo4j graph as JSON.
  - Import goes into an empty database only.
  - Verified: 65 nodes and 203 relationships, identical after the copy.
- `npm run media -- pack|share|clean` and `node dist/scripts/media.js unpack '<link>'`: one-off copy of
  `backend/media` (and the graph export) to the server, through a temporary private Supabase Storage bucket.
  - The archive is about 36 MB. The free plan's file limit is 50 MB.
- `frontend/.env.example`, and `metadataBase` set to https://ima-labs.com for share previews.

## B. Can be done now

### B1. Email: Resend SMTP (required for invites)

Supabase's built-in email only delivers to members of your Supabase organization, at 2 emails per hour. Invites to
anyone else fail with `email_address_not_authorized`. Every magic-link sign-in is an email too.

1. Sign up at resend.com and go to Domains → Add `ima-labs.com` (region: EU or US, whichever is closer).
2. Add the DNS records Resend shows (MX + TXT for SPF on a `send` subdomain, and a DKIM TXT) at your registrar.
   Wait for "Verified".
3. In Resend → API Keys, create a key with "Sending access" only.
4. In Supabase → Authentication → Emails → SMTP Settings, enable custom SMTP:
   - Host `smtp.resend.com`, port `465`, user `resend`, password = the API key.
   - Sender email `login@ima-labs.com`, sender name `imastudio`.
5. In Supabase → Authentication → Rate Limits, set emails per hour to about 30.
6. Optional: adjust the Magic Link and Invite templates in Authentication → Emails.

### B2. Supabase: lock down production, split off development

The local backend and production must not share a database. On boot the API resumes every run with status
`running`, so a laptop and the server would both execute (and pay for) the same run.

1. In the **current project** (production):
   - Authentication → Sign In / Providers: turn **off** "Allow new users to sign up". Invites still work.
   - Authentication → URL Configuration: Site URL `https://ima-labs.com`. Redirect URLs: `https://ima-labs.com/**`
     and `http://localhost:3000/**` (remove the localhost one once the dev project is in use).
2. Create a second free project, `imastudio-dev`, and use its keys locally:
   - Point the root `.env` (`DATABASE_URL` session pooler 5432, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
     `SUPABASE_SECRET_KEY`) and `frontend/.env.local` at the dev project.
   - Run `cd backend && npm run migrate`.
   - In the dev project's URL Configuration, set Site URL `http://localhost:3000` and Redirect URLs
     `http://localhost:3000/**`.
   - Dev emails reach only you with the built-in sender, which is fine for development.
3. Note the **production** values somewhere safe (a password manager). They go into Railway and Vercel in step C.

### B3. Before copying data: export the graph

```bash
cd backend && npm run graph -- export ~/imastudio-graph.json   # reads the local Neo4j from ../.env
```

Do this before `.env` is switched to the dev project if your local Neo4j will change. The graph lives only in the
local Docker container.

### B4. Spending limits

- Anthropic Console: set a monthly spend limit on the production API key. The code has no cap.
- Higgsfield: keep the balance low, or set an alert if the dashboard offers one.

## C. After creating the Railway and Vercel projects

### C1. Railway project `imastudio` (Hobby plan)

**Redis:** New → Database → Redis. Nothing to configure.

**neo4j:**
1. Create it with New → Docker Image: type `neo4j:5` and press Enter. Clicking a suggestion opens Docker Hub
   instead. Rename the service to `neo4j`.
2. Add a volume mounted at `/data`.
3. Variables:
   ```
   DB_PASSWORD=<long random password, letters and digits, 24+ characters>
   NEO4J_AUTH=neo4j/${{DB_PASSWORD}}
   NEO4J_server_default__listen__address=::
   NEO4J_server_memory_heap_max__size=512m
   NEO4J_server_memory_pagecache_size=256m
   NEO4J_db_tx__log_preallocate=false
   NEO4J_db_tx__log_rotation_size=16M
   ```
   - The image turns **every** `NEO4J_*` variable into a config setting and refuses to start on unknown ones. The
     password variable therefore must not start with `NEO4J_`.
   - `listen__address=::` is needed because the private network is IPv6. Neo4j listens on IPv4 only by default.
   - The transaction-log settings matter because Neo4j otherwise preallocates about 256 MB of logs per database, which fills
     a 500 MB volume (`No space left on device`).
   - The password from `NEO4J_AUTH` only applies on the first successful start. To change it, wipe the volume.
4. No public domain. Check the logs for `Bolt enabled on ...` and `Started.`. A green status alone doesn't mean the
   database is up.

**api:**
1. New → GitHub Repo → this repository. Rename the service to `api`.
2. Settings:
   - Source: Root Directory `backend`. Leave the Config-as-code file path empty.
   - Build: builder Dockerfile (found as `backend/Dockerfile`), Watch Paths `/backend/**`.
   - Deploy:
     - Pre-deploy Command `node dist/scripts/migrate.js`.
     - Custom Start Command empty (the Dockerfile's `node dist/main.js`).
     - Healthcheck Path `/health`, timeout 120.
     - Replicas **1**.
     - Restart Policy On Failure, 5 retries.
3. Add a volume mounted at `/data`. Media goes to `/data/media`, which is already the image's `MEDIA_DIR`.
4. Variables (production values from B2):
   ```
   PORT=3001
   ANTHROPIC_API_KEY=...
   HIGGSFIELD_API_KEY=KEY_ID:KEY_SECRET
   DATABASE_URL=<prod Supabase session pooler, port 5432>
   SUPABASE_URL=https://<prod-ref>.supabase.co
   SUPABASE_SECRET_KEY=sb_secret_...
   ADMIN_EMAIL=<your admin email>
   APP_URL=https://ima-labs.com
   PUBLIC_BASE_URL=https://api.ima-labs.com
   HIGGSFIELD_WEBHOOK_SECRET=whsec_...        # step C5; leave unset until then (polling still works)
   REDIS_URL=${{Redis.REDIS_URL}}
   NEO4J_URL=bolt://${{neo4j.RAILWAY_PRIVATE_DOMAIN}}:7687
   NEO4J_USER=neo4j
   NEO4J_PASSWORD=${{neo4j.DB_PASSWORD}}
   QC_MAX_ATTEMPTS=1                          # optional: same as local; default is 2
   ```
   - Leave out `MEDIA_DIR`, because the image's `/data/media` is the volume. A local `./media` would write past the
     volume, and files would vanish on every deploy.
   - Leave out `OTEL_EXPORTER_OTLP_ENDPOINT`, `NODE_ENV` and `VIDEO_PROVIDER` (defaults to `higgsfield`).
   - `SUPABASE_PUBLISHABLE_KEY` is read only by the frontend.
   - Add `LLM_*`, `VIDEO_*` or `QC_*` only to override the defaults.
   - The API exits on boot if Neo4j is unreachable, so get neo4j to `Started.` first.
5. Networking → Custom Domain `api.ima-labs.com`, target port 3001. Railway shows a CNAME record (and a TXT for
   verification): add them at your registrar. If the DNS is on Cloudflare, use **DNS only** (grey cloud), because
   the proxy buffers the live progress stream.
6. Deploy. The pre-deploy step applies migrations (they are idempotent), then `/health` must return 200.
7. Check: open `https://api.ima-labs.com/health`. In the deploy logs, look for "imastudio API listening on port …"
   and no Redis or Neo4j connection errors.

### C2. Copy data to Railway

Install the Railway CLI (`brew install railway`), then run `railway login` and `railway link` in the repo.

**Graph.** Upload the export from B3, then import it inside the api container, which reaches
`neo4j.railway.internal`. The temporary bucket goes into whichever Supabase project your `.env` points at (dev
is fine). The signed link works from anywhere.

```bash
cd backend && npm run media -- share ~/imastudio-graph.json   # prints a 1-hour link
railway ssh --service api                                      # a shell in the running container; there:
node dist/scripts/graph.js import '<link>'
```

**Media.** The same way:

```bash
cd backend && npm run media -- pack             # prints: node dist/scripts/media.js unpack '<link>'
railway ssh --service api                       # paste the printed command (valid for 1 hour)
npm run media -- clean                          # back on your machine: deletes the uploads and the bucket
```

Check: the world pages show their posters, the old clips play, and the joins open.

### C3. Vercel

1. Add New → Project → import this repository. Root Directory `frontend`. Next.js is detected automatically.
2. Environment Variables (Production):
   ```
   NEXT_PUBLIC_API_URL=https://api.ima-labs.com
   NEXT_PUBLIC_SUPABASE_URL=https://<prod-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```
3. Domains:
   - Add `ima-labs.com` and `www.ima-labs.com`. Make the **apex the primary** domain and redirect www to it (308).
     Vercel may suggest the reverse. If the site is served on www, magic links fall back to the Site URL root
     (`/?code=...`, no session), because only `https://ima-labs.com/**` is an allowed redirect. CORS would also
     block API calls from the www origin.
   - Add the A record or CNAME Vercel shows at your registrar.
   - On Cloudflare, DNS only.
4. The Hobby plan is for non-commercial use. Move to Pro before charging users.
5. Preview deployments get `*.vercel.app` URLs, and their API calls are blocked by CORS. To use one, add its URL
   to `CORS_ORIGINS` on Railway and to Supabase Redirect URLs.

### C4. DNS summary (at the registrar)

| Name | Type | Value |
|---|---|---|
| `@` | A / ALIAS | from Vercel |
| `www` | CNAME | from Vercel |
| `api` | CNAME (+ TXT) | from Railway |
| Resend records | MX, TXT (SPF), TXT (DKIM) | from Resend (B1) |

### C5. Higgsfield webhooks

In the Higgsfield console, create a webhook signing secret. Then put `HIGGSFIELD_WEBHOOK_SECRET` on the Railway api
service and redeploy. The API adds `?hf_webhook=https://api.ima-labs.com/webhooks/higgsfield` to each request by
itself, because `PUBLIC_BASE_URL` is https.

### C6. Smoke test

1. Sign in at https://ima-labs.com with the admin email. The magic link should arrive from `login@ima-labs.com`.
2. Check that worlds, runs and old clips are there, and that the knowledge graph shows on a world page.
3. Start a run and stop at the script gate. Everything so far is free, apart from LLM tokens.
4. Run one cheap episode end to end: 480p, 5 s. Video arrives by webhook, QC passes.
5. Export it with burned-in subtitles, and join two clips.
6. Request access from another email on the landing page, approve it as admin, and check that the invite arrives.
7. In Railway → api → Metrics, check memory during an export. Raise the limit if it is near the cap.

### C7. Afterwards

- Backups: the Supabase free plan has none. Run a weekly `pg_dump` of the production database, or upgrade to Pro.
  A Railway cron for this can be added later.
- Media under `/media/...` is public to anyone who has the exact URL (run ids are random UUIDs). Before an open
  launch, move to private storage with signed links.
- The old local Postgres and Neo4j containers can go once production is verified. Keep `~/imastudio-graph.json`.
