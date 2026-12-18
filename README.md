# imastudio

Type an idea, get a short AI-generated video clip. A team of AI agents writes and checks the script, you approve it and the first frames, and only then is the video generated with [Higgsfield](https://higgsfield.ai). Every paid step waits for your approval.

> **About this repository.** This is a cut-down version of a system I built for a marketing agency that produces a lot of AI-generated video. Client-specific parts are not included. What's here is the core pipeline: agents, knowledge base, human review, video generation and clip assembly. It runs locally with your own API keys.

**Stack:** Next.js (UI), NestJS (API), LangGraph.js (agent orchestration), Claude (`@anthropic-ai/sdk`), PostgreSQL + pgvector, Neo4j, Redis + BullMQ, FFmpeg, OpenTelemetry + Jaeger, MCP.

## What it does

1. **Idea.** Describe a clip on the studio's Home page. A new idea starts a new story with its own world, or you can continue an existing story.
2. **Story world.** For a new story, an agent writes a story bible (characters with a fixed look, setting, rules, visual style) into that story's own knowledge base.
3. **Script.** A head-writer agent directs a researcher, a screenwriter, a continuity checker and a dialogue editor until the script is consistent with the story's canon.
4. **Your review.** You approve, edit or send back the script, and pick the model, resolution, aspect ratio, clip length and sound. You see the price before anything is paid for.
5. **First frames.** One still frame per shot (about $0.004 each). You approve them or ask for changes.
6. **Video.** Higgsfield animates the approved frame into a clip of exactly the length you picked. Speech and lip-sync come from the model's built-in audio.
7. **Quality check.** Claude reviews a frame of the clip; low scores are regenerated.
8. **Watch.** The clip plays on the run page. On the **Clips** page you can merge clips from any run, losslessly, with optional subtitles.

## Run it locally

### Requirements

- [Node.js](https://nodejs.org) 22 or newer
- A **Supabase project** (the free plan is enough): the database (Postgres with pgvector) and sign-in
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Redis, Neo4j and Jaeger run in containers)
- An **Anthropic API key**: [console.anthropic.com](https://console.anthropic.com), API keys
- A **Higgsfield API key** (optional for a first try): [console.higgsfield.ai](https://console.higgsfield.ai). The API is billed from its own pay-as-you-go balance, which is separate from a higgsfield.ai app subscription. Top it up in the console.

FFmpeg is bundled (`ffmpeg-static`); nothing else needs installing.

### Steps

```bash
# 1. Configuration
cp .env.example .env
#    then edit .env: ANTHROPIC_API_KEY, HIGGSFIELD_API_KEY as KEY_ID:KEY_SECRET,
#    DATABASE_URL (Supabase -> Connect -> Session pooler), SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
#    SUPABASE_SECRET_KEY and ADMIN_EMAIL (your own email: the admin account)
#    and create frontend/.env.local with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

# 2. Databases (Postgres is Supabase; the rest runs locally)
docker compose up -d redis neo4j jaeger

# 3. API (http://localhost:3001)
cd backend
npm install
npm run migrate      # creates the tables
npm run seed         # loads the example story world "The Lantern Keepers"
npm run dev          # wait for "imastudio API on http://localhost:3001"; the first start creates the admin account

# 4. UI (http://localhost:3000), in a second terminal
cd frontend
npm install
npm run dev
```

Open http://localhost:3000/signin, enter the admin email and open the link from your inbox. Then describe an idea and press **Start writing**. http://localhost:3000 is the landing page.

### Accounts

Sign-up is closed. People ask for access with the form on the landing page; the admin approves them on the **Admin** page, which emails them a Supabase invite. Each account sees only its own worlds, runs, characters and clips. Everything made before accounts existed belongs to the admin.

In the Supabase dashboard, once:

- **Authentication -> URL Configuration**: Site URL `http://localhost:3000`, and add `http://localhost:3000/**` to Redirect URLs.
- **Authentication -> Sign In / Providers**: turn off **Allow new users to sign up** (invites still work).
- Supabase's built-in email sends only a few emails an hour. Before inviting real people, connect your own SMTP (Authentication -> Emails).

### Try it without paying for video

Set `VIDEO_PROVIDER=mock` in `.env` and restart the API. Frames and clips are then rendered locally as placeholder cards (with a quiet audio track), so the whole flow works for free; only the Claude calls cost money (cents per run). Switch back to `VIDEO_PROVIDER=higgsfield` for real video.

Typical Higgsfield costs with the default model (Seedance 2.5): a 10-second 480p clip is about $1.18 plus $0.004 for its first frame. The approval screen always shows the price for your settings.

### Useful addresses

| Address | What |
|---|---|
| http://localhost:3000 | Landing page |
| http://localhost:3000/studio | The app |
| http://localhost:3001/health | API health and video configuration |
| http://localhost:3001/mcp | MCP server (connect Claude Desktop, Claude Code or MCP Inspector) |
| http://localhost:16686 | Jaeger: traces of every agent step, LLM call and video job |
| http://localhost:7474 | Neo4j browser (`neo4j` / `storyforge`) |

The passwords in `docker-compose.yml` are for local development only. Change them before deploying anywhere. They still say `storyforge` because the local Docker volumes were created under the project's old name, StoryForge. They will be renamed when the local database is replaced.

**Upgrading a checkout from the StoryForge name:** the containers are now named `imastudio-*`. Stop the old ones once with `docker compose -p storyforge down`. This keeps your data. Then start as usual: the new containers reuse the same `storyforge_pgdata` and `storyforge_neo4jdata` volumes.

### Good to know

- **The first knowledge-base search** downloads a small local embedding model (`all-MiniLM-L6-v2`, about 25 MB) and takes a few seconds.
- **Interrupted runs resume.** Stop the API mid-run and start it again: runs continue from their last checkpoint. A failed run has a **Resume from checkpoint** button.
- **Webhooks (optional).** By default the API polls Higgsfield every 5 seconds. To receive webhooks instead, expose the API over HTTPS (for example `cloudflared tunnel --url http://localhost:3001`), set `PUBLIC_BASE_URL` to that address and `HIGGSFIELD_WEBHOOK_SECRET` to the `whsec_...` secret from the Higgsfield console.
- **Everything in Docker.** `docker compose --profile app up` also builds and runs the API and UI.

## Features

- **Stories and worlds.** Each story has its own knowledge base, knowledge graph, long-term memory, characters and voices, so stories never mix. `npm run seed` only rebuilds the example world.
- **Clip length is exact.** One run makes one clip of exactly the length you pick. For a continuation or another angle, make another clip in the same story and merge them on the Clips page.
- **Models.** Seedance 2.5 (default), Kling 3.0 Pro and Hailuo 2.3, chosen per run. A model is one data entry in [video-models.ts](backend/src/media/video-models.ts).
- **Character consistency.** Each character's look is written into every prompt. On the **Characters** page you can train a Higgsfield Soul ID for a character (about $2.50 once). Every first frame with that character is then drawn with it.
- **Sound.** Dialogue is voiced and lip-synced by the video model, with one fixed voice description per character so voices stay consistent across clips.
- **Merging.** Clips with the same encoding are merged without re-encoding; subtitles are a separate, switchable track.

## How it works

```
START → guardrail ─(rejected)→ END
          ↓
       world_builder   new story: write its bible into a new world / continuing: recall that world's memory
          ↓
       planner         one clip of N seconds → scenes that fit in it
          ↓
       writers_room    supervisor pattern: the head writer (Claude) directs
          │              researcher (knowledge-base tools), screenwriter, continuity checker (GraphRAG), dialogue editor
          ↓
       human_review    pauses for you: approve / edit / send back (with video settings)
          ↓
       storyboard      shot prompt with the world's style, character looks, dialogue, sound, voices
          ↓
   ┌→ keyframes       first frame per shot (SOUL V2, Soul ID characters)
   └─ frame_review    pauses for you: approve, or redo frames with a note
          ↓
   ┌→ video           Higgsfield image-to-video, async via BullMQ
   └─ qc              audio check + Claude vision score; low score → refined prompt → regenerate
          ↓
       library → memory_writer → END
```

### Where things live

| Area | Code |
|---|---|
| Agent graph, retries, checkpoints | [agents/graph.ts](backend/src/agents/graph.ts), [agents.service.ts](backend/src/agents/agents.service.ts) |
| Multi-agent writers' room | [writers-room/head-writer.ts](backend/src/agents/writers-room/head-writer.ts), [subagents.ts](backend/src/agents/writers-room/subagents.ts) |
| Tool calling and structured output | [llm/llm.service.ts](backend/src/llm/llm.service.ts), [agents/tools/kb-tools.ts](backend/src/agents/tools/kb-tools.ts), [agents/schemas.ts](backend/src/agents/schemas.ts) |
| Guardrails | [agents/guardrails.ts](backend/src/agents/guardrails.ts) |
| Human review gates | [nodes/human-review.ts](backend/src/agents/nodes/human-review.ts), [nodes/frame-review.ts](backend/src/agents/nodes/frame-review.ts) |
| Story worlds | [worlds/worlds.service.ts](backend/src/worlds/worlds.service.ts), [nodes/world-builder.ts](backend/src/agents/nodes/world-builder.ts) |
| Knowledge base: hybrid search, graph, entity resolution | [knowledge/](backend/src/knowledge) |
| Long-term memory | [memory/memory.service.ts](backend/src/memory/memory.service.ts), [nodes/memory-writer.ts](backend/src/agents/nodes/memory-writer.ts) |
| Video models, Higgsfield client, webhooks, queue | [media/](backend/src/media) |
| Characters (Soul ID, voices) | [characters/](backend/src/characters) |
| Quality check | [nodes/qc.ts](backend/src/agents/nodes/qc.ts) |
| Clip library and merging (FFmpeg) | [library/](backend/src/library), [media/ffmpeg.service.ts](backend/src/media/ffmpeg.service.ts) |
| Evals and request insights | [evals/](backend/src/evals) (`npm run eval`), [insights/](backend/src/insights) |
| MCP server | [mcp/mcp.controller.ts](backend/src/mcp/mcp.controller.ts) |
| Tracing | [tracing.ts](backend/src/tracing.ts) |
| UI | [frontend/app](frontend/app), [frontend/components](frontend/components) |

### Claude models

Set in `.env`:

| Variable | Default | Used for |
|---|---|---|
| `LLM_PRIMARY_MODEL` | `claude-opus-5-5` | Creative and critic agents |
| `LLM_FALLBACK_MODEL` | `claude-sonnet-5-5` | When the primary model errors or refuses |
| `LLM_FAST_MODEL` | `claude-haiku-5-5` | Guardrail, extraction, entity resolution, quality check, eval judge |

## Design

The UI follows two public Claude Code skills, included in [.claude/skills](.claude/skills) with their licenses:
- Anthropic's [frontend-design](https://github.com/anthropics/skills/tree/main/skills/frontend-design) (Apache-2.0)
- Vercel's [web-design-guidelines](https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines) (MIT)
