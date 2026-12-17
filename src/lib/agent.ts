import {
  createFalClient,
  type AgentInputContent,
  type AgentOperation,
  type AgentRequest,
  type AgentResponseView,
  type AgentGenerationSettingsOverrides,
} from "@fal-ai/client";
import type {
  AgentSnapshot,
  AnswerSubmission,
  ChatAttachment,
  GenerationSettings,
  ModelChoice,
  SerializedActivity,
  SerializedArtifact,
  SerializedOperation,
  SerializedPendingInput,
} from "@/types/chat";

import { DEFAULT_MODELS } from "@/lib/models";

/**
 * Creates a server-side fal client using FAL_KEY from environment variables.
 * Never call this from client components.
 */
export function getServerFalClient() {
  const apiKey = process.env.FAL_KEY?.trim();
  if (!apiKey) {
    throw new FalConfigError(
      "FAL_KEY is not configured on the server. Add FAL_KEY to .env.local (or your deployment environment variables).",
    );
  }
  return createFalClient({ credentials: apiKey });
}

export class FalConfigError extends Error {
  readonly status = 500;
  readonly code = "missing_fal_key";
  constructor(message: string) {
    super(message);
    this.name = "FalConfigError";
  }
}

/**
 * Translates raw SDK / HTTP errors into clear, actionable user-facing messages.
 */
export function formatAgentError(error: unknown): { code: string; message: string; status: number } {
  if (error instanceof FalConfigError) {
    return { code: error.code, message: error.message, status: error.status };
  }

  const errObj = error as {
    status?: number;
    message?: string;
    body?: { detail?: string; message?: string };
    cause?: { status?: number; message?: string };
  };

  const status = errObj?.status ?? errObj?.cause?.status ?? 500;
  const rawMessage =
    errObj?.body?.detail ||
    errObj?.body?.message ||
    errObj?.message ||
    errObj?.cause?.message ||
    "An unexpected error occurred while contacting the creative agent.";

  if (status === 401) {
    return {
      code: "unauthorized",
      message: "Invalid FAL_KEY. Check that your server API key is active in fal.ai/dashboard/keys.",
      status: 401,
    };
  }

  if (status === 403) {
    if (rawMessage.toLowerCase().includes("account is locked")) {
      return {
        code: "account_locked",
        message:
          "Your fal.ai account is locked. Add credits or verify billing at fal.ai/dashboard/billing to unlock API access.",
        status: 403,
      };
    }
    if (rawMessage.toLowerCase().includes("agent preset")) {
      return {
        code: "forbidden_key_preset",
        message:
          "Your FAL_KEY does not have AGENT permissions. Create a key with Agent / Full access permissions at fal.ai/dashboard/keys and update FAL_KEY.",
        status: 403,
      };
    }
    return {
      code: "forbidden",
      message: rawMessage,
      status: 403,
    };
  }

  if (status === 402 || rawMessage.toLowerCase().includes("credit") || rawMessage.toLowerCase().includes("balance")) {
    return {
      code: "insufficient_credits",
      message: "The fal.ai account has insufficient credits. Top up your balance to continue generating.",
      status: 402,
    };
  }

  if (status === 429) {
    return {
      code: "rate_limited",
      message: "Rate limit reached on fal.ai. Please wait a few seconds and retry.",
      status: 429,
    };
  }

  return {
    code: "agent_error",
    message: rawMessage,
    status: status >= 400 && status < 600 ? status : 500,
  };
}

/**
 * Converts UI attachments + prompt text into the structured AgentRequest input format.
 */
export function buildAgentInput(
  message: string,
  attachments: ChatAttachment[] = [],
): AgentRequest["input"] {
  const trimmed = message.trim();
  if (attachments.length === 0) {
    return trimmed;
  }

  const content: AgentInputContent[] = [];

  for (const att of attachments) {
    if (att.kind === "artifact" && att.artifactId) {
      content.push({
        type: "fal.input_artifact",
        artifact_id: att.artifactId,
        revision: 1,
      });
    } else if (att.kind === "image" && att.url) {
      content.push({
        type: "input_image",
        image_url: att.url,
      });
    } else if (att.kind === "video" && att.url) {
      content.push({
        type: "input_file",
        file_url: att.url,
        mime_type: att.mimeType || "video/mp4",
      });
    }
  }

  if (trimmed) {
    content.push({ type: "input_text", text: trimmed });
  }

  return [{ role: "user", content }];
}

/**
 * Converts the user's chosen models and aspect ratio into fal Agent settings overrides.
 */
export function buildSettingsOverrides(
  settings?: Partial<GenerationSettings>,
): AgentGenerationSettingsOverrides | undefined {
  if (!settings) return undefined;

  const preferredModels: AgentGenerationSettingsOverrides["preferredModels"] = {};
  if (settings.imageModel) preferredModels["text-to-image"] = settings.imageModel;
  if (settings.videoModel) preferredModels["text-to-video"] = settings.videoModel;
  if (settings.imageToVideoModel) preferredModels["image-to-video"] = settings.imageToVideoModel;

  const preferences: AgentGenerationSettingsOverrides["preferences"] = {};
  if (settings.aspectRatio) {
    preferences.aspect_ratio = settings.aspectRatio;
  }

  return {
    preferredModels,
    preferences,
  };
}

/**
 * Reduces a raw AgentResponseView into a clean, serializable snapshot for the client UI.
 */
export function serializeAgentSnapshot(view: AgentResponseView): AgentSnapshot {
  const operations: SerializedOperation[] = view.output
    .filter((item): item is AgentOperation => item.type === "fal.operation")
    .map((op) => ({
      id: op.id,
      name: op.name,
      kind: op.kind,
      status: op.status,
      progress: op.progress,
      error: op.error,
    }));

  const artifacts: SerializedArtifact[] = [];
  for (const art of view.artifacts) {
    const primaryFile = art.files?.[0];
    if (!primaryFile?.url) continue;
    artifacts.push({
      id: art.id,
      mediaType: art.media_type ?? "file",
      url: primaryFile.url,
      mimeType: primaryFile.mime_type,
      producedBy: art.produced_by,
    });
  }

  const pendingInputs: SerializedPendingInput[] = view.pending_inputs.map((req) => {
    if (req.kind === "clarification") {
      return {
        id: req.id,
        kind: "clarification",
        status: req.status,
        prompt: req.prompt,
        questions: req.questions.map((q) => ({
          id: q.id,
          text: q.text,
          multiple: q.multiple,
          allowText: q.allow_text,
          options: q.options,
        })),
      };
    }
    return {
      id: req.id,
      kind: "approval",
      status: req.status,
      prompt: req.prompt,
      acceptedAnswers: req.accepted_answers,
    };
  });

  const activities: SerializedActivity[] = (view.fal.activities ?? []).map((act) => ({
    id: act.id,
    kind: act.kind,
    label: act.label,
    status: act.status,
    durationMs: act.duration_ms,
  }));

  const costUsd =
    view.usage?.cost?.settled ??
    view.usage?.cost?.estimated ??
    view.usage?.cost?.reserved ??
    null;

  return {
    responseId: view.id,
    conversationId: view.fal.conversation_id,
    status: view.status,
    phase: view.fal.phase,
    sequenceNumber: view.fal.sequence_number,
    text: view.output_text || "",
    operations,
    artifacts,
    pendingInputs,
    activities,
    error: view.error,
    costUsd,
  };
}

/**
 * Starts a new agent response non-blockingly and returns its initial view.
 */
export async function startAgentTurn(params: {
  message: string;
  conversationId?: string | null;
  attachments?: ChatAttachment[];
  settings?: Partial<GenerationSettings>;
  signal?: AbortSignal;
}): Promise<AgentResponseView> {
  const fal = getServerFalClient();
  const input = buildAgentInput(params.message, params.attachments);
  const overrides = buildSettingsOverrides(params.settings);

  const request: AgentRequest = {
    input,
    ...(params.conversationId ? { conversation: params.conversationId } : {}),
    fal: {
      ...(overrides ? { generation_settings_overrides: overrides } : {}),
    },
  };

  return fal.agent.responses.create(request, { signal: params.signal });
}

/**
 * Streams live snapshots for an existing response ID.
 */
export function streamAgentResponse(responseId: string, signal?: AbortSignal) {
  const fal = getServerFalClient();
  return fal.agent.responses.stream(responseId, { signal });
}

/**
 * Retrieves the latest snapshot for a response ID (used for polling/recovery on long video jobs).
 */
export async function retrieveAgentResponse(responseId: string, signal?: AbortSignal) {
  const fal = getServerFalClient();
  const view = await fal.agent.responses.retrieve(responseId, { signal });
  return serializeAgentSnapshot(view);
}

/**
 * Submits a user's answer to a pending clarification or approval request.
 */
export async function submitAgentAnswer(payload: AnswerSubmission, signal?: AbortSignal) {
  const fal = getServerFalClient();
  return fal.agent.responses.answer(
    payload.responseId,
    {
      input_request_id: payload.inputRequestId,
      answer: payload.answer,
    },
    { signal },
  );
}

/**
 * Cancels an active agent response on fal.
 */
export async function cancelAgentResponse(responseId: string) {
  const fal = getServerFalClient();
  const view = await fal.agent.responses.cancel(responseId);
  return serializeAgentSnapshot(view);
}

/**
 * Uploads a user-provided File/Blob to fal storage so the Agent can inspect or edit it.
 */
export async function uploadMediaToFal(file: File): Promise<string> {
  const fal = getServerFalClient();
  return fal.storage.upload(file);
}

// Simple in-memory cache for model catalog (10 minutes)
let cachedModels: { items: ModelChoice[]; fetchedAt: number } | null = null;
const MODEL_CACHE_TTL_MS = 10 * 60 * 1000;

/**
 * Fetches supported models from fal Agent catalog with graceful fallback to curated defaults.
 */
export async function listSupportedModels(): Promise<ModelChoice[]> {
  if (cachedModels && Date.now() - cachedModels.fetchedAt < MODEL_CACHE_TTL_MS) {
    return cachedModels.items;
  }

  try {
    const fal = getServerFalClient();
    const [t2i, t2v, i2v] = await Promise.all([
      fal.agent.models.list({ categories: ["text-to-image"], limit: 6 }),
      fal.agent.models.list({ categories: ["text-to-video"], limit: 6 }),
      fal.agent.models.list({ categories: ["image-to-video"], limit: 6 }),
    ]);

    const mapped: ModelChoice[] = [
      ...t2i.items.map((m) => ({
        id: m.modelId,
        label: m.title || m.modelId,
        description: m.shortDescription || "Text-to-image model",
        category: "text-to-image" as const,
      })),
      ...t2v.items.map((m) => ({
        id: m.modelId,
        label: m.title || m.modelId,
        description: m.shortDescription || "Text-to-video model",
        category: "text-to-video" as const,
      })),
      ...i2v.items.map((m) => ({
        id: m.modelId,
        label: m.title || m.modelId,
        description: m.shortDescription || "Image-to-video model",
        category: "image-to-video" as const,
      })),
    ];

    // Merge curated defaults at the top so fast/cheap options are always easy to find
    const seen = new Set<string>();
    const combined: ModelChoice[] = [];
    for (const item of [...DEFAULT_MODELS, ...mapped]) {
      const key = `${item.category}:${item.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(item);
      }
    }

    cachedModels = { items: combined, fetchedAt: Date.now() };
    return combined;
  } catch {
    return DEFAULT_MODELS;
  }
}
