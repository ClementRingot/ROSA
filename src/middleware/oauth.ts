// ============================================================================
// Authentication middleware — config-driven, supports 4 auth modes:
//
// 1. XSUAA (BTP Cloud Foundry) — auto-detected from VCAP_SERVICES
// 2. Generic OIDC (Docker private) — activated by OAUTH_ISSUER env var
// 3. API keys only — activated by API_KEYS when neither of the above is set
//    (API_KEYS also layers on top of XSUAA / OIDC)
// 4. No auth (public) — when none is configured
//
// Uses @arc-mcp/xsuaa-auth for all auth wiring (XSUAA OAuth proxy, OIDC
// verifier, chained token verification, MCP auth router).
// ============================================================================

import type { Express, RequestHandler } from "express";
import {
  type ApiKeyEntry,
  type AuthOptions,
  loadXsuaaCredentials,
  resolveAppUrl,
  setupHttpAuth,
} from "@arc-mcp/xsuaa-auth";

// ---------------------------------------------------------------------------
// Logger adapter (stderr, matches @arc-mcp/xsuaa-auth Logger interface)
// ---------------------------------------------------------------------------

const logger = {
  debug: (msg: string, data?: Record<string, unknown>) =>
    console.error(`[auth:debug] ${msg}`, data ?? ""),
  info: (msg: string, data?: Record<string, unknown>) =>
    console.error(`[auth:info] ${msg}`, data ?? ""),
  warn: (msg: string, data?: Record<string, unknown>) =>
    console.error(`[auth:warn] ${msg}`, data ?? ""),
  error: (msg: string, data?: Record<string, unknown>) =>
    console.error(`[auth:error] ${msg}`, data ?? ""),
};

// ---------------------------------------------------------------------------
// Detect auth mode from environment
// ---------------------------------------------------------------------------

type AuthMode =
  | { kind: "xsuaa" }
  | { kind: "oidc"; issuer: string; audience: string }
  | { kind: "api-keys" }
  | { kind: "none" };

function detectAuthMode(): AuthMode {
  // 1. XSUAA — auto-detected from VCAP_SERVICES (Cloud Foundry)
  try {
    loadXsuaaCredentials();
    return { kind: "xsuaa" };
  } catch {
    // No XSUAA binding — continue
  }

  // 2. Generic OIDC — activated by OAUTH_ISSUER
  const issuer = process.env.OAUTH_ISSUER;
  if (issuer) {
    const audience = process.env.OAUTH_AUDIENCE;
    if (!audience) {
      throw new Error(
        "OAUTH_AUDIENCE is required when OAUTH_ISSUER is set"
      );
    }
    return { kind: "oidc", issuer, audience };
  }

  // 3. API keys only — every /mcp and /api call needs a key
  if (parseApiKeys(process.env.API_KEYS ?? "").length > 0) {
    return { kind: "api-keys" };
  }

  // 4. No auth — public mode
  return { kind: "none" };
}

// ---------------------------------------------------------------------------
// API keys
// ---------------------------------------------------------------------------

/**
 * Parse API_KEYS (`key:profile,key2:profile2`, or bare `key`) into entries.
 * Passing the raw string to @arc-mcp/xsuaa-auth would make the whole string
 * a single key. ROSA has no scopes: the profile only labels the caller
 * (clientId `api-key:<profile>`) in logs.
 */
export function parseApiKeys(raw: string): ApiKeyEntry[] {
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => {
      const sep = part.lastIndexOf(":");
      if (sep <= 0) return { key: part, clientId: "api-key" };
      const key = part.slice(0, sep).trim();
      const profile = part.slice(sep + 1).trim();
      return { key, clientId: profile ? `api-key:${profile}` : "api-key" };
    })
    .filter((entry) => entry.key.length > 0);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Wire authentication onto the Express app and return bearer middleware.
 *
 * - XSUAA mode: mounts OAuth proxy routes (/authorize, /oauth/callback,
 *   /.well-known/*), returns bearer middleware for /mcp and /api.
 * - OIDC mode: returns bearer middleware that validates JWTs.
 * - No auth: returns undefined (public access).
 */
export function configureAuth(
  app: Express,
  port: number
): { middleware: RequestHandler | undefined; mode: string } {
  const authMode = detectAuthMode();

  if (authMode.kind === "none") {
    console.error(
      "[ROSA] No auth configured — public access"
    );
    return { middleware: undefined, mode: "public" };
  }

  const options: AuthOptions = {};

  if (authMode.kind === "xsuaa") {
    const credentials = loadXsuaaCredentials();
    const appUrl = resolveAppUrl(process.env, { port });

    options.xsuaa = {
      credentials,
      appUrl,
      clientIdPrefix: "rosa-",
      resourceName: "ROSA — Released Objects Search Assistant",
      scopesSupported: [],
      dcrSigningSecret: process.env.DCR_SIGNING_SECRET,
      dcrTtlSeconds: process.env.OAUTH_DCR_TTL_SECONDS
        ? Number(process.env.OAUTH_DCR_TTL_SECONDS)
        : undefined,
    };

    console.error("[ROSA] XSUAA auth enabled");
    console.error(`  App URL:   ${appUrl}`);
    console.error(`  XSUAA:     ${credentials.url}`);
    console.error(`  xsappname: ${credentials.xsappname}`);
  }

  if (authMode.kind === "oidc") {
    options.oidc = {
      issuer: authMode.issuer,
      audience: authMode.audience,
    };

    console.error("[ROSA] OIDC auth enabled");
    console.error(`  Issuer:   ${authMode.issuer}`);
    console.error(`  Audience: ${authMode.audience}`);
  }

  // API keys (alone, or alongside XSUAA / OIDC)
  const apiKeys = parseApiKeys(process.env.API_KEYS ?? "");
  if (apiKeys.length > 0) {
    options.apiKeys = apiKeys;
    console.error(`[ROSA] API key auth enabled (${apiKeys.length} key(s))`);
  }

  // CORS origins (for browser-based MCP clients)
  const corsOrigins = process.env.CORS_ALLOWED_ORIGINS;
  if (corsOrigins) {
    options.allowedOrigins = corsOrigins.split(",").map((s) => s.trim());
  }

  const middleware = setupHttpAuth(app, options, logger);

  return {
    middleware,
    mode: authMode.kind,
  };
}
