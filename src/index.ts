#!/usr/bin/env node

// ============================================================================
// ROSA — Released Objects Search Assistant
// Main entry point — supports both stdio and HTTP transports
// Exposes MCP protocol on /mcp and REST API on /api
//
// Transport selection (stdio is the default, expected by MCP clients):
//   - stdio  — default; used by Claude Desktop, Claude Code, Cursor...
//   - http   — enabled by `--http` flag or TRANSPORT=http env var
//              port from `--port <n>` flag or PORT env var (default 3001)
//
// Authentication modes (config-driven, HTTP transport only):
//   - XSUAA (BTP Cloud Foundry) — auto-detected from VCAP_SERVICES
//   - OIDC (self-hosted private) — activated by OAUTH_ISSUER env var
//   - API keys                   — activated by API_KEYS (alongside any mode)
//   - Public (no auth)           — when none of the above is configured
//
// The HTTP app is built in ./http-app.ts (also exported for serverless hosts such
// as Vercel — see server.ts at the repository root).
// ============================================================================

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { createApp, createMcpServer } from "./http-app.js";

// ---------------------------------------------------------------------------
// CLI flags — `--http`, `--port <n>` (env vars TRANSPORT / PORT still work)
// ---------------------------------------------------------------------------

const argv = process.argv.slice(2);

function flagValue(name: string): string | undefined {
  const idx = argv.indexOf(name);
  if (idx !== -1 && idx + 1 < argv.length) return argv[idx + 1];
  const inline = argv.find((a) => a.startsWith(`${name}=`));
  return inline ? inline.slice(name.length + 1) : undefined;
}

const useHttp = argv.includes("--http") || process.env.TRANSPORT === "http";
const port = parseInt(flagValue("--port") || process.env.PORT || "3001", 10);

// ---------------------------------------------------------------------------
// Transport: stdio (default)
// ---------------------------------------------------------------------------

async function runStdio(): Promise<void> {
  console.error("[ROSA] Starting in stdio mode...");
  const server = createMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[ROSA] Server connected via stdio");
}

// ---------------------------------------------------------------------------
// Transport: Streamable HTTP (the app itself lives in ./http-app.ts)
// ---------------------------------------------------------------------------

async function runHTTP(httpPort: number): Promise<void> {
  const { app, authMode } = createApp({ port: httpPort });

  app.listen(httpPort, () => {
    console.error(`[ROSA] HTTP server running on http://localhost:${httpPort}`);
    console.error(`  MCP endpoint: http://localhost:${httpPort}/mcp`);
    console.error(`  REST API:     http://localhost:${httpPort}/api`);
    console.error(`  Health:       http://localhost:${httpPort}/health`);
    console.error(`  Auth mode:    ${authMode}`);
  });
}

// ---------------------------------------------------------------------------
// Choose transport
// ---------------------------------------------------------------------------

if (useHttp) {
  runHTTP(port).catch((error) => {
    console.error("Server error:", error);
    process.exit(1);
  });
} else {
  runStdio().catch((error) => {
    console.error("Server error:", error);
    process.exit(1);
  });
}
