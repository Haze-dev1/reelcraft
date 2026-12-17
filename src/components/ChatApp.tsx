"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Download,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  Loader2,
  Maximize2,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import type {
  AgentSnapshot,
  AnswerSubmission,
  AspectRatioOption,
  ChatAttachment,
  ChatMessage,
  ConversationRecord,
  CreativeRecipe,
  GenerationSettings,
  ModelChoice,
  QuotaInfo,
  SerializedArtifact,
  SerializedOperation,
  StoredAsset,
} from "@/types/chat";
import { DEFAULT_GENERATION_SETTINGS, DEFAULT_MODELS } from "@/lib/models";
import { BUILT_IN_RECIPES } from "@/lib/recipes";
import {
  loadAssets,
  loadConversations,
  loadCustomRecipes,
  loadGenerationSettings,
  saveAssets,
  saveConversations,
  saveCustomRecipes,
  saveGenerationSettings,
} from "@/lib/storage";
import { MediaLightbox } from "@/components/MediaLightbox";
import { PendingInputCard } from "@/components/PendingInputCard";

type SidebarTab = "chats" | "assets" | "recipes";

const ASPECT_RATIOS: AspectRatioOption[] = ["16:9", "1:1", "9:16", "4:3", "3:4"];

function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function makeTitleFromPrompt(prompt: string): string {
  const clean = prompt.replace(/\s+/g, " ").trim();
  if (!clean) return "Untitled Creative";
  return clean.length > 42 ? `${clean.slice(0, 42)}…` : clean;
}

function formatOperationLabel(op: SerializedOperation): string {
  if (op.progress?.message) return op.progress.message;
  return op.name.replace(/[_-]/g, " ");
}

export function ChatApp() {
  // Persistent workspace state
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [assets, setAssets] = useState<StoredAsset[]>([]);
  const [customRecipes, setCustomRecipes] = useState<CreativeRecipe[]>([]);
  const [settings, setSettings] = useState<GenerationSettings>(DEFAULT_GENERATION_SETTINGS);

  // Server metadata
  const [models, setModels] = useState<ModelChoice[]>(DEFAULT_MODELS);
  const [quota, setQuota] = useState<QuotaInfo>({ used: 0, limit: 15, remaining: 15 });
  const [hasFalKey, setHasFalKey] = useState<boolean>(true);

  // UI chrome state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("chats");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [urlPopoverOpen, setUrlPopoverOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");
  const [lightboxArtifact, setLightboxArtifact] = useState<SerializedArtifact | null>(null);
  const [expandedActivities, setExpandedActivities] = useState<Record<string, boolean>>({});
  const [isDragging, setIsDragging] = useState(false);

  // Custom recipe modal state
  const [newRecipeOpen, setNewRecipeOpen] = useState(false);
  const [recipeTitle, setRecipeTitle] = useState("");
  const [recipePrompt, setRecipePrompt] = useState("");

  // Composer & active streaming state
  const [prompt, setPrompt] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeResponseId, setActiveResponseId] = useState<string | null>(null);
  const [composerError, setComposerError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hydrate client storage + fetch models & quota on mount
  useEffect(() => {
    const loadedConversations = loadConversations();
    setConversations(loadedConversations);
    if (loadedConversations.length > 0) {
      setActiveConversationId(loadedConversations[0].id);
    }
    setAssets(loadAssets());
    setCustomRecipes(loadCustomRecipes());
    setSettings(loadGenerationSettings());

    fetch("/api/models")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        if (Array.isArray(data.models) && data.models.length > 0) {
          setModels(data.models);
        }
        if (data.quota) setQuota(data.quota);
        if (typeof data.hasFalKey === "boolean") setHasFalKey(data.hasFalKey);
      })
      .catch(() => {
        // Keep defaults gracefully
      });

    return () => {
      abortControllerRef.current?.abort();
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    };
  }, []);

  // Persist changes to localStorage
  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    saveAssets(assets);
  }, [assets]);

  useEffect(() => {
    saveCustomRecipes(customRecipes);
  }, [customRecipes]);

  useEffect(() => {
    saveGenerationSettings(settings);
  }, [settings]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId],
  );

  const allRecipes = useMemo(
    () => [...customRecipes, ...BUILT_IN_RECIPES],
    [customRecipes],
  );

  const imageModels = useMemo(
    () => models.filter((m) => m.category === "text-to-image"),
    [models],
  );
  const videoModels = useMemo(
    () => models.filter((m) => m.category === "text-to-video"),
    [models],
  );
  const i2vModels = useMemo(
    () => models.filter((m) => m.category === "image-to-video"),
    [models],
  );

  // Auto-scroll when messages update
  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeConversation?.messages.length, isStreaming]);

  const updateConversation = useCallback(
    (convId: string, updater: (conv: ConversationRecord) => ConversationRecord) => {
      setConversations((prev) =>
        prev
          .map((c) => (c.id === convId ? updater(c) : c))
          .sort((a, b) => b.updatedAt - a.updatedAt),
      );
    },
    [],
  );

  const recordArtifactsAsAssets = useCallback(
    (artifacts: SerializedArtifact[], promptText: string, convId: string) => {
      if (artifacts.length === 0) return;
      setAssets((prev) => {
        const existingIds = new Set(prev.map((a) => a.artifactId));
        const additions: StoredAsset[] = [];
        for (const art of artifacts) {
          if (existingIds.has(art.id)) continue;
          additions.push({
            id: createId("asset"),
            artifactId: art.id,
            url: art.url,
            mediaType: art.mediaType,
            mimeType: art.mimeType,
            prompt: promptText,
            conversationId: convId,
            createdAt: Date.now(),
          });
        }
        return additions.length > 0 ? [...additions, ...prev] : prev;
      });
    },
    [],
  );

  const applySnapshotToMessage = useCallback(
    (convId: string, assistantMsgId: string, snapshot: AgentSnapshot, promptText: string) => {
      updateConversation(convId, (conv) => ({
        ...conv,
        falConversationId: snapshot.conversationId || conv.falConversationId,
        updatedAt: Date.now(),
        messages: conv.messages.map((m) =>
          m.id === assistantMsgId
            ? {
                ...m,
                responseId: snapshot.responseId,
                status: snapshot.status,
                phase: snapshot.phase,
                text: snapshot.text,
                operations: snapshot.operations,
                artifacts: snapshot.artifacts,
                pendingInputs: snapshot.pendingInputs,
                activities: snapshot.activities,
                error: snapshot.error,
                costUsd: snapshot.costUsd,
              }
            : m,
        ),
      }));

      if (snapshot.artifacts.length > 0) {
        recordArtifactsAsAssets(snapshot.artifacts, promptText, convId);
      }
    },
    [recordArtifactsAsAssets, updateConversation],
  );

  const pollUntilComplete = useCallback(
    async (responseId: string, convId: string, assistantMsgId: string, promptText: string) => {
      const poll = async () => {
        try {
          const res = await fetch(`/api/chat?responseId=${encodeURIComponent(responseId)}`);
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data?.error?.message || "Failed to check generation status.");
          }

          const snapshot = data.snapshot as AgentSnapshot;
          applySnapshotToMessage(convId, assistantMsgId, snapshot, promptText);

          if (snapshot.phase === "finished" || snapshot.phase === "waiting_for_input") {
            setIsStreaming(false);
            setActiveResponseId(null);
            return;
          }

          pollTimerRef.current = setTimeout(poll, 2500);
        } catch (err) {
          updateConversation(convId, (conv) => ({
            ...conv,
            messages: conv.messages.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    status: "failed",
                    phase: "finished",
                    error: {
                      code: "poll_error",
                      message:
                        err instanceof Error ? err.message : "Lost connection while polling job.",
                    },
                  }
                : m,
            ),
          }));
          setIsStreaming(false);
          setActiveResponseId(null);
        }
      };

      pollTimerRef.current = setTimeout(poll, 1800);
    },
    [applySnapshotToMessage, updateConversation],
  );

  const consumeChatStream = useCallback(
    async (
      payload: Record<string, unknown>,
      convId: string,
      assistantMsgId: string,
      promptText: string,
    ) => {
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsStreaming(true);

      let latestSnapshot: AgentSnapshot | null = null;
      let shouldPollAfterStream = false;

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => null);
          if (errData?.quota) setQuota(errData.quota);
          const message =
            errData?.error?.message || `Request failed with status ${res.status}.`;
          const code = errData?.error?.code || "request_failed";
          updateConversation(convId, (conv) => ({
            ...conv,
            messages: conv.messages.map((m) =>
              m.id === assistantMsgId
                ? { ...m, status: "failed", phase: "finished", error: { code, message } }
                : m,
            ),
          }));
          setIsStreaming(false);
          setActiveResponseId(null);
          return;
        }

        const reader = res.body?.getReader();
        if (!reader) {
          throw new Error("Streaming response body was unavailable.");
        }

        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split("\n\n");
          buffer = blocks.pop() ?? "";

          for (const block of blocks) {
            if (!block.trim()) continue;
            let eventName = "message";
            const dataLines: string[] = [];

            for (const line of block.split("\n")) {
              if (line.startsWith("event:")) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith("data:")) {
                dataLines.push(line.slice(5).trim());
              }
            }

            if (dataLines.length === 0) continue;
            const parsed = JSON.parse(dataLines.join("\n"));

            if (eventName === "quota") {
              setQuota(parsed as QuotaInfo);
            } else if (eventName === "snapshot" || eventName === "done") {
              const snap = parsed as AgentSnapshot;
              latestSnapshot = snap;
              setActiveResponseId(snap.responseId);
              applySnapshotToMessage(convId, assistantMsgId, snap, promptText);
            } else if (eventName === "handoff") {
              shouldPollAfterStream = true;
            } else if (eventName === "error") {
              updateConversation(convId, (conv) => ({
                ...conv,
                messages: conv.messages.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        status: "failed",
                        phase: "finished",
                        error: {
                          code: parsed.code || "stream_error",
                          message: parsed.message || "Stream interrupted.",
                        },
                      }
                    : m,
                ),
              }));
            }
          }
        }

        // If the job is still running (e.g., long video generation), continue polling
        if (
          latestSnapshot &&
          (shouldPollAfterStream ||
            (latestSnapshot.phase !== "finished" &&
              latestSnapshot.phase !== "waiting_for_input"))
        ) {
          pollUntilComplete(latestSnapshot.responseId, convId, assistantMsgId, promptText);
          return;
        }

        setIsStreaming(false);
        setActiveResponseId(null);
      } catch (err) {
        if (controller.signal.aborted) {
          setIsStreaming(false);
          setActiveResponseId(null);
          return;
        }

        // If we already have a responseId, fall back to polling instead of failing immediately
        if (latestSnapshot?.responseId) {
          pollUntilComplete(latestSnapshot.responseId, convId, assistantMsgId, promptText);
          return;
        }

        updateConversation(convId, (conv) => ({
          ...conv,
          messages: conv.messages.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  status: "failed",
                  phase: "finished",
                  error: {
                    code: "network_error",
                    message:
                      err instanceof Error
                        ? err.message
                        : "Network error while contacting the server.",
                  },
                }
              : m,
          ),
        }));
        setIsStreaming(false);
        setActiveResponseId(null);
      }
    },
    [applySnapshotToMessage, pollUntilComplete, updateConversation],
  );

  const handleSend = useCallback(
    async (overridePrompt?: string, overrideAttachments?: ChatAttachment[]) => {
      const text = (overridePrompt ?? prompt).trim();
      const currentAttachments = overrideAttachments ?? attachments;

      if ((!text && currentAttachments.length === 0) || isStreaming || isUploading) {
        return;
      }

      setComposerError(null);
      if (overridePrompt === undefined) setPrompt("");
      if (overrideAttachments === undefined) setAttachments([]);

      // Ensure we have an active conversation
      let convId = activeConversationId;
      let falConversationId = activeConversation?.falConversationId ?? null;

      if (!convId || !activeConversation) {
        const newConv: ConversationRecord = {
          id: createId("conv"),
          falConversationId: null,
          title: makeTitleFromPrompt(text || "Media edit"),
          createdAt: Date.now(),
          updatedAt: Date.now(),
          messages: [],
        };
        convId = newConv.id;
        falConversationId = null;
        setConversations((prev) => [newConv, ...prev]);
        setActiveConversationId(convId);
      }

      const userMsg: ChatMessage = {
        id: createId("msg_u"),
        role: "user",
        createdAt: Date.now(),
        text,
        attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
      };

      const assistantMsg: ChatMessage = {
        id: createId("msg_a"),
        role: "assistant",
        createdAt: Date.now(),
        text: "",
        status: "queued",
        phase: "queued",
        operations: [],
        artifacts: [],
        pendingInputs: [],
        activities: [],
      };

      updateConversation(convId, (conv) => ({
        ...conv,
        title: conv.messages.length === 0 ? makeTitleFromPrompt(text || "Media edit") : conv.title,
        updatedAt: Date.now(),
        messages: [...conv.messages, userMsg, assistantMsg],
      }));

      await consumeChatStream(
        {
          message: text,
          conversationId: falConversationId,
          attachments: currentAttachments,
          settings,
        },
        convId,
        assistantMsg.id,
        text,
      );
    },
    [
      activeConversation,
      activeConversationId,
      attachments,
      consumeChatStream,
      isStreaming,
      isUploading,
      prompt,
      settings,
      updateConversation,
    ],
  );

  const handleAnswerSubmission = useCallback(
    async (submission: AnswerSubmission, convId: string, assistantMsgId: string, promptText: string) => {
      if (isStreaming) return;
      await consumeChatStream(
        { answerSubmission: submission },
        convId,
        assistantMsgId,
        promptText,
      );
    },
    [consumeChatStream, isStreaming],
  );

  const handleCancel = useCallback(async () => {
    abortControllerRef.current?.abort();
    if (pollTimerRef.current) clearTimeout(pollTimerRef.current);

    if (activeResponseId) {
      try {
        await fetch(`/api/chat?responseId=${encodeURIComponent(activeResponseId)}`, {
          method: "DELETE",
        });
      } catch {
        // Ignore cancel network errors
      }
    }
    setIsStreaming(false);
    setActiveResponseId(null);
  }, [activeResponseId]);

  const handleRetry = useCallback(
    (failedAssistantMsgIndex: number) => {
      if (!activeConversation || isStreaming) return;
      // Find the immediately preceding user message
      const prevUserMsg = [...activeConversation.messages.slice(0, failedAssistantMsgIndex)]
        .reverse()
        .find((m) => m.role === "user");
      if (!prevUserMsg) return;
      handleSend(prevUserMsg.text, prevUserMsg.attachments ?? []);
    },
    [activeConversation, handleSend, isStreaming],
  );

  const handleFileUpload = useCallback(async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;

    setComposerError(null);
    setIsUploading(true);

    try {
      for (const file of list) {
        const formData = new FormData();
        formData.append("file", file);

        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error?.message || `Failed to upload ${file.name}.`);
        }

        const newAttachment: ChatAttachment = {
          id: createId("att"),
          kind: data.kind === "video" ? "video" : "image",
          url: data.url,
          mimeType: data.mimeType,
          label: data.name || file.name,
          previewUrl: data.url,
        };
        setAttachments((prev) => [...prev, newAttachment]);
      }
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }, []);

  const handleAddUrlAttachment = useCallback(() => {
    const trimmed = urlDraft.trim();
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed);
      if (!["http:", "https:"].includes(parsed.protocol)) {
        throw new Error("URL must start with http:// or https://");
      }
      const isVideo = /\.(mp4|mov|webm|m4v)(\?|$)/i.test(parsed.pathname);
      setAttachments((prev) => [
        ...prev,
        {
          id: createId("att"),
          kind: isVideo ? "video" : "image",
          url: trimmed,
          label: parsed.pathname.split("/").pop() || parsed.hostname,
          previewUrl: trimmed,
        },
      ]);
      setUrlDraft("");
      setUrlPopoverOpen(false);
      setComposerError(null);
    } catch {
      setComposerError("Please enter a valid http(s) image or video URL.");
    }
  }, [urlDraft]);

  const attachArtifactForAction = useCallback(
    (artifact: { id: string; url: string; mediaType: string }, action: "edit" | "animate" | "reference") => {
      const attachment: ChatAttachment = {
        id: createId("att"),
        kind: "artifact",
        artifactId: artifact.id,
        label: action === "animate" ? "Frame to animate" : "Referenced media",
        previewUrl: artifact.url,
      };
      setAttachments((prev) => {
        if (prev.some((a) => a.artifactId === artifact.id)) return prev;
        return [...prev, attachment];
      });
      if (action === "edit" && !prompt.trim()) {
        setPrompt("Edit this image: ");
      } else if (action === "animate" && !prompt.trim()) {
        setPrompt("Animate this image into a smooth 5-second cinematic video with gentle camera motion.");
      }
      textareaRef.current?.focus();
    },
    [prompt],
  );

  const handleNewChat = useCallback(() => {
    if (isStreaming) return;
    setActiveConversationId(null);
    setPrompt("");
    setAttachments([]);
    setComposerError(null);
    textareaRef.current?.focus();
  }, [isStreaming]);

  const handleDeleteConversation = useCallback(
    (convId: string) => {
      setConversations((prev) => {
        const next = prev.filter((c) => c.id !== convId);
        if (activeConversationId === convId) {
          setActiveConversationId(next[0]?.id ?? null);
        }
        return next;
      });
    },
    [activeConversationId],
  );

  const handleSaveCustomRecipe = useCallback(() => {
    const title = recipeTitle.trim();
    const text = recipePrompt.trim();
    if (!title || !text) return;

    const recipe: CreativeRecipe = {
      id: createId("recipe"),
      title,
      category: "Custom",
      description: text.length > 72 ? `${text.slice(0, 72)}…` : text,
      prompt: text,
      builtIn: false,
    };
    setCustomRecipes((prev) => [recipe, ...prev]);
    setRecipeTitle("");
    setRecipePrompt("");
    setNewRecipeOpen(false);
  }, [recipePrompt, recipeTitle]);

  const handleRunRecipe = useCallback(
    (recipe: CreativeRecipe) => {
      if (recipe.category === "Edit") {
        setPrompt(recipe.prompt);
        textareaRef.current?.focus();
      } else {
        handleSend(recipe.prompt, attachments);
      }
    },
    [attachments, handleSend],
  );

  return (
    <div
      className="flex h-screen w-screen overflow-hidden bg-[#09090b] text-zinc-100"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files?.length) {
          handleFileUpload(e.dataTransfer.files);
        }
      }}
    >
      {/* Drag-and-drop overlay */}
      {isDragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="rounded-2xl border-2 border-dashed border-amber-400 bg-zinc-950/90 px-10 py-8 text-center">
            <ImageIcon className="mx-auto h-10 w-10 text-amber-400" />
            <p className="mt-3 text-base font-semibold text-zinc-100">
              Drop image or video to attach
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              ReelCraft will upload it securely for the agent to edit or animate
            </p>
          </div>
        </div>
      )}

      {/* Left Sidebar */}
      <aside
        className={`flex shrink-0 flex-col border-r border-zinc-800/80 bg-[#0e0e11] transition-all duration-200 ${
          sidebarOpen ? "w-72" : "w-0 overflow-hidden border-r-0"
        }`}
      >
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-600 text-zinc-950 shadow-sm">
              <Clapperboard className="h-4 w-4" />
            </div>
            <div>
              <span className="text-sm font-semibold tracking-tight text-zinc-100">
                ReelCraft
              </span>
              <span className="ml-1.5 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                Studio
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleNewChat}
            disabled={isStreaming}
            title="New chat"
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-800/90 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </button>
        </div>

        {/* Sidebar Tabs */}
        <div className="grid grid-cols-3 gap-1 border-b border-zinc-800/80 p-2">
          {(
            [
              { id: "chats", label: "Chats", icon: MessageSquare },
              { id: "assets", label: "Assets", icon: FolderOpen },
              { id: "recipes", label: "Recipes", icon: Bookmark },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = sidebarTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSidebarTab(tab.id)}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Sidebar Content */}
        <div className="flex-1 overflow-y-auto p-2.5">
          {sidebarTab === "chats" && (
            <div className="space-y-1">
              {conversations.length === 0 ? (
                <div className="px-3 py-8 text-center text-xs text-zinc-500">
                  Your conversations will appear here. Start a prompt to create your first
                  image or video.
                </div>
              ) : (
                conversations.map((conv) => {
                  const isActive = conv.id === activeConversationId;
                  return (
                    <div
                      key={conv.id}
                      onClick={() => !isStreaming && setActiveConversationId(conv.id)}
                      className={`group flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs transition ${
                        isActive
                          ? "bg-zinc-800/90 text-zinc-100"
                          : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{conv.title}</p>
                        <p className="mt-0.5 text-[11px] text-zinc-500">
                          {conv.messages.length} message{conv.messages.length === 1 ? "" : "s"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteConversation(conv.id);
                        }}
                        className="ml-2 rounded p-1 text-zinc-500 opacity-0 transition hover:bg-zinc-700 hover:text-red-400 group-hover:opacity-100"
                        aria-label="Delete conversation"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {sidebarTab === "assets" && (
            <div>
              {assets.length === 0 ? (
                <div className="px-3 py-8 text-center text-xs text-zinc-500">
                  Generated images and videos appear here so you can reuse or animate them in
                  any turn.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {assets.map((asset) => {
                    const isVideo =
                      asset.mediaType === "video" || asset.mimeType.startsWith("video/");
                    return (
                      <div
                        key={asset.id}
                        className="group relative overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900"
                      >
                        {isVideo ? (
                          <video
                            src={asset.url}
                            muted
                            className="aspect-square w-full object-cover"
                          />
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={asset.url}
                            alt={asset.prompt || "Generated asset"}
                            className="aspect-square w-full object-cover"
                          />
                        )}
                        <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/20 to-transparent p-1.5 opacity-0 transition group-hover:opacity-100">
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                attachArtifactForAction(
                                  {
                                    id: asset.artifactId,
                                    url: asset.url,
                                    mediaType: asset.mediaType,
                                  },
                                  "edit",
                                )
                              }
                              className="flex-1 rounded bg-amber-500 px-1.5 py-1 text-[10px] font-semibold text-zinc-950 hover:bg-amber-400"
                            >
                              Use
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxArtifact({
                                  id: asset.artifactId,
                                  url: asset.url,
                                  mediaType: asset.mediaType,
                                  mimeType: asset.mimeType,
                                })
                              }
                              className="rounded bg-zinc-800 p-1 text-zinc-200 hover:bg-zinc-700"
                              aria-label="Preview asset"
                            >
                              <Maximize2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {sidebarTab === "recipes" && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setNewRecipeOpen((v) => !v)}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-700 py-2 text-xs font-medium text-zinc-300 transition hover:border-amber-500/60 hover:text-amber-300"
              >
                <Plus className="h-3.5 w-3.5" />
                Save Custom Recipe
              </button>

              {newRecipeOpen && (
                <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/90 p-3">
                  <input
                    type="text"
                    value={recipeTitle}
                    onChange={(e) => setRecipeTitle(e.target.value)}
                    placeholder="Recipe name (e.g. Moody Portrait)"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
                  />
                  <textarea
                    rows={3}
                    value={recipePrompt}
                    onChange={(e) => setRecipePrompt(e.target.value)}
                    placeholder="Prompt template..."
                    className="w-full resize-none rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setNewRecipeOpen(false)}
                      className="rounded-lg px-2.5 py-1 text-xs text-zinc-400 hover:text-zinc-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveCustomRecipe}
                      className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}

              {allRecipes.map((recipe) => (
                <div
                  key={recipe.id}
                  className="group rounded-xl border border-zinc-800/80 bg-zinc-900/60 p-3 transition hover:border-zinc-700"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-100">{recipe.title}</span>
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400">
                      {recipe.category}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                    {recipe.description}
                  </p>
                  <div className="mt-2.5 flex items-center justify-between">
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() => handleRunRecipe(recipe)}
                      className="inline-flex items-center gap-1 rounded-md bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-amber-300 transition hover:bg-zinc-700 disabled:opacity-40"
                    >
                      <Sparkles className="h-3 w-3" />
                      {recipe.category === "Edit" ? "Load Prompt" : "Run"}
                    </button>
                    {!recipe.builtIn && (
                      <button
                        type="button"
                        onClick={() =>
                          setCustomRecipes((prev) => prev.filter((r) => r.id !== recipe.id))
                        }
                        className="rounded p-1 text-zinc-500 hover:text-red-400"
                        aria-label="Delete recipe"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sidebar Footer: Session Quota */}
        <div className="border-t border-zinc-800/80 px-4 py-3">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Session quota</span>
            <span className="font-mono text-zinc-200">
              {quota.remaining} / {quota.limit} left
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full rounded-full transition-all ${
                quota.remaining <= 2 ? "bg-red-500" : "bg-amber-500"
              }`}
              style={{
                width: `${Math.min(100, Math.round((quota.remaining / Math.max(1, quota.limit)) * 100))}%`,
              }}
            />
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="relative flex items-center justify-between border-b border-zinc-800/80 bg-[#09090b]/95 px-4 py-3 backdrop-blur">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
              aria-label="Toggle sidebar"
            >
              {sidebarOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
            </button>
            <h1 className="truncate text-sm font-medium text-zinc-200">
              {activeConversation?.title || "New Creative Session"}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {/* Model & Settings Popover Toggle */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-amber-400" />
                <span>Models &amp; Ratio</span>
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                  {settings.aspectRatio}
                </span>
              </button>

              {settingsOpen && (
                <div className="absolute right-0 top-11 z-40 w-80 rounded-2xl border border-zinc-800 bg-zinc-950 p-4 shadow-2xl">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-100">
                      Generation Preferences
                    </span>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(false)}
                      className="text-zinc-500 hover:text-zinc-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-3 space-y-3">
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-400">
                        Aspect Ratio
                      </label>
                      <div className="mt-1.5 grid grid-cols-5 gap-1">
                        {ASPECT_RATIOS.map((ratio) => (
                          <button
                            key={ratio}
                            type="button"
                            onClick={() => setSettings((s) => ({ ...s, aspectRatio: ratio }))}
                            className={`rounded-md py-1 text-[11px] font-medium transition ${
                              settings.aspectRatio === ratio
                                ? "bg-amber-500 text-zinc-950"
                                : "bg-zinc-900 text-zinc-300 hover:bg-zinc-800"
                            }`}
                          >
                            {ratio}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-zinc-400">
                        Image Model
                      </label>
                      <select
                        value={settings.imageModel}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, imageModel: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                      >
                        {imageModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label} {m.badge ? `(${m.badge})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-zinc-400">
                        Text-to-Video Model
                      </label>
                      <select
                        value={settings.videoModel}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, videoModel: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                      >
                        {videoModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label} {m.badge ? `(${m.badge})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-zinc-400">
                        Image-to-Video Model
                      </label>
                      <select
                        value={settings.imageToVideoModel}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, imageToVideoModel: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                      >
                        {i2vModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label} {m.badge ? `(${m.badge})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Missing FAL_KEY warning banner */}
        {!hasFalKey && (
          <div className="flex items-center gap-2 border-b border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            <span>
              <strong className="font-semibold">FAL_KEY is not set.</strong> Add an AGENT-preset
              fal API key to <code className="rounded bg-black/40 px-1 py-0.5">.env.local</code>{" "}
              and restart the server.
            </span>
          </div>
        )}

        {/* Chat Thread */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          <div className="mx-auto max-w-3xl space-y-6">
            {!activeConversation || activeConversation.messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-600 text-zinc-950 shadow-lg shadow-amber-500/10">
                  <Clapperboard className="h-7 w-7" />
                </div>
                <h2 className="mt-5 text-2xl font-semibold tracking-tight text-zinc-100">
                  What shall we create today?
                </h2>
                <p className="mt-2 max-w-md text-sm text-zinc-400">
                  Describe an image, upload a photo to edit, or ask for a short video. ReelCraft
                  picks the right model, streams progress, and remembers your session.
                </p>

                <div className="mt-8 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
                  {BUILT_IN_RECIPES.map((recipe) => (
                    <button
                      key={recipe.id}
                      type="button"
                      onClick={() => handleRunRecipe(recipe)}
                      className="group rounded-2xl border border-zinc-800/90 bg-[#141418] p-4 text-left transition hover:border-amber-500/50 hover:bg-[#19191f]"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-zinc-100 group-hover:text-amber-300">
                          {recipe.title}
                        </span>
                        <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-400">
                          {recipe.category}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                        {recipe.description}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeConversation.messages.map((msg, idx) => {
                if (msg.role === "user") {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[82%] space-y-2 rounded-2xl rounded-tr-sm bg-zinc-800/90 px-4 py-3 text-sm text-zinc-100">
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {msg.attachments.map((att) => (
                              <div
                                key={att.id}
                                className="flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900/90 p-1.5 pr-2.5 text-xs"
                              >
                                {att.previewUrl && att.kind !== "video" ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={att.previewUrl}
                                    alt={att.label}
                                    className="h-8 w-8 rounded object-cover"
                                  />
                                ) : (
                                  <Film className="h-4 w-4 text-sky-400" />
                                )}
                                <span className="max-w-[140px] truncate text-zinc-300">
                                  {att.label}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                        {msg.text && (
                          <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                        )}
                      </div>
                    </div>
                  );
                }

                // Assistant message
                const isRunning =
                  msg.phase === "queued" ||
                  msg.phase === "running" ||
                  msg.phase === "cancelling";
                const activitiesExpanded = expandedActivities[msg.id] ?? false;

                return (
                  <div key={msg.id} className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-amber-400">
                      {isRunning ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-3">
                      {/* Collapsible Activity / Tool Trace */}
                      {msg.activities && msg.activities.length > 0 && (
                        <div>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedActivities((prev) => ({
                                ...prev,
                                [msg.id]: !activitiesExpanded,
                              }))
                            }
                            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200"
                          >
                            {activitiesExpanded ? (
                              <ChevronDown className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" />
                            )}
                            <span>
                              Agent steps ({msg.activities.length})
                            </span>
                          </button>

                          {activitiesExpanded && (
                            <div className="mt-1.5 space-y-1 border-l border-zinc-800 pl-3">
                              {msg.activities.map((act) => (
                                <div
                                  key={act.id}
                                  className="flex items-center gap-2 text-xs text-zinc-400"
                                >
                                  {act.status === "running" ? (
                                    <Loader2 className="h-3 w-3 animate-spin text-amber-400" />
                                  ) : (
                                    <Check className="h-3 w-3 text-emerald-400" />
                                  )}
                                  <span>{act.label}</span>
                                  {act.durationMs ? (
                                    <span className="font-mono text-[10px] text-zinc-600">
                                      {(act.durationMs / 1000).toFixed(1)}s
                                    </span>
                                  ) : null}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Live Operation Progress Cards */}
                      {msg.operations && msg.operations.length > 0 && (
                        <div className="space-y-2">
                          {msg.operations.map((op) => {
                            const activeOp =
                              op.status === "queued" || op.status === "in_progress";
                            const pct =
                              op.progress?.total && op.progress.total > 0
                                ? Math.min(
                                    100,
                                    Math.round((op.progress.completed / op.progress.total) * 100),
                                  )
                                : null;

                            return (
                              <div
                                key={op.id}
                                className="rounded-xl border border-zinc-800 bg-[#141418] px-3.5 py-2.5"
                              >
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <div className="flex items-center gap-2">
                                    {activeOp ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
                                    ) : op.status === "completed" ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                                    ) : (
                                      <AlertCircle className="h-3.5 w-3.5 text-red-400" />
                                    )}
                                    <span className="font-medium capitalize text-zinc-200">
                                      {formatOperationLabel(op)}
                                    </span>
                                  </div>
                                  <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] uppercase text-zinc-400">
                                    {op.status.replace("_", " ")}
                                  </span>
                                </div>
                                {activeOp && (
                                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                                    <div
                                      className={`h-full rounded-full bg-amber-500 transition-all ${
                                        pct === null ? "w-2/3 animate-pulse" : ""
                                      }`}
                                      style={pct !== null ? { width: `${pct}%` } : undefined}
                                    />
                                  </div>
                                )}
                                {op.error && (
                                  <p className="mt-1.5 text-xs text-red-400">{op.error.message}</p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Initial waiting skeleton when nothing has streamed yet */}
                      {isRunning &&
                        !msg.text &&
                        (!msg.operations || msg.operations.length === 0) &&
                        (!msg.artifacts || msg.artifacts.length === 0) && (
                          <div className="flex items-center gap-2 text-xs text-zinc-400">
                            <span>Thinking and planning generation…</span>
                          </div>
                        )}

                      {/* Agent Text Reply */}
                      {msg.text && (
                        <div className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">
                          {msg.text}
                        </div>
                      )}

                      {/* Generated Media Artifacts */}
                      {msg.artifacts && msg.artifacts.length > 0 && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {msg.artifacts.map((art) => {
                            const isVideo =
                              art.mediaType === "video" || art.mimeType.startsWith("video/");
                            return (
                              <div
                                key={art.id}
                                className="group overflow-hidden rounded-2xl border border-zinc-800 bg-[#141418]"
                              >
                                <div className="relative bg-black">
                                  {isVideo ? (
                                    <video
                                      src={art.url}
                                      controls
                                      playsInline
                                      className="max-h-80 w-full object-contain"
                                    />
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setLightboxArtifact(art)}
                                      className="block w-full cursor-zoom-in"
                                    >
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={art.url}
                                        alt="Generated output"
                                        className="max-h-80 w-full object-cover transition duration-200 group-hover:scale-[1.01]"
                                      />
                                    </button>
                                  )}
                                </div>

                                <div className="flex items-center justify-between gap-2 border-t border-zinc-800/80 px-3 py-2">
                                  <div className="flex items-center gap-1.5">
                                    {!isVideo && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => attachArtifactForAction(art, "edit")}
                                          className="inline-flex items-center gap-1 rounded-md bg-zinc-800 px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-zinc-700"
                                        >
                                          <Sparkles className="h-3 w-3 text-amber-400" />
                                          Edit
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => attachArtifactForAction(art, "animate")}
                                          className="inline-flex items-center gap-1 rounded-md bg-zinc-800 px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-zinc-700"
                                        >
                                          <Film className="h-3 w-3 text-sky-400" />
                                          Animate
                                        </button>
                                      </>
                                    )}
                                    {isVideo && (
                                      <button
                                        type="button"
                                        onClick={() => attachArtifactForAction(art, "reference")}
                                        className="inline-flex items-center gap-1 rounded-md bg-zinc-800 px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-zinc-700"
                                      >
                                        <Sparkles className="h-3 w-3 text-amber-400" />
                                        Reference
                                      </button>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => setLightboxArtifact(art)}
                                      className="rounded-md p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
                                      title="Expand"
                                    >
                                      <Maximize2 className="h-3.5 w-3.5" />
                                    </button>
                                    <a
                                      href={art.url}
                                      download
                                      target="_blank"
                                      rel="noreferrer"
                                      className="rounded-md p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
                                      title="Download"
                                    >
                                      <Download className="h-3.5 w-3.5" />
                                    </a>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Pending Questions or Approvals */}
                      {msg.pendingInputs &&
                        msg.pendingInputs.length > 0 &&
                        msg.responseId &&
                        activeConversation && (
                          <div className="space-y-2">
                            {msg.pendingInputs.map((inputReq) => (
                              <PendingInputCard
                                key={inputReq.id}
                                responseId={msg.responseId!}
                                input={inputReq}
                                disabled={isStreaming}
                                onSubmit={(submission) =>
                                  handleAnswerSubmission(
                                    submission,
                                    activeConversation.id,
                                    msg.id,
                                    activeConversation.title,
                                  )
                                }
                              />
                            ))}
                          </div>
                        )}

                      {/* Error Banner + Retry */}
                      {msg.error && (
                        <div className="flex items-start justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-200">
                          <div className="flex items-start gap-2">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                            <div>
                              <p className="font-semibold text-red-100">Generation failed</p>
                              <p className="mt-0.5 leading-relaxed text-red-200/90">
                                {msg.error.message}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={isStreaming}
                            onClick={() => handleRetry(idx)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-red-500/20 px-2.5 py-1.5 font-medium text-red-100 transition hover:bg-red-500/30 disabled:opacity-40"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Retry
                          </button>
                        </div>
                      )}

                      {/* Cost / Metadata Footer */}
                      {msg.phase === "finished" && msg.costUsd !== null && msg.costUsd !== undefined && (
                        <div className="text-[11px] text-zinc-500">
                          Est. cost: ${msg.costUsd.toFixed(4)}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={threadEndRef} />
          </div>
        </div>

        {/* Composer */}
        <div className="border-t border-zinc-800/80 bg-[#09090b] px-4 py-3.5">
          <div className="mx-auto max-w-3xl">
            {composerError && (
              <div className="mb-2 flex items-center justify-between rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-200">
                <span>{composerError}</span>
                <button
                  type="button"
                  onClick={() => setComposerError(null)}
                  className="text-red-300 hover:text-red-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Attachment Chips */}
            {attachments.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-2">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-1.5 pr-2 text-xs"
                  >
                    {att.previewUrl && att.kind !== "video" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={att.previewUrl}
                        alt={att.label}
                        className="h-7 w-7 rounded-md object-cover"
                      />
                    ) : (
                      <Film className="h-4 w-4 text-sky-400" />
                    )}
                    <span className="max-w-[140px] truncate text-zinc-300">{att.label}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) => prev.filter((a) => a.id !== att.id))
                      }
                      className="rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                      aria-label="Remove attachment"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* URL Attachment Popover */}
            {urlPopoverOpen && (
              <div className="mb-2 flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-2">
                <Link2 className="ml-1 h-4 w-4 shrink-0 text-zinc-400" />
                <input
                  type="url"
                  value={urlDraft}
                  onChange={(e) => setUrlDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddUrlAttachment();
                    }
                  }}
                  placeholder="Paste an image or video URL (https://...)"
                  className="flex-1 bg-transparent text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleAddUrlAttachment}
                  className="rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
                >
                  Attach
                </button>
                <button
                  type="button"
                  onClick={() => setUrlPopoverOpen(false)}
                  className="rounded-lg p-1 text-zinc-400 hover:text-zinc-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Input Box */}
            <div className="flex items-end gap-2 rounded-2xl border border-zinc-800 bg-[#141418] p-2.5 focus-within:border-amber-500/60">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                multiple
                className="hidden"
                onChange={(e) => e.target.files && handleFileUpload(e.target.files)}
              />

              <button
                type="button"
                disabled={isUploading || isStreaming}
                onClick={() => fileInputRef.current?.click()}
                title="Upload image or video"
                className="rounded-xl p-2 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
              >
                {isUploading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                ) : (
                  <Paperclip className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                disabled={isStreaming}
                onClick={() => setUrlPopoverOpen((v) => !v)}
                title="Attach media by URL"
                className={`rounded-xl p-2 transition disabled:opacity-40 ${
                  urlPopoverOpen
                    ? "bg-zinc-800 text-amber-400"
                    : "text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                }`}
              >
                <Link2 className="h-4 w-4" />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onPaste={(e) => {
                  const files = Array.from(e.clipboardData.files);
                  if (files.length > 0) {
                    e.preventDefault();
                    handleFileUpload(files);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Describe an image or video, or say 'make it darker' to edit the last output..."
                className="max-h-36 min-h-[36px] flex-1 resize-none bg-transparent py-1.5 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none"
              />

              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleCancel}
                  title="Stop generation"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-500/20 text-red-300 transition hover:bg-red-500/30"
                >
                  <Square className="h-4 w-4 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={(!prompt.trim() && attachments.length === 0) || isUploading}
                  onClick={() => handleSend()}
                  title="Send prompt"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-zinc-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Send className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="mt-2 flex items-center justify-between px-1 text-[11px] text-zinc-500">
              <span>
                Drop or paste images/videos anywhere • Enter to send, Shift+Enter for new line
              </span>
              <span className="hidden sm:inline">Powered by fal Agent SDK</span>
            </div>
          </div>
        </div>
      </main>

      {/* Media Lightbox */}
      <MediaLightbox
        artifact={lightboxArtifact}
        onClose={() => setLightboxArtifact(null)}
        onEdit={(art) => attachArtifactForAction(art, "edit")}
        onAnimate={(art) => attachArtifactForAction(art, "animate")}
      />
    </div>
  );
}
