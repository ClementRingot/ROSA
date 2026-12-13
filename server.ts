// ============================================================================
// ROSA — Vercel entry point
//
// Vercel's zero-config Express support picks this file (a root `server.ts`
// takes precedence over `src/index.ts`) and runs the exported app on Vercel
// Functions. It is NOT used by npm, Docker, the native binaries or SAP BTP,
// which all start `dist/index.js`.
//
// No `listen()` here: Vercel owns the HTTP server. The transport is always
// Streamable HTTP (stateless) — stdio makes no sense on a serverless host.
// See docs/DEPLOYMENT.md → Vercel.
// ============================================================================

import { createRequire } from "node:module";

import type { Express } from "express";

import { createApp } from "./src/http-app.js";
import {
  type DictionaryJson,
  loadAbbreviationDictionary,
} from "./src/services/abbreviation-dictionary.js";
import { initializeAnalytics } from "./src/analytics.js";

// Load the dictionary through a literal require() so Vercel's file tracing
// ships it with the function (the runtime readFileSync lookup in
// abbreviation-dictionary.ts is invisible to the tracer).
const require = createRequire(import.meta.url);
loadAbbreviationDictionary(
  require("./sap_abbreviation_dictionary.json") as DictionaryJson
);

// The explicit `express` import also lets Vercel recognise this file as the
// Express entry point.
const { app, authMode }: { app: Express; authMode: string } = createApp({
  port: parseInt(process.env.PORT || "3001", 10),
});

// Initialize Vercel Web Analytics
initializeAnalytics();

console.error(`[ROSA] Vercel function ready — auth mode: ${authMode}`);

export default app;
