export type MediaKind = "image" | "video" | "audio" | "3d" | "file";

export type AspectRatioOption = "1:1" | "16:9" | "9:16" | "4:3" | "3:4";

export interface ChatAttachment {
  id: string;
  kind: "image" | "video" | "artifact";
  /** Public URL (uploaded to fal storage or pasted external URL). */
  url?: string;
  /** Artifact ID from a prior fal Agent generation. */
  artifactId?: string;
  mimeType?: string;
  label: string;
  previewUrl?: string;
}

export interface SerializedOperation {
  id: string;
  name: string;
  kind: string;
  status: "queued" | "in_progress" | "completed" | "failed" | "cancelled";
  progress?: {
    completed: number;
    total?: number;
    message?: string;
  };
  error?: {
    code: string;
    message: string;
  } | null;
}

export interface SerializedArtifact {
  id: string;
  mediaType: MediaKind;
  url: string;
  mimeType: string;
  producedBy?: string;
}

export interface SerializedQuestion {
  id: string;
  text: string;
  multiple: boolean;
  allowText: boolean;
  options: Array<{
    id: string;
    label: string;
    description?: string;
  }>;
}

export interface SerializedPendingInput {
  id: string;
  kind: "clarification" | "approval";
  status: "pending" | "answered" | "rejected" | "expired" | "cancelled";
  prompt: string;
  questions?: SerializedQuestion[];
  acceptedAnswers?: Array<"approve" | "reject">;
}

export interface SerializedActivity {
  id: string;
  kind: "tool" | "reasoning";
  label: string;
  status: "running" | "completed";
  durationMs?: number;
}

export interface AgentSnapshot {
  responseId: string;
  conversationId: string;
  status: "queued" | "in_progress" | "completed" | "incomplete" | "failed" | "cancelled";
  phase: "queued" | "running" | "waiting_for_input" | "cancelling" | "finished";
  sequenceNumber: number;
  text: string;
  operations: SerializedOperation[];
  artifacts: SerializedArtifact[];
  pendingInputs: SerializedPendingInput[];
  activities: SerializedActivity[];
  error: { code: string; message: string } | null;
  costUsd: number | null;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  createdAt: number;
  text: string;
  attachments?: ChatAttachment[];
  responseId?: string;
  status?: AgentSnapshot["status"];
  phase?: AgentSnapshot["phase"];
  operations?: SerializedOperation[];
  artifacts?: SerializedArtifact[];
  pendingInputs?: SerializedPendingInput[];
  activities?: SerializedActivity[];
  error?: { code: string; message: string } | null;
  costUsd?: number | null;
}

export interface ModelChoice {
  id: string;
  label: string;
  description: string;
  category: "text-to-image" | "text-to-video" | "image-to-video";
  badge?: string;
}

export interface GenerationSettings {
  imageModel: string;
  videoModel: string;
  imageToVideoModel: string;
  aspectRatio: AspectRatioOption;
}

export interface StoredAsset {
  id: string;
  artifactId: string;
  url: string;
  mediaType: MediaKind;
  mimeType: string;
  prompt: string;
  conversationId: string;
  createdAt: number;
}

export interface ConversationRecord {
  id: string;
  falConversationId: string | null;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface CreativeRecipe {
  id: string;
  title: string;
  category: "Image" | "Video" | "Edit" | "Custom";
  description: string;
  prompt: string;
  builtIn?: boolean;
}

export interface QuotaInfo {
  used: number;
  limit: number;
  remaining: number;
}

export interface AnswerSubmission {
  responseId: string;
  inputRequestId: string;
  answer:
    | {
        kind: "answers";
        answers: Array<{
          question_id: string;
          selected_option_ids: string[];
          text?: string;
        }>;
      }
    | {
        kind: "approval";
        decision: "approve" | "reject";
      };
}
