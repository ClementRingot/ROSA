// ============================================================================
// Shared-cache headers for the public REST API
//
// The data is public, read-only and changes rarely, so a CDN (Vercel's, or any
// reverse proxy) may serve repeated GETs without invoking ROSA. Only mounted
// when no authentication is configured: a shared cache must never serve a
// response that required credentials.
// ============================================================================

import type { RequestHandler } from "express";

/** Default CDN cache lifetime for /api responses, in seconds (1 hour). */
export const DEFAULT_API_CACHE_SECONDS = 3600;

/** Read API_CACHE_SECONDS; 0 disables the header, invalid values fall back. */
export function apiCacheSeconds(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.API_CACHE_SECONDS;
  if (raw === undefined || raw.trim() === "") return DEFAULT_API_CACHE_SECONDS;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : DEFAULT_API_CACHE_SECONDS;
}

/**
 * Mark successful GET responses as cacheable by shared caches for `seconds`.
 * Browsers keep revalidating (max-age=0); errors are never marked cacheable,
 * so a transient failure (e.g. GitHub unreachable) is not pinned in the CDN.
 */
export function publicApiCache(seconds: number): RequestHandler {
  const value =
    `public, max-age=0, s-maxage=${seconds}, ` +
    `stale-while-revalidate=${seconds * 24}`;

  return (req, res, next) => {
    if (seconds <= 0 || (req.method !== "GET" && req.method !== "HEAD")) {
      next();
      return;
    }
    const json = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode < 400 && !res.getHeader("Cache-Control")) {
        res.setHeader("Cache-Control", value);
      }
      return json(body);
    };
    next();
  };
}
