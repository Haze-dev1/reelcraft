import crypto from "node:crypto";
import type { QuotaInfo } from "@/types/chat";

export const QUOTA_COOKIE_NAME = "reelcraft_session_quota";
const DEFAULT_SESSION_LIMIT = 15;
const WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours

interface QuotaPayload {
  used: number;
  resetAt: number;
}

export function getSessionLimit(): number {
  const raw = process.env.SESSION_GENERATION_LIMIT;
  if (!raw) return DEFAULT_SESSION_LIMIT;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_SESSION_LIMIT;
}

function getSigningSecret(): string {
  const explicit = process.env.SESSION_SECRET;
  if (explicit && explicit.length >= 16) return explicit;
  const fallback = process.env.FAL_KEY || "reelcraft-local-dev-secret";
  return crypto.createHash("sha256").update(`reelcraft-quota:${fallback}`).digest("hex");
}

function sign(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(encodedPayload)
    .digest("base64url");
}

export function encodeQuotaCookie(payload: QuotaPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = sign(encoded);
  return `${encoded}.${signature}`;
}

export function decodeQuotaCookie(rawCookie: string | undefined, now = Date.now()): QuotaPayload {
  if (!rawCookie) {
    return { used: 0, resetAt: now + WINDOW_MS };
  }

  const parts = rawCookie.split(".");
  if (parts.length !== 2) {
    return { used: 0, resetAt: now + WINDOW_MS };
  }

  const [encoded, providedSig] = parts;
  const expectedSig = sign(encoded);

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return { used: 0, resetAt: now + WINDOW_MS };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<QuotaPayload>;
    if (
      typeof parsed.used !== "number" ||
      !Number.isInteger(parsed.used) ||
      parsed.used < 0 ||
      typeof parsed.resetAt !== "number"
    ) {
      return { used: 0, resetAt: now + WINDOW_MS };
    }

    if (now >= parsed.resetAt) {
      return { used: 0, resetAt: now + WINDOW_MS };
    }

    return { used: parsed.used, resetAt: parsed.resetAt };
  } catch {
    return { used: 0, resetAt: now + WINDOW_MS };
  }
}

export function readQuotaInfo(rawCookie: string | undefined, now = Date.now()): QuotaInfo {
  const limit = getSessionLimit();
  const payload = decodeQuotaCookie(rawCookie, now);
  return {
    used: payload.used,
    limit,
    remaining: Math.max(0, limit - payload.used),
  };
}

export function consumeQuota(
  rawCookie: string | undefined,
  now = Date.now(),
): { allowed: boolean; info: QuotaInfo; cookieValue: string } {
  const limit = getSessionLimit();
  const current = decodeQuotaCookie(rawCookie, now);

  if (current.used >= limit) {
    return {
      allowed: false,
      info: { used: current.used, limit, remaining: 0 },
      cookieValue: encodeQuotaCookie(current),
    };
  }

  const next: QuotaPayload = {
    used: current.used + 1,
    resetAt: current.resetAt,
  };

  return {
    allowed: true,
    info: {
      used: next.used,
      limit,
      remaining: Math.max(0, limit - next.used),
    },
    cookieValue: encodeQuotaCookie(next),
  };
}

export function quotaCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(WINDOW_MS / 1000),
  };
}
