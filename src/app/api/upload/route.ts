import { NextRequest, NextResponse } from "next/server";
import { formatAgentError, uploadMediaToFal } from "@/lib/agent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
const ALLOWED_PREFIXES = ["image/", "video/"];

/**
 * POST /api/upload
 * Uploads a user's image or video to fal storage server-side so FAL_KEY stays hidden.
 */
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: { code: "missing_file", message: "No file provided in upload request." } },
        { status: 400 },
      );
    }

    const mimeType = file.type || "application/octet-stream";
    if (!ALLOWED_PREFIXES.some((prefix) => mimeType.startsWith(prefix))) {
      return NextResponse.json(
        {
          error: {
            code: "unsupported_media",
            message: "Only image and video files are supported.",
          },
        },
        { status: 400 },
      );
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        {
          error: {
            code: "file_too_large",
            message: "File exceeds the 25 MB upload limit.",
          },
        },
        { status: 413 },
      );
    }

    const url = await uploadMediaToFal(file);
    const kind = mimeType.startsWith("video/") ? "video" : "image";

    return NextResponse.json({
      url,
      mimeType,
      kind,
      name: file.name,
    });
  } catch (err) {
    const formatted = formatAgentError(err);
    return NextResponse.json(
      { error: { code: formatted.code, message: formatted.message } },
      { status: formatted.status },
    );
  }
}
