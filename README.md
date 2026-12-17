# ReelCraft

An AI creative agent chat web app where you describe what you want in plain English, and an agent powered by the **fal Agent SDK** generates and edits images and videos inline.

**Live demo:** *(add Vercel URL after deployment)*

---

## Version 1 (Shipped)

- **Streaming creative chat:** Real-time SSE responses with live agent step traces and operation progress cards.
- **Image generation, editing & video generation:** Plain-English routing to fast, cost-efficient image and video models with inline image cards, lightbox preview, and HTML5 video playback.
- **Multimodal inputs & iteration:** Upload images/videos (file picker, drag-and-drop, or clipboard paste), attach external URLs, or click **Edit** / **Animate** on any prior output (`fal.input_artifact`) with session memory.
- **Agent questions & approvals:** Interactive inline cards when the agent asks clarifying questions or requests approval (`pending_inputs`).
- **Model & aspect-ratio controls:** Switch between fast and high-quality image, text-to-video, and image-to-video models plus aspect ratios (`16:9`, `1:1`, `9:16`, `4:3`, `3:4`).
- **Workspace sidebar:** Local conversation history (list, reopen, delete), generated **Assets** drawer for one-click reuse, and one-click **Recipes** (built-in + custom saved recipes).
- **Resilient long-running jobs:** Decoupled `responses.create()` + SSE streaming with automatic `GET /api/chat?responseId=...` polling handoff so long video jobs never block the UI or fail on serverless timeouts.
- **Server-side security & cost guard:** `FAL_KEY` stays strictly server-side; signed `HttpOnly` cookie limits per-session generations (`SESSION_GENERATION_LIMIT`, default 15 / 24h); visible errors with one-click **Retry**.

## Version 2 (Next, in Priority Order)

1. **User authentication & cloud persistence (Postgres + object storage):** Sync conversations, assets, and custom recipes across devices and isolate user history cleanly.
2. **Real-time cost tracking & per-user spend caps:** Surface cumulative spend per conversation from fal usage metadata and enforce hard dollar budgets per user.
3. **Batch generation & side-by-side variations:** Generate 2–4 candidates per prompt so users can compare compositions before animating into video.
4. **Audio & 3D generation support:** Add music, sound effects, voiceover, and image-to-3D cards for full end-to-end video production.
5. **Project-level context & brand kits:** Attach reference moodboards, color palettes, and style notes across multiple threads using fal Agent projects.
6. **Output quality evaluations:** Automated prompt-adherence and aesthetic checks to flag low-quality frames and offer one-click regeneration.

---

## Setup & Local Development

### Prerequisites
- **Node.js >= 22.22** (required by `@fal-ai/client` Agent SDK)
- A **fal.ai API key** created with the **`AGENT`** permission preset at [fal.ai/dashboard/keys](https://fal.ai/dashboard/keys)

### 1. Clone and install
```bash
git clone <your-repo-url>
cd reelcraft
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```

Set your key in `.env.local`:
```env
FAL_KEY=your_fal_agent_key_here
SESSION_GENERATION_LIMIT=15
```

| Variable | Required | Description |
| --- | --- | --- |
| `FAL_KEY` | Yes | Server-side fal.ai API key with the **`AGENT`** permission preset. Never exposed to the browser. |
| `SESSION_GENERATION_LIMIT` | No | Max agent turns allowed per browser session per 24h (default: `15`). |
| `SESSION_SECRET` | No | Secret for HMAC-signing the quota cookie (defaults to a SHA-256 key derived from `FAL_KEY`). |

### 3. Run the app
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### 4. Verify types, tests, and production build
```bash
npm run typecheck
npm test
npm run build
```

---

## Architecture

- [`src/lib/agent.ts`](src/lib/agent.ts): Server-only fal Agent SDK wrapper (`createFalClient` pinned to `@fal-ai/client@1.11.0-alpha.4`), multimodal input builder, snapshot serializer, model catalog cache, and error formatter.
- [`src/lib/quota.ts`](src/lib/quota.ts): Stateless HMAC-SHA256 signed `HttpOnly` cookie cost guard.
- [`src/app/api/chat/route.ts`](src/app/api/chat/route.ts): `POST` starts/answers an agent turn and streams snapshots over SSE (with a 52s handoff before serverless timeout); `GET` polls long-running jobs; `DELETE` cancels active runs.
- [`src/app/api/upload/route.ts`](src/app/api/upload/route.ts): Validates and uploads local images/videos to fal storage server-side.
- [`src/app/api/models/route.ts`](src/app/api/models/route.ts): Returns supported models and remaining session quota.
- [`src/components/ChatApp.tsx`](src/components/ChatApp.tsx): Complete studio UI (sidebar, streaming thread, progress cards, inline media cards, lightbox, pending-input cards, composer).

---

## Known Limits

- **Alpha SDK version:** The fal Agent SDK is shipped in `@fal-ai/client@1.11.0-alpha.4` (pinned in `package.json` because later `1.11.0` builds omitted `src/agent`).
- **Browser-scoped history:** Conversations, assets, and custom recipes are stored in `localStorage` so a public deployment without auth never leaks one visitor's threads to another.
- **Session quota:** Enforced via a signed `HttpOnly` cookie per browser session; pair with a hard spend cap in your fal.ai dashboard for public links.
