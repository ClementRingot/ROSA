// ============================================================================
// Unit tests for the public REST API cache headers
// ============================================================================

import { describe, it, expect } from "vitest";
import type { Request, Response } from "express";
import {
  apiCacheSeconds,
  publicApiCache,
  DEFAULT_API_CACHE_SECONDS,
} from "./cache.js";

function run(method: string, status: number, seconds = 3600) {
  const headers: Record<string, string> = {};
  const res = {
    statusCode: status,
    getHeader: (k: string) => headers[k],
    setHeader: (k: string, v: string) => {
      headers[k] = v;
    },
    json: (body: unknown) => body,
  } as unknown as Response;
  let nextCalled = false;
  publicApiCache(seconds)({ method } as Request, res, () => {
    nextCalled = true;
  });
  res.json({ ok: true });
  return { headers, nextCalled };
}

describe("publicApiCache", () => {
  it("marks successful GET responses cacheable by shared caches", () => {
    const { headers, nextCalled } = run("GET", 200);
    expect(nextCalled).toBe(true);
    expect(headers["Cache-Control"]).toBe(
      "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400"
    );
  });

  it("never caches errors", () => {
    expect(run("GET", 404).headers["Cache-Control"]).toBeUndefined();
    expect(run("GET", 500).headers["Cache-Control"]).toBeUndefined();
  });

  it("ignores non-GET requests", () => {
    expect(run("POST", 200).headers["Cache-Control"]).toBeUndefined();
  });

  it("is disabled with 0 seconds", () => {
    expect(run("GET", 200, 0).headers["Cache-Control"]).toBeUndefined();
  });
});

describe("apiCacheSeconds", () => {
  it("defaults to one hour", () => {
    expect(apiCacheSeconds({})).toBe(DEFAULT_API_CACHE_SECONDS);
  });

  it("reads API_CACHE_SECONDS, 0 included", () => {
    expect(apiCacheSeconds({ API_CACHE_SECONDS: "600" })).toBe(600);
    expect(apiCacheSeconds({ API_CACHE_SECONDS: "0" })).toBe(0);
  });

  it("falls back on invalid values", () => {
    expect(apiCacheSeconds({ API_CACHE_SECONDS: "-5" })).toBe(DEFAULT_API_CACHE_SECONDS);
    expect(apiCacheSeconds({ API_CACHE_SECONDS: "abc" })).toBe(DEFAULT_API_CACHE_SECONDS);
  });
});
