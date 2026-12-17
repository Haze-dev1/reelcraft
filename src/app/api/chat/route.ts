import { NextRequest, NextResponse } from "next/server";
import {
  cancelAgentResponse,
  formatAgentError,
  retrieveAgentResponse,
  serializeAgentSnapshot,
  startAgentTurn,
  streamAgentResponse,
  submitAgentAnswer,
} from "@/lib/agent";
import {
  consumeQuota,
  QUOTA_COOKIE_NAME,
  quotaCookieOptions,
  readQuotaInfo,
} from "@/lib/quota";
import type { AnswerSubmission, ChatAttachment, GenerationSettings } from "@/types/chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

interface ChatPostBody {
  message?: string;
  conversationId?: string | null;
  attachments?: ChatAttachment[];
  settings?: Partial<GenerationSettings>;
  answerSubmission?: AnswerSubmission;
}

function sseEncode(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/**
 * POST /api/chat
 * Starts a new agent turn (or submits an answer to a pending question/approval)
 * and streams live AgentSnapshot updates via Server-Sent Events (SSE).
 */
export async function POST(request: NextRequest) {
  let body: ChatPostBody;
  try {
    body = (await request.json()) as ChatPostBody;
  } catch {
    return NextResponse.json(
      { error: { code: "invalid_json", message: "Request body must be valid JSON." } },
      { status: 400 },
    );
  }

  const isAnswer = Boolean(body.answerSubmission);
  const message = body.message?.trim() ?? "";
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];

  if (!isAnswer && !message && attachments.length === 0) {
    return NextResponse.json(
      { error: { code: "empty_input", message: "Please enter a prompt or attach a file." } },
      { status: 400 },
    );
  }

  // Enforce per-session cost guard on new turns (answering a clarification does not double-charge)
  const rawCookie = request.cookies.get(QUOTA_COOKIE_NAME)?.value;
  let quotaCookieToSet: string | null = null;
  let quotaInfo = readQuotaInfo(rawCookie);

  if (!isAnswer) {
    const result = consumeQuota(rawCookie);
    if (!result.allowed) {
      return NextResponse.json(
        {
          error: {
            code: "quota_exceeded",
            message: `Session limit reached (${result.info.limit} generations per 24h). This safeguard prevents credit drain on public links.`,
          },
          quota: result.info,
        },
        { status: 429 },
      );
    }
    quotaCookieToSet = result.cookieValue;
    quotaInfo = result.info;
  }

  // Start or resume the response on fal before opening the SSE stream so
  // auth/config errors return proper HTTP status codes cleanly.
  let initialView;
  try {
    if (isAnswer && body.answerSubmission) {
      initialView = await submitAgentAnswer(body.answerSubmission, request.signal);
    } else {
      initialView = await startAgentTurn({
        message,
        conversationId: body.conversationId,
        attachments,
        settings: body.settings,
        signal: request.signal,
      });
    }
  } catch (err) {
    const formatted = formatAgentError(err);
    return NextResponse.json(
      { error: { code: formatted.code, message: formatted.message } },
      { status: formatted.status },
    );
  }

  const initialSnapshot = serializeAgentSnapshot(initialView);

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        controller.enqueue(sseEncode("quota", quotaInfo));
        controller.enqueue(sseEncode("snapshot", initialSnapshot));

        if (
          initialSnapshot.phase === "finished" ||
          initialSnapshot.phase === "waiting_for_input"
        ) {
          controller.enqueue(sseEncode("done", initialSnapshot));
          controller.close();
          return;
        }

        // Stream snapshots until finished, waiting for input, or client abort.
        // Leave a small safety margin before Vercel's maxDuration so the client
        // can cleanly switch to GET polling for long video generations.
        const streamTimeoutController = new AbortController();
        const timeoutHandle = setTimeout(() => streamTimeoutController.abort(), 52_000);
        const onRequestAbort = () => streamTimeoutController.abort();
        request.signal.addEventListener("abort", onRequestAbort, { once: true });

        let latestSnapshot = initialSnapshot;
        try {
          for await (const view of streamAgentResponse(
            initialSnapshot.responseId,
            streamTimeoutController.signal,
          )) {
            latestSnapshot = serializeAgentSnapshot(view);
            controller.enqueue(sseEncode("snapshot", latestSnapshot));

            if (
              latestSnapshot.phase === "finished" ||
              latestSnapshot.phase === "waiting_for_input"
            ) {
              break;
            }
          }
        } catch (streamErr) {
          if (streamTimeoutController.signal.aborted && !request.signal.aborted) {
            // Expected handoff before serverless timeout — tell client to keep polling
            controller.enqueue(
              sseEncode("handoff", {
                responseId: latestSnapshot.responseId,
                reason: "long_running_job",
              }),
            );
          } else if (!request.signal.aborted) {
            const formatted = formatAgentError(streamErr);
            controller.enqueue(
              sseEncode("error", {
                code: formatted.code,
                message: formatted.message,
                responseId: latestSnapshot.responseId,
              }),
            );
          }
        } finally {
          clearTimeout(timeoutHandle);
          request.signal.removeEventListener("abort", onRequestAbort);
        }

        controller.enqueue(sseEncode("done", latestSnapshot));
        controller.close();
      } catch (outerErr) {
        const formatted = formatAgentError(outerErr);
        try {
          controller.enqueue(
            sseEncode("error", { code: formatted.code, message: formatted.message }),
          );
          controller.close();
        } catch {
          // Stream already closed
        }
      }
    },
  });

  const headers = new Headers({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });

  const response = new NextResponse(stream, { status: 200, headers });
  if (quotaCookieToSet) {
    response.cookies.set(QUOTA_COOKIE_NAME, quotaCookieToSet, quotaCookieOptions());
  }
  return response;
}

/**
 * GET /api/chat?responseId=...
 * Polls the latest snapshot for an in-progress response (used for long video jobs).
 */
export async function GET(request: NextRequest) {
  const responseId = request.nextUrl.searchParams.get("responseId")?.trim();
  if (!responseId) {
    return NextResponse.json(
      { error: { code: "missing_response_id", message: "responseId query parameter is required." } },
      { status: 400 },
    );
  }

  try {
    const snapshot = await retrieveAgentResponse(responseId, request.signal);
    return NextResponse.json({ snapshot });
  } catch (err) {
    const formatted = formatAgentError(err);
    return NextResponse.json(
      { error: { code: formatted.code, message: formatted.message } },
      { status: formatted.status },
    );
  }
}

/**
 * DELETE /api/chat?responseId=...
 * Cancels a running agent response.
 */
export async function DELETE(request: NextRequest) {
  const responseId = request.nextUrl.searchParams.get("responseId")?.trim();
  if (!responseId) {
    return NextResponse.json(
      { error: { code: "missing_response_id", message: "responseId query parameter is required." } },
      { status: 400 },
    );
  }

  try {
    const snapshot = await cancelAgentResponse(responseId);
    return NextResponse.json({ snapshot });
  } catch (err) {
    const formatted = formatAgentError(err);
    return NextResponse.json(
      { error: { code: formatted.code, message: formatted.message } },
      { status: formatted.status },
    );
  }
}
