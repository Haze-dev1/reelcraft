import type { GenerationSettings, ModelChoice } from "@/types/chat";

/**
 * Curated fast & cost-efficient defaults.
 * Used as fallback if the live catalog cannot be fetched, and as initial UI selections.
 */
export const DEFAULT_MODELS: ModelChoice[] = [
  {
    id: "fal-ai/flux/schnell",
    label: "FLUX.1 Schnell",
    description: "Fastest & cheapest text-to-image (~1–2s)",
    category: "text-to-image",
    badge: "Fast",
  },
  {
    id: "fal-ai/flux/dev",
    label: "FLUX.1 Dev",
    description: "Higher detail & typography (~4–6s)",
    category: "text-to-image",
    badge: "Quality",
  },
  {
    id: "fal-ai/ltx-video",
    label: "LTX Video",
    description: "Fast, low-cost text-to-video",
    category: "text-to-video",
    badge: "Fast",
  },
  {
    id: "fal-ai/wan-25-preview/text-to-video",
    label: "Wan 2.5 Preview",
    description: "Cinematic motion & lighting",
    category: "text-to-video",
    badge: "Quality",
  },
  {
    id: "fal-ai/ltx-video/image-to-video",
    label: "LTX Image-to-Video",
    description: "Fast animation from any reference image",
    category: "image-to-video",
    badge: "Fast",
  },
  {
    id: "fal-ai/kling-video/v2.1/standard/image-to-video",
    label: "Kling 2.1 Standard",
    description: "Smooth, realistic image animation",
    category: "image-to-video",
    badge: "Quality",
  },
];

export const DEFAULT_GENERATION_SETTINGS: GenerationSettings = {
  imageModel: "fal-ai/flux/schnell",
  videoModel: "fal-ai/ltx-video",
  imageToVideoModel: "fal-ai/ltx-video/image-to-video",
  aspectRatio: "16:9",
};
