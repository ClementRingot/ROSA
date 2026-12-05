---
"@rosa-mcp/server": minor
---

Public instances now send `Cache-Control: public, max-age=0, s-maxage=3600,
stale-while-revalidate=86400` on successful `/api/*` GET responses, so a CDN
(Vercel, a reverse proxy) serves repeated REST calls without invoking ROSA.
Tune with `API_CACHE_SECONDS` (`0` disables). Never sent when OIDC or XSUAA
authentication is enabled; errors are never marked cacheable.
