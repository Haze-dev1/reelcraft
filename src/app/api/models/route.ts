import { NextRequest, NextResponse } from "next/server";
import { listSupportedModels } from "@/lib/agent";
import { QUOTA_COOKIE_NAME, readQuotaInfo } from "@/lib/quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/models
 * Returns available image/video models and the caller's remaining session quota.
 */
export async function GET(request: NextRequest) {
  const rawCookie = request.cookies.get(QUOTA_COOKIE_NAME)?.value;
  const quota = readQuotaInfo(rawCookie);
  const models = await listSupportedModels();

  return NextResponse.json({
    models,
    quota,
    hasFalKey: Boolean(process.env.FAL_KEY?.trim()),
  });
}
