// ============================================================================
// ROSA — Vercel Web Analytics Configuration
//
// NOTE: Vercel Web Analytics is designed for tracking page views in web
// applications with HTML pages. This ROSA project is a REST API backend
// that does not serve HTML content, so traditional Web Analytics tracking
// is not applicable.
//
// For monitoring this API:
// - Use Vercel's built-in Function Analytics (dashboard: Analytics tab)
// - Use Vercel's built-in Logs (dashboard: Logs tab)
// - Vercel automatically tracks serverless function invocations, duration,
//   and errors
//
// This module is included for completeness per installation requirements,
// but the inject() function will have no effect on API-only endpoints.
// If HTML pages are added in the future, this configuration will enable
// analytics tracking.
// ============================================================================

import { inject } from "@vercel/analytics";

/**
 * Initialize Vercel Web Analytics.
 * 
 * Only initializes in production when VERCEL_ENV is set to 'production'.
 * Has no effect for API-only endpoints (requires HTML page views).
 */
export function initializeAnalytics(): void {
  // Only enable in production Vercel deployments
  if (process.env.VERCEL_ENV === "production") {
    inject({
      mode: "production",
      debug: false,
    });
    console.error("[ROSA] Vercel Web Analytics initialized (note: only tracks HTML page views)");
  } else {
    console.error("[ROSA] Vercel Web Analytics skipped (not in production or no HTML pages served)");
  }
}
