# ReelCraft — Product & Engineering Write-Up

## Version 1 (Shipped) vs. Version 2 (Next)

**Version 1 (Shipped):**
- Streaming conversational creative studio (text, tool/reasoning trace, live operation progress cards)
- Plain-English image generation, image editing, and video generation with inline cards, lightbox, and video player
- Multimodal attachments: local image/video upload, drag-and-drop, clipboard paste, external URLs, and one-click **Edit** / **Animate** on prior outputs
- Interactive inline cards for agent clarification questions and approvals (`pending_inputs`)
- Model selector (fast vs. quality presets) and aspect-ratio controls
- Local workspace sidebar: conversation history, generated Assets drawer, and built-in + custom Recipes
- Resilient long-running video handling (SSE streaming + automatic polling handoff)
- Server-side `FAL_KEY` isolation, HMAC-signed session quota cookie, and visible error recovery with Retry

**Version 2 (Priority Order):**
1. **Auth & cloud persistence (Postgres + object storage):** Sync conversations, assets, and custom recipes across devices with clean multi-user isolation.
2. **Real-time cost tracking & per-user spend caps:** Show cumulative conversation cost and enforce dollar budgets per account.
3. **Batch generation & side-by-side variations:** Produce 2–4 image candidates per prompt before committing to a more expensive video run.
4. **Audio & 3D generation:** Add music, SFX, voiceover, and 3D assets to complete the end-to-end production loop.
5. **Project-level context & brand kits:** Share style guidelines, characters, and reference assets across multiple threads.
6. **Automated output quality evals:** Score prompt adherence and flag artifacts automatically with one-click regeneration.

---

## The User Problem

Creative AI workflows usually force users to juggle separate tools: pick a text-to-image model, download the result, upload it to an image editor, then switch to an image-to-video tool—losing context at every step. A first-time user should be able to open one chat screen, describe an idea in plain English (or click a starter recipe), see live progress as the agent works, and iterate naturally ("make it darker", "animate this") without learning model parameters first.

## Key Product & Engineering Decisions

- **Hosted orchestration via `@fal-ai/client@1.11.0-alpha.4`:** Rather than building a fragile custom tool-calling loop, ReelCraft uses the fal Agent SDK's native `responses.create`, `responses.stream`, `responses.retrieve`, and `responses.answer` APIs. Conversation memory is maintained server-side via `conversation_id`, and referencing prior outputs uses first-class `fal.input_artifact` IDs.
- **Fast, cost-efficient defaults with optional upgrades:** Defaulting to `fal-ai/flux/schnell` (images) and `fal-ai/ltx-video` / `fal-ai/ltx-video/image-to-video` (video) keeps first-time latency low and demo spend predictable, while the **Models & Ratio** popover lets users step up to higher-detail models (`FLUX.1 Dev`, `Wan 2.5`, `Kling 2.1`) when needed.
- **SSE streaming + serverless timeout handoff:** Video generation can take 60–180 seconds, which exceeds Vercel Hobby's 60-second function limit. `POST /api/chat` creates the response non-blockingly, streams snapshots over SSE, and cleanly emits a `handoff` event at 52 seconds so the client seamlessly switches to polling `GET /api/chat?responseId=...` without dropping state or blocking the UI.
- **Zero-DB security & privacy on a public link:** `FAL_KEY` never leaves the server. A public demo without auth needs two safeguards: (1) a tamper-proof HMAC-SHA256 signed `HttpOnly` cookie capping turns per session (`SESSION_GENERATION_LIMIT`), and (2) browser-scoped `localStorage` for the conversation sidebar and Assets drawer so Visitor A never sees Visitor B's prompts on a shared API key.

## What Was Cut and Why

- **Authentication, database, and billing:** Cutting auth and a database lets anyone open the live URL and generate immediately with zero signup friction, while keeping local setup to a single `FAL_KEY`.
- **Audio, 3D, and multi-user collaboration:** Focusing deeply on the core image → edit → video loop delivers a cohesive, reliable experience within a focused build window rather than spreading thin across half-finished modalities.

## What I Learned

- **Always inspect alpha packages directly:** Unpacking `@fal-ai/client` tarballs revealed that `1.11.0-alpha.4` ships `src/agent/`, whereas `1.11.0-alpha.5` and `1.11.0` omitted it—pinning the exact version prevented subtle runtime breakage.
- **Permission presets matter early:** Testing `FAL_KEY` against `agent.models.list()` before writing UI code immediately surfaced the `403 AGENT preset` requirement, prompting dedicated server error translation so misconfigured keys fail with an exact fix instead of a generic 500.
- **Decouple job creation from stream observation:** Treating `responseId` as the durable handle makes long video jobs resilient to both serverless timeouts and transient client disconnects.
