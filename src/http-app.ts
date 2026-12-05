// ============================================================================
// ROSA — HTTP application factory
//
// Builds the Express app (MCP on /mcp, REST on /api, /health) WITHOUT binding a
// port, so the same app serves:
//   - the long-running HTTP server (src/index.ts → app.listen), and
//   - serverless hosts that take an exported app (Vercel: ../server.ts).
// ============================================================================

import { createRequire } from "node:module";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express, { type Express } from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";

import { registerTools } from "./tools/register-tools.js";
import { createApiRouter } from "./routes/api-routes.js";
import { configureAuth } from "./middleware/oauth.js";
import { apiCacheSeconds, publicApiCache } from "./middleware/cache.js";

// ---------------------------------------------------------------------------
// Resolve the package version (single source of truth = package.json).
//
//   - Bundled builds (esbuild → bundle/index.cjs → pkg binaries): the version
//     is injected at build time via esbuild `define` as __ROSA_VERSION__
//     (see esbuild.config.mjs), because require('../package.json') is not
//     resolvable from inside a bundle.
//   - Unbundled dist/*.js (npm, Docker, Vercel): read the sibling package.json.
//   - Dev/test, or a bundle built without the define: fall back to 0.0.0-dev.
// ---------------------------------------------------------------------------

declare const __ROSA_VERSION__: string | undefined;

function resolveVersion(): string {
  // `typeof` on a possibly-undeclared identifier is the one read that never
  // throws; it is a string only when esbuild injected it (bundled context).
  if (typeof __ROSA_VERSION__ === "string") return __ROSA_VERSION__;
  try {
    const require = createRequire(import.meta.url);
    return (require("../package.json") as { version: string }).version;
  } catch {
    return "0.0.0-dev";
  }
}

export const version = resolveVersion();

// ---------------------------------------------------------------------------
// MCP server
// ---------------------------------------------------------------------------

/** Create a fully registered MCP server instance. */
export function createMcpServer(): McpServer {
  const server = new McpServer({ name: "rosa", version });
  registerTools(server);
  return server;
}

// ---------------------------------------------------------------------------
// HTTP app
// ---------------------------------------------------------------------------

export interface CreateAppOptions {
  /** Port the app is reachable on locally (used to derive the XSUAA app URL). */
  port: number;
}

export interface RosaApp {
  app: Express;
  /** Detected auth mode: public, xsuaa, oidc… */
  authMode: string;
}

/**
 * Build the Express app. Does not listen: callers either `app.listen(port)` or
 * hand the app to a serverless runtime (Vercel: server.ts).
 */
export function createApp({ port }: CreateAppOptions): RosaApp {
  const app = express();

  // Security headers (no restrictive COOP — popup OAuth requires it unset)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginOpenerPolicy: false,
    })
  );
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(express.json());

  // Health check endpoint (always public, before auth)
  app.get("/health", (_req, res) => {
    res.json({ status: "ok", server: "rosa" });
  });

  // Rate limiters (in-memory: per process / per serverless instance)
  const mcpLimiter = rateLimit({
    windowMs: 60_000,
    max: parseInt(process.env.MCP_RATE_LIMIT || "600"),
    standardHeaders: true,
    legacyHeaders: false,
  });

  const apiLimiter = rateLimit({
    windowMs: 60_000,
    max: parseInt(process.env.API_RATE_LIMIT || "600"),
    standardHeaders: true,
    legacyHeaders: false,
  });

  // Authentication (auto-detects XSUAA / OIDC / public)
  const { middleware: authMiddleware, mode: authMode } = configureAuth(
    app,
    port
  );

  // Apply auth middleware to protected routes (when auth is configured)
  if (authMiddleware) {
    app.use("/api", authMiddleware);
    app.use("/mcp", authMiddleware);
  }

  // Public instance only: let a CDN serve repeated REST GETs (public data).
  // Never with auth — a shared cache must not serve credentialed responses.
  if (!authMiddleware) {
    app.use("/api", publicApiCache(apiCacheSeconds()));
  }

  // REST API endpoints
  app.use("/api", apiLimiter, createApiRouter());

  // MCP endpoint — stateless: one server + transport per request, so
  // concurrent requests never share (and fight over) a single connection.
  app.post("/mcp", mcpLimiter, async (req, res) => {
    const server = createMcpServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  return { app, authMode };
}
