# How ReelCraft Works (Code Walkthrough)

A plain-English guide to every file in the codebase and how a request travels end-to-end.

---

## High-Level Request Flow

1. **User sends a prompt (with optional file/URL/artifact attachments)** in `src/components/ChatApp.tsx`.
   - If the user attaches a local image or video, the browser first sends it to `POST /api/upload`, which validates MIME type and size (<= 25 MB) and uploads it to fal storage server-side so `FAL_KEY` is never exposed.
2. **Browser calls `POST /api/chat`** with `{ message, conversationId, attachments, settings }`.
3. **Quota guard (`src/lib/quota.ts`)** verifies the signed `HttpOnly` cookie (`reelcraft_session_quota`). If the session has reached `SESSION_GENERATION_LIMIT`, it returns `429` immediately. Otherwise it increments the count and re-signs the cookie.
4. **Agent call (`src/lib/agent.ts`)** calls `fal.agent.responses.create(...)` using `FAL_KEY` from the server environment. This starts the job non-blockingly and returns an initial snapshot with a `responseId` and `conversation_id`.
5. **Streaming (`src/app/api/chat/route.ts`)** opens a Server-Sent Events (`text/event-stream`) stream and iterates `fal.agent.responses.stream(responseId)`. Every snapshot is simplified by `serializeAgentSnapshot()` and pushed to the browser as an `event: snapshot` frame.
6. **Live UI updates (`src/components/ChatApp.tsx`)** parse each SSE frame and update the active assistant message in place:
   - Streaming text
   - Agent step traces (`activities`)
   - Live generation progress cards (`operations`)
   - Inline image cards and HTML5 video players (`artifacts`)
   - Interactive clarification/approval cards (`pendingInputs`)
7. **Long video timeout handoff:** At 52 seconds (safely before Vercel's 60-second serverless limit), the route emits `event: handoff` and closes the stream cleanly. The browser sees the job is still running and polls `GET /api/chat?responseId=...` every 2.5 seconds until `phase === "finished"`.
8. **Follow-up edits & memory:** The returned `conversation_id` is saved on the conversation in `localStorage`. On the next turn ("make it darker"), the client sends that `conversation_id` (and optionally a `fal.input_artifact` ID if the user clicked **Edit** or **Animate** on a specific image).

---

## File-by-File Map

| File | Responsibility |
| --- | --- |
| `src/types/chat.ts` | Shared TypeScript interfaces for messages, attachments, serialized snapshots, models, recipes, assets, and quota. |
| `src/lib/models.ts` | Client-safe default model list (`FLUX.1 Schnell`, `LTX Video`, etc.) and default generation settings. Kept separate from `agent.ts` so `@fal-ai/client` is never bundled into the browser. |
| `src/lib/quota.ts` | Stateless HMAC-SHA256 signed cookie cost guard. Tracks `{ used, resetAt }` per browser session with timing-safe signature verification and 24-hour reset. |
| `src/lib/agent.ts` | **All fal Agent SDK logic in one server-only file.** Creates the fal client from `FAL_KEY`, builds multimodal inputs (`input_text`, `input_image`, `input_file`, `fal.input_artifact`), serializes `AgentResponseView` into UI snapshots, translates HTTP/SDK errors into clear user messages, uploads media, and caches `agent.models.list()`. |
| `src/lib/recipes.ts` | Built-in one-click creative prompt recipes (Product Studio Shot, Cinematic B-Roll, Golden Hour Relight, Animate Still Frame). |
| `src/lib/storage.ts` | Safe `localStorage` helpers for conversations, generated assets drawer, custom recipes, and model preferences. |
| `src/app/api/chat/route.ts` | `POST` starts a turn or submits a `pending_inputs` answer and streams SSE snapshots; `GET ?responseId=...` polls status for long jobs; `DELETE ?responseId=...` cancels an active run. |
| `src/app/api/upload/route.ts` | `POST` accepts `multipart/form-data`, enforces image/video MIME type and 25 MB limit, uploads via `fal.storage.upload`, returns a public URL. |
| `src/app/api/models/route.ts` | `GET` returns available models, remaining session quota, and whether `FAL_KEY` is configured. |
| `src/components/ChatApp.tsx` | Main studio UI: collapsible sidebar (Chats / Assets / Recipes), header with model & ratio controls, streaming message thread, drag-and-drop composer, SSE parser, and polling fallback. |
| `src/components/MediaLightbox.tsx` | Full-screen modal viewer for generated images/videos with Download, Edit, and Animate buttons. |
| `src/components/PendingInputCard.tsx` | Renders inline interactive forms when the fal Agent asks a clarification question or requests approval. |
| `src/lib/quota.test.ts` & `src/lib/agent.test.ts` | Vitest unit tests covering quota enforcement, cookie tamper rejection, window expiry, multimodal input formatting, and error translation. |

---

## Common Review Questions

- **Why is `@fal-ai/client` pinned to `1.11.0-alpha.4`?**
  The fal Agent SDK (`client.agent`) is bundled in `1.11.0-alpha.4`; later `1.11.0` releases on npm omitted `src/agent/`. Pinning avoids breaking installs.
- **Why use `localStorage` for chat history instead of `agent.conversations.list()`?**
  Because the public demo shares one server-side `FAL_KEY` without user login. Calling `agent.conversations.list()` would show every visitor's chats to everyone else. Storing the conversation list in `localStorage` while still passing each thread's `falConversationId` gives per-visitor privacy AND full server-side memory.
- **How does it handle a 2-minute video on Vercel?**
  `POST /api/chat` creates the job non-blockingly and hands off to `GET /api/chat?responseId=...` polling before the 60s serverless limit, so the UI keeps updating without timing out.
