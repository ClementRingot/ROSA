---
"@rosa-mcp/server": minor
---

Deploy ROSA on Vercel: a root `server.ts` exports the Express app for Vercel's
zero-config Express support (see `docs/DEPLOYMENT.md` → Vercel). The HTTP app is
now built by `src/http-app.ts` (no behaviour change for npm, Docker, binaries or
BTP). The `/mcp` endpoint now creates one MCP server per request, so concurrent
requests no longer fail with "Already connected to a transport".

`engines.node` is now `^22 || ^24` (was `>=22`), matching the Node.js majors the
runtime dependencies support (`@sap/xsenv`); on Vercel it pins Node.js 24.
