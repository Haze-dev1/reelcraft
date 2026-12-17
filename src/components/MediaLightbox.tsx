"use client";

import { useEffect } from "react";
import { Download, Film, Sparkles, X } from "lucide-react";
import type { SerializedArtifact } from "@/types/chat";

interface MediaLightboxProps {
  artifact: SerializedArtifact | null;
  onClose: () => void;
  onEdit: (artifact: SerializedArtifact) => void;
  onAnimate: (artifact: SerializedArtifact) => void;
}

export function MediaLightbox({
  artifact,
  onClose,
  onEdit,
  onAnimate,
}: MediaLightboxProps) {
  useEffect(() => {
    if (!artifact) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [artifact, onClose]);

  if (!artifact) return null;

  const isVideo = artifact.mediaType === "video" || artifact.mimeType.startsWith("video/");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Media preview"
    >
      <div
        className="relative flex max-h-[90vh] max-w-5xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <span className="rounded bg-zinc-800 px-2 py-0.5 font-medium uppercase text-zinc-200">
              {artifact.mediaType}
            </span>
            <span className="truncate font-mono text-zinc-500">{artifact.id}</span>
          </div>
          <div className="flex items-center gap-2">
            {!isVideo && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onEdit(artifact);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700"
                >
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  Edit this
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onAnimate(artifact);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700"
                >
                  <Film className="h-3.5 w-3.5 text-sky-400" />
                  Animate
                </button>
              </>
            )}
            <a
              href={artifact.url}
              download
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </a>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
              aria-label="Close preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-center overflow-auto bg-black p-4">
          {isVideo ? (
            <video
              src={artifact.url}
              controls
              autoPlay
              loop
              className="max-h-[75vh] max-w-full rounded-lg"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={artifact.url}
              alt="Generated creative output"
              className="max-h-[75vh] max-w-full rounded-lg object-contain"
            />
          )}
        </div>
      </div>
    </div>
  );
}
