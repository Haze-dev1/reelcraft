import { describe, expect, it } from "vitest";
import { buildAgentInput, buildSettingsOverrides, formatAgentError } from "@/lib/agent";

describe("agent helpers", () => {
  it("returns plain string when no attachments are provided", () => {
    expect(buildAgentInput("  a neon skyline  ")).toBe("a neon skyline");
  });

  it("builds multimodal content array with image, video, and artifact references", () => {
    const result = buildAgentInput("Make it dramatic", [
      { id: "1", kind: "artifact", artifactId: "art_123", label: "Prior image" },
      { id: "2", kind: "image", url: "https://example.com/photo.png", label: "photo.png" },
      {
        id: "3",
        kind: "video",
        url: "https://example.com/clip.mp4",
        mimeType: "video/mp4",
        label: "clip.mp4",
      },
    ]);

    expect(result).toEqual([
      {
        role: "user",
        content: [
          { type: "fal.input_artifact", artifact_id: "art_123", revision: 1 },
          { type: "input_image", image_url: "https://example.com/photo.png" },
          {
            type: "input_file",
            file_url: "https://example.com/clip.mp4",
            mime_type: "video/mp4",
          },
          { type: "input_text", text: "Make it dramatic" },
        ],
      },
    ]);
  });

  it("maps generation settings into fal Agent overrides", () => {
    const overrides = buildSettingsOverrides({
      imageModel: "fal-ai/flux/schnell",
      videoModel: "fal-ai/ltx-video",
      imageToVideoModel: "fal-ai/ltx-video/image-to-video",
      aspectRatio: "16:9",
    });

    expect(overrides).toEqual({
      preferredModels: {
        "text-to-image": "fal-ai/flux/schnell",
        "text-to-video": "fal-ai/ltx-video",
        "image-to-video": "fal-ai/ltx-video/image-to-video",
      },
      preferences: {
        aspect_ratio: "16:9",
      },
    });
  });

  it("formats 403 AGENT preset errors with actionable guidance", () => {
    const formatted = formatAgentError({
      status: 403,
      message: "This API key requires the AGENT preset permissions",
    });
    expect(formatted.status).toBe(403);
    expect(formatted.code).toBe("forbidden_key_preset");
    expect(formatted.message).toContain("AGENT permissions");
  });

  it("formats 403 account locked errors cleanly", () => {
    const formatted = formatAgentError({
      status: 403,
      message: "Account is locked",
    });
    expect(formatted.status).toBe(403);
    expect(formatted.code).toBe("account_locked");
    expect(formatted.message).toContain("fal.ai/dashboard/billing");
  });
});
