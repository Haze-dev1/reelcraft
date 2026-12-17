import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { consumeQuota, decodeQuotaCookie, encodeQuotaCookie, readQuotaInfo } from "@/lib/quota";

describe("session quota guard", () => {
  const originalLimit = process.env.SESSION_GENERATION_LIMIT;
  const originalSecret = process.env.SESSION_SECRET;

  beforeEach(() => {
    process.env.SESSION_GENERATION_LIMIT = "3";
    process.env.SESSION_SECRET = "test-secret-key-for-unit-tests-1234";
  });

  afterEach(() => {
    process.env.SESSION_GENERATION_LIMIT = originalLimit;
    process.env.SESSION_SECRET = originalSecret;
  });

  it("starts fresh with full quota when cookie is absent", () => {
    const info = readQuotaInfo(undefined, 1_000);
    expect(info).toEqual({ used: 0, limit: 3, remaining: 3 });
  });

  it("increments usage and blocks once limit is reached", () => {
    const now = 1_000_000;
    const r1 = consumeQuota(undefined, now);
    expect(r1.allowed).toBe(true);
    expect(r1.info).toEqual({ used: 1, limit: 3, remaining: 2 });

    const r2 = consumeQuota(r1.cookieValue, now);
    expect(r2.allowed).toBe(true);
    expect(r2.info).toEqual({ used: 2, limit: 3, remaining: 1 });

    const r3 = consumeQuota(r2.cookieValue, now);
    expect(r3.allowed).toBe(true);
    expect(r3.info).toEqual({ used: 3, limit: 3, remaining: 0 });

    const r4 = consumeQuota(r3.cookieValue, now);
    expect(r4.allowed).toBe(false);
    expect(r4.info).toEqual({ used: 3, limit: 3, remaining: 0 });
  });

  it("rejects tampered cookies by resetting cleanly", () => {
    const valid = encodeQuotaCookie({ used: 2, resetAt: Date.now() + 60_000 });
    const tampered = `${valid}x`;
    const decoded = decodeQuotaCookie(tampered);
    expect(decoded.used).toBe(0);
  });

  it("resets usage once the 24-hour window expires", () => {
    const start = 1_000_000;
    const r1 = consumeQuota(undefined, start);
    const afterWindow = start + 24 * 60 * 60 * 1000 + 1;
    const info = readQuotaInfo(r1.cookieValue, afterWindow);
    expect(info.used).toBe(0);
    expect(info.remaining).toBe(3);
  });
});
